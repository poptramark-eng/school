"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { createApplicationPrisma } from "@/lib/db/prisma";
import { hasPermission, resolveAccessContext } from "@/lib/authz/access";
import { findAccessProfile, toAccessUser } from "@/lib/authz/repository";
import { parseXlsxWorkbook, XLSX_LIMITS } from "@/lib/imports/xlsx";
import { parseWorkbookMark } from "@/lib/imports/validation";
import { normalizeLearnerIdentifier, getCandidateCompleteness } from "@/lib/schools/validation";
import { candidateGradeScopeKey, candidateScopeKey, findCrossSchoolIdentityConflictRows, findDuplicateSourceRowConflicts, hasCompleteSheetClassification } from "@/lib/imports/council-reconciliation";
import type { Prisma, PrismaClient } from "@/generated/prisma/client";
type DatabaseClient = PrismaClient | Prisma.TransactionClient;

const BUCKET = "school-assessment-imports";
const MIME = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

type CouncilImportAccess = { actorId: string; authUserId: string; councilId: string };

async function authenticatedUserId(): Promise<string | null> {
  try {
    const supabase = await createSupabaseServerClient();
    const result = await supabase.auth.getUser();
    return result.error ? null : result.data.user?.id ?? null;
  } catch { return null; }
}

async function getCouncilImportAccess(
  db: DatabaseClient,
  authUserId: string,
  councilId: string,
  assessmentId: string
): Promise<CouncilImportAccess | null> {
  const profile = await findAccessProfile(db, authUserId);
  if (!profile || profile.status !== "ACTIVE") return null;
  const context = resolveAccessContext(toAccessUser(profile), { type: "COUNCIL", councilId });
  if (!context || !hasPermission(context, "council.assessments.workbooks.import")) return null;
  const now = new Date();
  const assessment = await db.assessment.findFirst({
    where: {
      id: assessmentId, councilId, status: "OPEN", closesAt: { gt: now },
      council: { status: "ACTIVE" }
    },
    select: { id: true }
  });
  if (!assessment) return null;
  return { actorId: profile.id, authUserId, councilId };
}

function councilPathIsOwned(path: string, authUserId: string, councilId: string, assessmentId: string): boolean {
  const parts = path.split("/");
  return parts.length === 4 && parts[0] === authUserId && parts[1] === councilId &&
    parts[2] === assessmentId && /^[0-9a-f-]{36}\.xlsx$/i.test(parts[3]);
}

export async function createCouncilWorkbookUpload(input: {
  councilId: string; assessmentId: string; originalName: string; byteSize: number; mimeType: string;
}): Promise<{ ok: true; path: string; token: string } | { ok: false; error: string }> {
  const { councilId, assessmentId, originalName, byteSize, mimeType } = input;
  if (!UUID.test(councilId) || !UUID.test(assessmentId)) return { ok: false, error: "invalid_scope" };
  if (typeof originalName !== "string" || !originalName.toLowerCase().endsWith(".xlsx") ||
      !Number.isSafeInteger(byteSize) || byteSize < 22 || byteSize > XLSX_LIMITS.compressedBytes ||
      typeof mimeType !== "string" || (mimeType && mimeType !== MIME && mimeType !== "application/octet-stream")) return { ok: false, error: "invalid_file" };
  const authUserId = await authenticatedUserId();
  if (!authUserId) return { ok: false, error: "unauthenticated" };
  const prisma = createApplicationPrisma();
  try {
    const access = await prisma.$transaction(async (tx) => {
      const current = await getCouncilImportAccess(tx, authUserId, councilId, assessmentId);
      if (!current) return null;
      const pending = await tx.importBatch.count({
        where: { assessmentId, batchKind: "COUNCIL_WORKBOOK", status: { notIn: ["COMMITTED", "FAILED", "REJECTED"] } }
      });
      return pending === 0 ? current : null;
    }, { isolationLevel: "Serializable" });
    if (!access) return { ok: false, error: "forbidden_or_locked" };
    const storageKey = authUserId + "/" + councilId + "/" + assessmentId + "/" + crypto.randomUUID() + ".xlsx";
    const supabase = await createSupabaseServerClient();
    const signed = await supabase.storage.from(BUCKET).createSignedUploadUrl(storageKey, { upsert: false });
    if (signed.error || !signed.data?.token) {
      console.error("Council workbook signed upload URL failed", { code: signed.error?.name ?? "UNKNOWN" });
      return { ok: false, error: "storage_unavailable" };
    }
    return { ok: true, path: storageKey, token: signed.data.token };
  } catch (error) {
    console.error("Council workbook upload authorization failed", { code: error instanceof Error ? error.name : "UnknownError" });
    return { ok: false, error: "upload_unavailable" };
  } finally {
    await prisma.$disconnect().catch(() => undefined);
  }
}

export async function stageCouncilWorkbookImport(formData: FormData): Promise<void> {
  const councilId = String(formData.get("councilId") ?? "");
  const assessmentId = String(formData.get("assessmentId") ?? "");
  const batchId = String(formData.get("batchId") ?? "");
  const mappingText = String(formData.get("mappingJson") ?? "");
  type SheetMapping = {
    sheetIndex: number; participationId: string; gradeId: string; headerRow: number; dataStartRow: number;
    identifierColumn: string; learnerNameColumn?: string; gradeCodeColumn?: string;
    areas: Array<{ areaId: string; column: string }>;
  };
  let mappings: SheetMapping[] = [];
  let ignoredSheetIndexes: number[] = [];
  try {
    const parsed = JSON.parse(mappingText) as { sheets?: SheetMapping[]; ignoredSheetIndexes?: number[] };
    mappings = Array.isArray(parsed.sheets) ? parsed.sheets : [];
    ignoredSheetIndexes = Array.isArray(parsed.ignoredSheetIndexes) ? parsed.ignoredSheetIndexes : [];
  } catch { mappings = []; }
  const columnPattern = /^[A-Z]{1,3}$/i;
  if (![councilId, assessmentId, batchId].every((value) => UUID.test(value)) ||
      mappingText.length > 100_000 || !mappings.length || mappings.length > XLSX_LIMITS.sheets ||
      !Array.isArray(ignoredSheetIndexes) || ignoredSheetIndexes.some((index) => !Number.isInteger(index) || index < 0) ||
      mappings.some((item) => !item || typeof item !== "object" || !UUID.test(item.participationId) || !UUID.test(item.gradeId) ||
        !Number.isInteger(item.sheetIndex) || item.sheetIndex < 0 || item.sheetIndex >= XLSX_LIMITS.sheets ||
        !Number.isInteger(item.headerRow) || item.headerRow < 1 || item.headerRow > XLSX_LIMITS.rowsPerSheet ||
        !Number.isInteger(item.dataStartRow) || item.dataStartRow <= item.headerRow || item.dataStartRow > XLSX_LIMITS.rowsPerSheet ||
        !columnPattern.test(item.identifierColumn) ||
        (!!item.learnerNameColumn && !columnPattern.test(item.learnerNameColumn)) ||
        (!!item.gradeCodeColumn && !columnPattern.test(item.gradeCodeColumn)) ||
        !Array.isArray(item.areas) || item.areas.length > 100 || item.areas.some((area) => !area || typeof area !== "object" || !UUID.test(area.areaId) || !columnPattern.test(area.column)))) {
    redirect("/workspace/councils/" + councilId + "/assessments/" + assessmentId + "/imports/" + batchId + "?error=invalid_mapping");
  }

  const authUserId = await authenticatedUserId();
  if (!authUserId) redirect("/login");
  const prisma = createApplicationPrisma();
  try {
    const outcome = await prisma.$transaction(async (tx) => {
      const access = await getCouncilImportAccess(tx, authUserId, councilId, assessmentId);
      if (!access) return "forbidden";
      const parent = await tx.importBatch.findFirst({
        where: { id: batchId, assessmentId, batchKind: "COUNCIL_WORKBOOK", status: "RECEIVED", assessment: { councilId } },
        include: { sourceFile: true, sheets: true }
      });
      if (!parent) return "batch_unavailable";

      // The Aiven scope check above authorizes this council member. The uploader's
      // storage path is private, so use the server-only key for this authorized read.
      const supabase = createSupabaseAdminClient();
      const downloaded = await supabase.storage.from(BUCKET).download(parent.sourceFile.storageKey);
      if (downloaded.error || !downloaded.data) return "file_unavailable";
      const bytes = new Uint8Array(await downloaded.data.arrayBuffer());
      if (bytes.byteLength !== Number(parent.sourceFile.byteSize)) return "file_size_mismatch";
      const workbook = parseXlsxWorkbook(bytes);
      const mappedIndexes = new Set<number>();
      for (const item of mappings) {
        if (mappedIndexes.has(item.sheetIndex)) return "duplicate_sheet_mapping";
        mappedIndexes.add(item.sheetIndex);
      }
      const visibleSheetIndexes = workbook.sheets.filter((sheet) => !sheet.hidden).map((sheet) => sheet.index);
      if (!hasCompleteSheetClassification(visibleSheetIndexes, [...mappedIndexes], ignoredSheetIndexes)) return "sheet_classification_required";

      const participationIds = [...new Set(mappings.map((item) => item.participationId))];
      const participations = await tx.assessmentSchool.findMany({
        where: {
          id: { in: participationIds }, assessmentId, councilId,
          status: { in: ["ACCEPTED", "ACTIVE"] },
          councilSchool: { status: "ACTIVE", school: { status: "ACTIVE" } }
        },
        select: {
          id: true, councilSchool: { select: { schoolId: true, school: { select: { name: true } } } },
          grades: { select: { assessmentGradeId: true, grade: { select: {
            id: true, gradeCode: true, gradeLabel: true,
            areas: { where: { status: "ACTIVE" }, orderBy: { displayOrder: "asc" }, select: { id: true, name: true, maxMark: true, required: true } }
          } } } },
          candidates: { select: {
            id: true, learnerId: true, assessmentGradeId: true,
            learner: { select: { learnerIdentifier: true, normalizedIdentifier: true, displayName: true } }
          } }
        }
      });
      if (participations.length !== participationIds.length) return "school_unavailable";
      const participationById = new Map(participations.map((item) => [item.id, item]));
      const parentSheets = new Map(parent.sheets.map((sheet) => [sheet.sheetIndex, sheet]));
      const normalizedMappings: Array<{
        mapping: SheetMapping; sheet: typeof workbook.sheets[number]; participation: typeof participations[number];
        grade: typeof participations[number]["grades"][number]["grade"]; areaColumns: Map<string,string>; importSheetId: string;
      }> = [];
      const usedSheetIndexes = new Set<number>();
      for (const mapping of mappings) {
        const sheet = workbook.sheets.find((item) => item.index === mapping.sheetIndex);
        const participation = participationById.get(mapping.participationId);
        const importSheet = parentSheets.get(mapping.sheetIndex);
        if (!sheet || sheet.hidden || !participation || !importSheet) return "sheet_unavailable";
        if (usedSheetIndexes.has(sheet.index)) return "duplicate_sheet_mapping";
        usedSheetIndexes.add(sheet.index);
        const gradeLink = participation.grades.find((item) => item.assessmentGradeId === mapping.gradeId);
        if (!gradeLink) return "grade_not_enabled_for_school";
        const grade = gradeLink.grade;
        if (!grade.areas.length) return "grade_has_no_learning_areas";
        const areaColumns = new Map(mapping.areas.map((area) => [area.areaId, area.column.toUpperCase()]));
        if (grade.areas.some((area) => area.required && !areaColumns.has(area.id))) return "required_area_unmapped";
        if (mapping.areas.some((area) => !grade.areas.some((item) => item.id === area.areaId))) return "learning_area_unavailable";
        const columns = [
          mapping.identifierColumn.toUpperCase(), mapping.learnerNameColumn?.toUpperCase(),
          mapping.gradeCodeColumn?.toUpperCase(), ...mapping.areas.map((area) => area.column.toUpperCase())
        ].filter((column): column is string => !!column);
        if (new Set(columns).size !== columns.length) return "duplicate_column_mapping";
        const header = sheet.rows.find((row) => row.rowNumber === mapping.headerRow);
        if (!header) return "header_row_unavailable";
        const headerValues = new Map(header.cells.map((cell) => [cell.reference.replace(/[0-9]/g, "").toUpperCase(), cell.type === "formula" ? cell.cachedValueText ?? "" : cell.rawText ?? ""]));
        if (columns.some((column) => !headerValues.get(column)?.trim())) return "mapped_header_missing";
        if (sheet.rows.length > 10_000) return "row_limit";
        normalizedMappings.push({ mapping, sheet, participation, grade, areaColumns, importSheetId: importSheet.id });
      }
      if (!normalizedMappings.length) return "invalid_mapping";
      for (const participation of participations) {
        const mappedGradeIds = new Set(normalizedMappings.filter((item) => item.participation.id === participation.id).map((item) => item.grade.id));
        const candidateGradeIds = new Set(participation.candidates.map((candidate) => candidate.assessmentGradeId));
        for (const gradeId of candidateGradeIds) {
          if (!mappedGradeIds.has(gradeId)) return "school_grade_not_mapped";
        }
      }

      type PreparedRow = {
        participationId: string; schoolId: string; schoolName: string; importSheetId: string; rowNumber: number;
        rowKind: string; identityFields: Prisma.InputJsonValue; parsedContext: Prisma.InputJsonValue;
        matchedLearnerId: string | null; gradeCode: string; identityStatus: string;
        cells: Array<{ cellReference: string; rawType: string; rawText: string | null; formulaText: string | null; cachedValueText: string | null; mappedField: string }>;
        results: Array<{ assessmentLearningAreaId: string; cellReference: string; markState: "RECORDED" | "MISSING" | "EXEMPT" | "NOT_ASSESSED" | "INVALID"; numericMark: string | null }>;
      };
      const preparedRows: PreparedRow[] = [];
      const issuesByParticipation = new Map<string, Array<{ importRowReference: string | null; code: string; severity: "ERROR"; message: string }>>();
      const addIssue = (participationId: string, issue: { importRowReference: string | null; code: string; severity: "ERROR"; message: string }) => {
        issuesByParticipation.set(participationId, [...(issuesByParticipation.get(participationId) ?? []), issue]);
      };
      const candidateLookup = new Map<string, typeof participations[number]["candidates"][number]>();
      const candidateRowsByParticipationGrade = new Map<string, typeof participations[number]["candidates"]>();
      for (const participation of participations) {
        for (const candidate of participation.candidates) {
          const key = candidateScopeKey(participation.id, candidate.assessmentGradeId, candidate.learner.normalizedIdentifier);
          candidateLookup.set(key, candidate);
          const group = candidateGradeScopeKey(participation.id, candidate.assessmentGradeId);
          candidateRowsByParticipationGrade.set(group, [...(candidateRowsByParticipationGrade.get(group) ?? []), candidate]);
        }
      }

      const matchedCandidateKeys = new Set<string>();
      let rowCount = 0;
      for (const item of normalizedMappings) {
        const { mapping, sheet, participation, grade, areaColumns } = item;
        const sourceRows = sheet.rows.filter((row) => row.rowNumber >= mapping.dataStartRow);
        for (const sourceRow of sourceRows) {
          const getValue = (column: string | undefined) => {
            if (!column) return "";
            const cell = sourceRow.cells.find((value) => value.reference.replace(/[0-9]/g, "").toUpperCase() === column.toUpperCase());
            return (cell?.type === "formula" ? cell.cachedValueText : cell?.rawText)?.trim() ?? "";
          };
          const identifier = getValue(mapping.identifierColumn);
          const learnerName = getValue(mapping.learnerNameColumn);
          const gradeValue = getValue(mapping.gradeCodeColumn);
          const hasData = !!identifier || !!learnerName || grade.areas.some((area) => {
            const column = areaColumns.get(area.id);
            return !!getValue(column);
          });
          if (!hasData) continue;
          rowCount++;
          if (rowCount > 5_000) return "row_limit";

          const normalizedIdentifier = normalizeLearnerIdentifier(identifier);
          const candidate = normalizedIdentifier
            ? candidateLookup.get(candidateScopeKey(participation.id, grade.id, normalizedIdentifier))
            : undefined;
          let identityStatus = !normalizedIdentifier ? "MISSING_IDENTIFIER" : !candidate ? "NOT_SELECTED" : "MATCHED";
          if (candidate && learnerName && learnerName.trim().replace(/\s+/g, " ").toLocaleLowerCase("en") !==
              candidate.learner.displayName.trim().replace(/\s+/g, " ").toLocaleLowerCase("en")) identityStatus = "NAME_MISMATCH";
          if (gradeValue && gradeValue.toUpperCase() !== grade.gradeCode.toUpperCase()) identityStatus = "GRADE_MISMATCH";
          const rowRef = sheet.index + ":" + sourceRow.rowNumber;
          const cells: PreparedRow["cells"] = [];
          const results: PreparedRow["results"] = [];
          const mappedColumns = new Map<string,string>();
          mappedColumns.set(mapping.identifierColumn.toUpperCase(), "learnerIdentifier");
          if (mapping.learnerNameColumn) mappedColumns.set(mapping.learnerNameColumn.toUpperCase(), "learnerName");
          if (mapping.gradeCodeColumn) mappedColumns.set(mapping.gradeCodeColumn.toUpperCase(), "gradeCode");
          for (const area of grade.areas) {
            const column = areaColumns.get(area.id);
            // Unmapped optional learning areas have no source cell and are omitted from staging;
            // the final school draft records them as MISSING with a null source reference.
            if (!column) continue;
            mappedColumns.set(column, "learningArea:" + area.id);
            const sourceCell = sourceRow.cells.find((cell) => cell.reference.replace(/[0-9]/g, "").toUpperCase() === column);
            const cellReference = sourceCell?.reference ?? (column ? column + sourceRow.rowNumber : "UNMAPPED_" + area.id);
            const parsed = parseWorkbookMark(sourceCell, area.maxMark.toString());
            cells.push({
              cellReference, rawType: sourceCell?.type ?? "blank", rawText: sourceCell?.rawText ?? null,
              formulaText: sourceCell?.formulaText ?? null, cachedValueText: sourceCell?.cachedValueText ?? null,
              mappedField: "learningArea:" + area.id
            });
            results.push({ assessmentLearningAreaId: area.id, cellReference, ...parsed });
            if (parsed.markState === "INVALID") addIssue(participation.id, {
              importRowReference: rowRef, code: "INVALID_MARK_" + area.id, severity: "ERROR",
              message: "The value for " + area.name + " is not a valid mark within the configured maximum."
            });
            if (area.required && (parsed.markState === "MISSING" || parsed.markState === "INVALID")) addIssue(participation.id, {
              importRowReference: rowRef, code: "REQUIRED_MARK_MISSING_" + area.id, severity: "ERROR",
              message: "A valid result is required for " + area.name + "."
            });
          }
          for (const [column, field] of mappedColumns) {
            if (field.startsWith("learningArea:")) continue;
            const sourceCell = sourceRow.cells.find((cell) => cell.reference.replace(/[0-9]/g, "").toUpperCase() === column);
            if (sourceCell) cells.push({
              cellReference: sourceCell.reference, rawType: sourceCell.type, rawText: sourceCell.rawText,
              formulaText: sourceCell.formulaText, cachedValueText: sourceCell.cachedValueText, mappedField: field
            });
          }
          if (identityStatus !== "MATCHED") {
            const messages: Record<string,string> = {
              MISSING_IDENTIFIER: "Stable learner identifier is missing.",
              NOT_SELECTED: "The identifier does not match a selected candidate in this school and grade.",
              NAME_MISMATCH: "The workbook name differs from the learner register; confirm the identity before commit.",
              GRADE_MISMATCH: "The row grade code differs from the explicitly mapped worksheet grade."
            };
            addIssue(participation.id, { importRowReference: rowRef, code: identityStatus, severity: "ERROR", message: messages[identityStatus] ?? "Learner identity requires review." });
          }
          preparedRows.push({
            participationId: participation.id, schoolId: participation.councilSchool.schoolId,
            schoolName: participation.councilSchool.school.name, importSheetId: item.importSheetId,
            rowNumber: sourceRow.rowNumber, rowKind: "DATA",
            identityFields: { learnerIdentifier: identifier, learnerName, gradeCode: gradeValue } as Prisma.InputJsonValue,
            parsedContext: { gradeId: grade.id, participationId: participation.id, rowReference: rowRef } as Prisma.InputJsonValue,
            matchedLearnerId: identityStatus === "MATCHED" ? candidate?.learnerId ?? null : null,
            gradeCode: grade.gradeCode, identityStatus, cells, results
          });
        }
      }
      if (!rowCount) return "no_data_rows";
      const cellCount = preparedRows.reduce((sum, row) => sum + row.cells.length, 0);
      if (cellCount > 50_000) return "cell_limit";

      const duplicateConflicts = findDuplicateSourceRowConflicts(preparedRows.map((row) => {
        const identity = row.identityFields as { learnerIdentifier?: string };
        const context = row.parsedContext as { gradeId?: string; rowReference?: string };
        const identifier = normalizeLearnerIdentifier(identity.learnerIdentifier ?? "");
        return {
          candidateKey: identifier ? candidateScopeKey(row.participationId, context.gradeId ?? "", identifier) : "",
          markSignature: row.results.map((result) => result.markState + ":" + (result.numericMark ?? "")).join("|"),
          rowReference: context.rowReference ?? ""
        };
      }).filter((row) => row.candidateKey && row.rowReference));
      for (const row of preparedRows) {
        const context = row.parsedContext as { rowReference?: string };
        const conflict = context.rowReference ? duplicateConflicts.get(context.rowReference) : undefined;
        if (!conflict) continue;
        row.identityStatus = "DUPLICATE";
        row.matchedLearnerId = null;
        addIssue(row.participationId, {
          importRowReference: context.rowReference ?? null, code: conflict, severity: "ERROR",
          message: conflict === "DUPLICATE_SOURCE_ROW"
            ? "An identical candidate result row appears more than once in the source workbook. Choose which source row to keep and explicitly ignore the others."
            : "The same candidate appears more than once with conflicting marks. Choose the authoritative source row and explicitly ignore the others."
        });
      }

      const conflictReferences = findCrossSchoolIdentityConflictRows(preparedRows.map((row) => ({
        learnerId: row.matchedLearnerId,
        identityKey: normalizeLearnerIdentifier((row.identityFields as { learnerIdentifier?: string }).learnerIdentifier ?? ""),
        participationId: row.participationId,
        rowReference: (row.parsedContext as { rowReference?: string }).rowReference ?? ""
      })));
      for (const row of preparedRows) {
        const ref = row.parsedContext as { rowReference?: string };
        if (!ref.rowReference || !conflictReferences.has(ref.rowReference)) continue;
        row.identityStatus = "CROSS_SCHOOL_IDENTITY_CONFLICT";
        row.matchedLearnerId = null;
        addIssue(row.participationId, {
          importRowReference: ref.rowReference, code: "CROSS_SCHOOL_IDENTITY_CONFLICT", severity: "ERROR",
          message: "The same registered learner identifier appears under more than one participating school in this council workbook."
        });
      }
      matchedCandidateKeys.clear();
      for (const row of preparedRows) {
        if (!row.matchedLearnerId || row.identityStatus !== "MATCHED") continue;
        const context = row.parsedContext as { gradeId?: string };
        const identity = row.identityFields as { learnerIdentifier?: string };
        const normalizedIdentifier = normalizeLearnerIdentifier(identity.learnerIdentifier ?? "");
        if (context.gradeId && normalizedIdentifier) matchedCandidateKeys.add(candidateScopeKey(row.participationId, context.gradeId, normalizedIdentifier));
      }
      const mappedGroups = new Map<string, { participationId: string; gradeId: string }>();
      for (const item of normalizedMappings) {
        const group = item.participation.id + ":" + item.grade.id;
        mappedGroups.set(group, { participationId: item.participation.id, gradeId: item.grade.id });
      }
      for (const { participationId, gradeId } of mappedGroups.values()) {
        const candidates = candidateRowsByParticipationGrade.get(candidateGradeScopeKey(participationId, gradeId)) ?? [];
        for (const candidate of candidates) {
          const key = candidateScopeKey(participationId, gradeId, candidate.learner.normalizedIdentifier);
          if (!matchedCandidateKeys.has(key)) addIssue(participationId, {
            importRowReference: "CANDIDATE:" + candidate.id, code: "CANDIDATE_NOT_IN_WORKBOOK", severity: "ERROR",
            message: candidate.learner.displayName + " (" + candidate.learner.learnerIdentifier + ") is selected for this school and grade but is absent from the mapped source rows."
          });
        }
      }

      const childBatchByParticipation = new Map<string,string>();
      const profile = await tx.importProfile.create({
        data: { councilId, name: "Council XLSX import " + batchId.slice(0, 8), format: "XLSX" },
        select: { id: true }
      });
      const profileVersion = await tx.importProfileVersion.create({
        data: {
          importProfileId: profile.id, version: 1, parserVersion: "xlsx-parser/1",
          mappingDefinition: {
            version: 1,
            includedSheets: mappings,
            ignoredSheets: workbook.sheets.filter((sheet) => !sheet.hidden && ignoredSheetIndexes.includes(sheet.index)).map((sheet) => ({ sheetIndex: sheet.index, sheetName: sheet.name, classification: "IGNORED" })),
            hiddenSheets: workbook.sheets.filter((sheet) => sheet.hidden).map((sheet) => ({ sheetIndex: sheet.index, sheetName: sheet.name, classification: "HIDDEN" }))
          } as unknown as Prisma.InputJsonValue
        }, select: { id: true }
      });
      for (const participationId of participationIds) {
        const child = await tx.importBatch.create({
          data: {
            sourceFileId: parent.sourceFileId, assessmentId, assessmentSchoolId: participationId,
            batchKind: "COUNCIL_CHILD", parentBatchId: parent.id, profileVersionId: profileVersion.id,
            idempotencyKey: parent.id + ":" + participationId, initiatedBy: access.actorId, status: "PARSING"
          }, select: { id: true }
        });
        childBatchByParticipation.set(participationId, child.id);
      }
      await tx.importBatch.update({ where: { id: parent.id }, data: { profileVersionId: profileVersion.id, status: "PARSING" } });

      const rowIdByKey = new Map<string,string>();
      for (let offset = 0; offset < preparedRows.length; offset += 400) {
        const part = preparedRows.slice(offset, offset + 400);
        const created = await tx.importRow.createManyAndReturn({
          data: part.map((row) => ({
            importSheetId: row.importSheetId, rowNumber: row.rowNumber, rowKind: row.rowKind,
            identityFields: row.identityFields, parsedContext: row.parsedContext
          })),
          select: { id: true, importSheetId: true, rowNumber: true }
        });
        for (const row of created) rowIdByKey.set(row.importSheetId + ":" + row.rowNumber, row.id);
      }

      const cellData: Array<{ importRowId:string; cellReference:string; rawType:string; rawText:string|null; formulaText:string|null; cachedValueText:string|null; mappedField:string }> = [];
      for (const row of preparedRows) {
        const rowId = rowIdByKey.get(row.importSheetId + ":" + row.rowNumber)!;
        for (const cell of row.cells) cellData.push({ importRowId: rowId, ...cell });
      }
      const cellIdByKey = new Map<string,string>();
      for (let offset = 0; offset < cellData.length; offset += 500) {
        const created = await tx.importCellValue.createManyAndReturn({
          data: cellData.slice(offset, offset + 500),
          select: { id: true, importRowId: true, cellReference: true }
        });
        for (const cell of created) cellIdByKey.set(cell.importRowId + ":" + cell.cellReference, cell.id);
      }

      const stagedCandidateIdByRow = new Map<string,string>();
      const stagedCandidateData = preparedRows.map((row) => ({
        importBatchId: childBatchByParticipation.get(row.participationId)!,
        importRowId: rowIdByKey.get(row.importSheetId + ":" + row.rowNumber)!,
        matchedLearnerId: row.matchedLearnerId, gradeCode: row.gradeCode, identityStatus: row.identityStatus
      }));
      for (let offset = 0; offset < stagedCandidateData.length; offset += 500) {
        const created = await tx.stagedCandidate.createManyAndReturn({
          data: stagedCandidateData.slice(offset, offset + 500), select: { id: true, importRowId: true }
        });
        for (const candidate of created) stagedCandidateIdByRow.set(candidate.importRowId, candidate.id);
      }
      const stagedResults = preparedRows.flatMap((row) => {
        const rowId = rowIdByKey.get(row.importSheetId + ":" + row.rowNumber)!;
        const stagedCandidateId = stagedCandidateIdByRow.get(rowId)!;
        return row.results.map((result) => ({
          importBatchId: childBatchByParticipation.get(row.participationId)!,
          stagedCandidateId, assessmentLearningAreaId: result.assessmentLearningAreaId,
          sourceCellValueId: cellIdByKey.get(rowId + ":" + result.cellReference)!,
          markState: result.markState, numericMark: result.numericMark
        }));
      });
      for (let offset = 0; offset < stagedResults.length; offset += 500) {
        await tx.stagedResult.createMany({ data: stagedResults.slice(offset, offset + 500) });
      }

      let totalErrors = 0;
      for (const participationId of participationIds) {
        const childId = childBatchByParticipation.get(participationId)!;
        const issues = issuesByParticipation.get(participationId) ?? [];
        totalErrors += issues.length;
        if (issues.length) {
          await tx.validationIssue.createMany({
            data: issues.map((issue) => ({ importBatchId: childId, ...issue }))
          });
        }
        await tx.importBatch.update({
          where: { id: childId },
          data: { status: issues.length ? "NEEDS_REVIEW" : "READY_TO_COMMIT" }
        });
      }
      await tx.importBatch.update({
        where: { id: parent.id },
        data: { status: totalErrors ? "NEEDS_REVIEW" : "READY_TO_COMMIT" }
      });
      await tx.auditEvent.create({
        data: {
          actorUserId: access.actorId, scopeType: "COUNCIL", scopeId: councilId,
          action: "COUNCIL_ASSESSMENT_WORKBOOK_STAGED", resourceType: "IMPORT_BATCH", resourceId: parent.id,
          reason: "Council workbook worksheets were mapped to participating schools and grades; candidate and mark reconciliation issues were recorded without committing school results.",
          afterRef: { assessmentId, parentBatchId: parent.id, mappedWorksheets: mappings.length, participatingSchools: participationIds.length, sourceRows: rowCount, issueCount: totalErrors, childBatchIds: [...childBatchByParticipation.values()] }
        }
      });
      return "success";
    }, { isolationLevel: "Serializable", timeout: 60_000 });
    revalidatePath("/workspace/councils/" + councilId + "/assessments/" + assessmentId + "/imports/" + batchId);
    if (outcome === "success") redirect("/workspace/councils/" + councilId + "/assessments/" + assessmentId + "/imports/" + batchId);
    redirect("/workspace/councils/" + councilId + "/assessments/" + assessmentId + "/imports/" + batchId + "?error=" + outcome);
  } catch (error) {
    if (error && typeof error === "object" && "digest" in error) throw error;
    console.error("Council workbook staging failed", { code: error && typeof error === "object" ? (error as { code?: string }).code : "UNKNOWN" });
    redirect("/workspace/councils/" + councilId + "/assessments/" + assessmentId + "/imports/" + batchId + "?error=staging_failed");
  } finally { await prisma.$disconnect().catch(() => undefined); }
}

export async function resolveCouncilWorkbookRow(formData: FormData): Promise<void> {
  const councilId=String(formData.get("councilId")??"");
  const assessmentId=String(formData.get("assessmentId")??"");
  const parentBatchId=String(formData.get("batchId")??"");
  const childBatchId=String(formData.get("childBatchId")??"");
  const stagedCandidateId=String(formData.get("stagedCandidateId")??"");
  const candidateId=String(formData.get("candidateId")??"");
  const action=String(formData.get("action")??"MATCH");
  const resolutionReason=String(formData.get("reason")??"").trim();
  const authUserId=await authenticatedUserId();
  if(!authUserId) redirect("/login");
  const prisma=createApplicationPrisma();
  try {
    const outcome=await prisma.$transaction(async(tx)=>{
      const access=await getCouncilImportAccess(tx,authUserId,councilId,assessmentId);
      if(!access) return "forbidden";
      const parent=await tx.importBatch.findFirst({where:{id:parentBatchId,assessmentId,batchKind:"COUNCIL_WORKBOOK",status:"NEEDS_REVIEW",assessment:{councilId}},select:{id:true}});
      if(!parent) return "batch_unavailable";
      const child=await tx.importBatch.findFirst({where:{id:childBatchId,parentBatchId:parent.id,batchKind:"COUNCIL_CHILD"},select:{id:true,assessmentSchoolId:true}});
      if(!child?.assessmentSchoolId) return "school_batch_unavailable";
      const staged=await tx.stagedCandidate.findFirst({where:{id:stagedCandidateId,importBatchId:child.id},include:{row:{include:{sheet:true}}}});
      if(!staged) return "row_unavailable";
      if(resolutionReason.length<10||resolutionReason.length>500) return "resolution_reason_required";
      const rowReference=staged.row.sheet.sheetIndex+":"+staged.row.rowNumber;
      if(action==="IGNORE") {
        if(!["DUPLICATE","NOT_SELECTED","MISSING_IDENTIFIER","GRADE_MISMATCH","NAME_MISMATCH","CROSS_SCHOOL_IDENTITY_CONFLICT"].includes(staged.identityStatus)) return "ignore_not_allowed";
        await tx.stagedCandidate.update({where:{id:staged.id},data:{identityStatus:"IGNORED_DUPLICATE",matchedLearnerId:null}});
      } else if(action==="MATCH") {
        if(["MATCHED","IGNORED_DUPLICATE"].includes(staged.identityStatus)) return "match_not_allowed";
        if(!UUID.test(candidateId)) return "candidate_unavailable";
        const candidate=await tx.assessmentCandidate.findFirst({
          where:{id:candidateId,assessmentSchoolId:child.assessmentSchoolId,grade:{gradeCode:staged.gradeCode}},
          select:{learnerId:true,learner:{select:{normalizedIdentifier:true}}}
        });
        if(!candidate) return "candidate_unavailable";
        const otherMatchedRows=await tx.stagedCandidate.findMany({
          where:{identityStatus:"MATCHED",id:{not:staged.id},batch:{parentBatchId:parent.id}},
          select:{matchedLearnerId:true,learner:{select:{normalizedIdentifier:true}},row:{select:{identityFields:true}},batch:{select:{assessmentSchoolId:true}}}
        });
        const candidateIdentifier=normalizeLearnerIdentifier(candidate.learner.normalizedIdentifier);
        const crossSchool=otherMatchedRows.some((other)=>{
          const identity=other.row.identityFields as {learnerIdentifier?:string};
          const otherSourceIdentifier=normalizeLearnerIdentifier(identity.learnerIdentifier??"");
          const otherCandidateIdentifier=normalizeLearnerIdentifier(other.learner?.normalizedIdentifier??"");
          return other.batch.assessmentSchoolId!==child.assessmentSchoolId &&
            ((candidateIdentifier && (otherSourceIdentifier===candidateIdentifier || otherCandidateIdentifier===candidateIdentifier)) ||
              other.matchedLearnerId===candidate.learnerId);
        });
        if(crossSchool) return "candidate_already_matched";
        await tx.stagedCandidate.update({where:{id:staged.id},data:{matchedLearnerId:candidate.learnerId,identityStatus:"MATCHED"}});
      } else return "invalid_action";

      await tx.validationIssue.updateMany({
        where:{importBatchId:child.id,importRowReference:rowReference,status:"OPEN",code:{in:[
          "MISSING_IDENTIFIER","NOT_SELECTED","NAME_MISMATCH","GRADE_MISMATCH","DUPLICATE",
          "DUPLICATE_SOURCE_ROW","CONFLICTING_DUPLICATE_ROW","CROSS_SCHOOL_IDENTITY_CONFLICT"
        ]}},
        data:{status:"RESOLVED",resolution:(action==="IGNORE"?"Ignored source row: ":"Matched source row: ")+resolutionReason,resolvedBy:access.actorId,resolvedAt:new Date()}
      });
      if(action==="MATCH") {
        await tx.validationIssue.updateMany({
          where:{importBatchId:child.id,importRowReference:"CANDIDATE:"+candidateId,code:"CANDIDATE_NOT_IN_WORKBOOK",status:"OPEN"},
          data:{status:"RESOLVED",resolution:"The selected candidate was explicitly matched to a source workbook row.",resolvedBy:access.actorId,resolvedAt:new Date()}
        });
      }
      const remaining=await tx.validationIssue.count({where:{importBatchId:child.id,status:"OPEN",severity:"ERROR"}});
      await tx.importBatch.update({where:{id:child.id},data:{status:remaining?"NEEDS_REVIEW":"READY_TO_COMMIT"}});
      const allOpen=await tx.validationIssue.count({where:{batch:{parentBatchId:parent.id},status:"OPEN",severity:"ERROR"}});
      await tx.importBatch.update({where:{id:parent.id},data:{status:allOpen?"NEEDS_REVIEW":"READY_TO_COMMIT"}});
      await tx.auditEvent.create({
        data:{actorUserId:access.actorId,scopeType:"COUNCIL",scopeId:councilId,action:"COUNCIL_WORKBOOK_ROW_RECONCILED",
          resourceType:"STAGED_CANDIDATE",resourceId:staged.id,
          reason:resolutionReason,
          beforeRef:{identityStatus:staged.identityStatus,matchedLearnerId:staged.matchedLearnerId},
          afterRef:{identityStatus:action==="IGNORE"?"IGNORED_DUPLICATE":"MATCHED",candidateId:action==="MATCH"?candidateId:null,parentBatchId,childBatchId,rowReference}}
      });
      return "success";
    },{isolationLevel:"Serializable",timeout:25_000});
    revalidatePath("/workspace/councils/"+councilId+"/assessments/"+assessmentId+"/imports/"+parentBatchId);
    redirect("/workspace/councils/"+councilId+"/assessments/"+assessmentId+"/imports/"+parentBatchId+(outcome==="success"?"":"?error="+outcome));
  } catch(error) {
    if(error&&typeof error==="object"&&"digest" in error) throw error;
    console.error("Council workbook row reconciliation failed",{code:error&&typeof error==="object"?(error as {code?:string}).code:"UNKNOWN"});
    redirect("/workspace/councils/"+councilId+"/assessments/"+assessmentId+"/imports/"+parentBatchId+"?error=reconciliation_failed");
  } finally {await prisma.$disconnect().catch(()=>undefined);}
}

export async function rejectCouncilWorkbookImport(formData: FormData): Promise<void> {
  const councilId=String(formData.get("councilId")??"");
  const assessmentId=String(formData.get("assessmentId")??"");
  const batchId=String(formData.get("batchId")??"");
  const reason=String(formData.get("reason")??"").trim();
  const rejectionReason=String(formData.get("reason")??"").trim();
  const authUserId=await authenticatedUserId();
  if(!authUserId) redirect("/login");
  const prisma=createApplicationPrisma();
  try {
    const outcome=await prisma.$transaction(async(tx)=>{
      const access=await getCouncilImportAccess(tx,authUserId,councilId,assessmentId);
      if(!access) return "forbidden";
      if(reason.length<10||reason.length>500) return "rejection_reason_required";
      if(rejectionReason.length<10||rejectionReason.length>500) return "rejection_reason_required";
      const parent=await tx.importBatch.findFirst({where:{id:batchId,assessmentId,batchKind:"COUNCIL_WORKBOOK",assessment:{councilId}},include:{childBatches:{select:{id:true,commit:{select:{id:true}}}}}});
      if(!parent) return "batch_unavailable";
      if(parent.status==="REJECTED") return "already_rejected";
      if(parent.status==="COMMITTED"||parent.childBatches.some(child=>!!child.commit)) return "batch_unavailable";
      await tx.importBatch.updateMany({where:{parentBatchId:parent.id,status:{notIn:["COMMITTED","REJECTED"]}},data:{status:"REJECTED",completedAt:new Date()}});
      await tx.importBatch.update({where:{id:parent.id},data:{status:"REJECTED",completedAt:new Date()}});
      await tx.auditEvent.create({data:{actorUserId:access.actorId,scopeType:"COUNCIL",scopeId:councilId,action:"COUNCIL_WORKBOOK_IMPORT_REJECTED",
        resourceType:"IMPORT_BATCH",resourceId:parent.id,reason:rejectionReason,
        afterRef:{assessmentId,parentBatchId:parent.id,childBatchIds:parent.childBatches.map(child=>child.id)}}});
      return "success";
    },{isolationLevel:"Serializable"});
    revalidatePath("/workspace/councils/"+councilId+"/assessments/"+assessmentId);
    redirect("/workspace/councils/"+councilId+"/assessments/"+assessmentId+((outcome==="success"||outcome==="already_rejected")?"?importRejected=1":"?error="+outcome));
  } catch(error) {
    if(error&&typeof error==="object"&&"digest" in error) throw error;
    console.error("Council workbook rejection failed",{code:error&&typeof error==="object"?(error as {code?:string}).code:"UNKNOWN"});
    redirect("/workspace/councils/"+councilId+"/assessments/"+assessmentId+"?error=reject_failed");
  } finally {await prisma.$disconnect().catch(()=>undefined);}
}

export async function commitCouncilWorkbookImport(formData: FormData): Promise<void> {
  const councilId=String(formData.get("councilId")??"");
  const assessmentId=String(formData.get("assessmentId")??"");
  const batchId=String(formData.get("batchId")??"");
  const authUserId=await authenticatedUserId();
  if(!authUserId) redirect("/login");
  const prisma=createApplicationPrisma();
  try {
    const outcome=await prisma.$transaction(async(tx)=>{
      const access=await getCouncilImportAccess(tx,authUserId,councilId,assessmentId);
      if(!access) return "forbidden";
      const parent=await tx.importBatch.findFirst({
        where:{id:batchId,assessmentId,batchKind:"COUNCIL_WORKBOOK",assessment:{councilId}},
        include:{commit:true,childBatches:{include:{commit:true,stagedCandidates:{where:{identityStatus:"MATCHED"},include:{row:true,learner:{select:{normalizedIdentifier:true}},results:{include:{learningArea:{select:{id:true,required:true,status:true,maxMark:true}}}}}}}}}
      });
      if(!parent) return "batch_not_ready";
      if(parent.status==="COMMITTED" && parent.childBatches.length>0 && parent.childBatches.every(child=>!!child.commit)) return "already_committed";
      if(parent.status!=="READY_TO_COMMIT"||parent.commit||!parent.childBatches.length) return "batch_not_ready";
      const openIssues=await tx.validationIssue.count({where:{batch:{parentBatchId:parent.id},status:"OPEN",severity:"ERROR"}});
      if(openIssues) return "validation_issues";

      const prepared:Array<{participationId:string;submissionId:string;revisionId:string;candidateCount:number;batchId:string}>=[];
      const globallyMatched=new Map<string,string>();
      for(const child of parent.childBatches) {
        if(child.status!=="READY_TO_COMMIT"||child.commit||!child.assessmentSchoolId) return "child_batch_not_ready";
        const participation=await tx.assessmentSchool.findFirst({
          where:{id:child.assessmentSchoolId,assessmentId,councilId,status:{in:["ACCEPTED","ACTIVE"]},
            councilSchool:{status:"ACTIVE",school:{status:"ACTIVE"}}},
          select:{id:true}
        });
        if(!participation) return "school_unavailable";
        const selected=await tx.assessmentCandidate.findMany({
          where:{assessmentSchoolId:child.assessmentSchoolId},
          include:{grade:{select:{gradeCode:true,areas:{where:{status:"ACTIVE"},select:{id:true,required:true}}}}}
        });
        if(!selected.length) return "no_candidates";
        const stagedByKey=new Map<string,typeof child.stagedCandidates[number]>();
        for(const staged of child.stagedCandidates) {
          const context=staged.row.parsedContext as {gradeId?:string}|null;
          if(!context?.gradeId||!staged.matchedLearnerId) continue;
          const key=staged.matchedLearnerId+":"+context.gradeId;
          if(stagedByKey.has(key)) return "duplicate_candidate";
          const identity=staged.row.identityFields as {learnerIdentifier?:string};
          const sourceIdentifier=normalizeLearnerIdentifier(identity.learnerIdentifier??"");
          const candidateIdentifier=normalizeLearnerIdentifier(staged.learner?.normalizedIdentifier??"");
          const globalIdentities=new Set([sourceIdentifier,candidateIdentifier,staged.matchedLearnerId].filter(Boolean));
          for(const globalIdentity of globalIdentities) {
            const priorParticipation=globallyMatched.get(globalIdentity);
            if(priorParticipation && priorParticipation!==child.assessmentSchoolId) return "cross_school_duplicate_candidate";
            globallyMatched.set(globalIdentity,child.assessmentSchoolId);
          }
          stagedByKey.set(key,staged);
        }
        if(stagedByKey.size!==selected.length) return "candidate_coverage";
        for(const candidate of selected) {
          const staged=stagedByKey.get(candidate.learnerId+":"+candidate.assessmentGradeId);
          if(!staged) return "candidate_coverage";
          const resultByArea=new Map(staged.results.map(item=>[item.assessmentLearningAreaId,item]));
          for(const area of candidate.grade.areas.filter(item=>item.required)) {
            const result=resultByArea.get(area.id);
            if(!result||!["RECORDED","EXEMPT","NOT_ASSESSED"].includes(result.markState)) return "required_results_incomplete";
          }
        }

        const submission=await tx.assessmentSubmission.findUnique({
          where:{assessmentSchoolId:child.assessmentSchoolId},
          include:{currentRevision:{select:{id:true,status:true,_count:{select:{candidateResults:true}}}}}
        });
        let submissionId=submission?.id;
        let revisionId=submission?.currentRevision?.id;
        if(submission) {
          if(submission.status!=="DRAFT"||submission.currentRevision?.status!=="DRAFT"||
            (submission.currentRevision?._count.candidateResults??0)>0) return "submission_locked";
        } else {
          const created=await tx.assessmentSubmission.create({data:{assessmentSchoolId:child.assessmentSchoolId,status:"DRAFT"},select:{id:true}});
          const revision=await tx.submissionRevision.create({data:{assessmentSubmissionId:created.id,revisionNumber:1,status:"DRAFT",createdBy:access.actorId},select:{id:true}});
          await tx.assessmentSubmission.update({where:{id:created.id},data:{currentRevisionId:revision.id}});
          submissionId=created.id;revisionId=revision.id;
        }
        if(!submissionId||!revisionId) return "submission_unavailable";
        for(const candidate of selected) {
          const staged=stagedByKey.get(candidate.learnerId+":"+candidate.assessmentGradeId)!;
          const resultsByArea=new Map(staged.results.map(item=>[item.assessmentLearningAreaId,item]));
          const requiredStates=candidate.grade.areas.filter(area=>area.required).map(area=>resultsByArea.get(area.id)?.markState??"MISSING");
          await tx.candidateResult.create({
            data:{
              submissionRevisionId:revisionId,assessmentCandidateId:candidate.id,assessmentGradeId:candidate.assessmentGradeId,
              completenessState:getCandidateCompleteness(requiredStates as Array<"RECORDED"|"MISSING"|"EXEMPT"|"NOT_ASSESSED"|"INVALID">),
              learningAreaResults:{create:candidate.grade.areas.map(area=>{
                const stagedResult=resultsByArea.get(area.id);
                return {assessmentGradeId:candidate.assessmentGradeId,assessmentLearningAreaId:area.id,
                  markState:stagedResult?.markState??"MISSING",numericMark:stagedResult?.numericMark??null,
                  sourceCellValueId:stagedResult?.sourceCellValueId??null};
              })}
            }
          });
        }
        await tx.importCommit.create({data:{importBatchId:child.id,submissionRevisionId:revisionId,committedBy:access.actorId}});
        await tx.importBatch.update({where:{id:child.id},data:{status:"COMMITTED",completedAt:new Date()}});
        prepared.push({participationId:child.assessmentSchoolId,submissionId,revisionId,candidateCount:selected.length,batchId:child.id});
      }
      await tx.importBatch.update({where:{id:parent.id},data:{status:"COMMITTED",completedAt:new Date()}});
      await tx.auditEvent.create({
        data:{actorUserId:access.actorId,scopeType:"COUNCIL",scopeId:councilId,action:"COUNCIL_ASSESSMENT_WORKBOOK_COMMITTED",
          resourceType:"IMPORT_BATCH",resourceId:parent.id,
          reason:"Validated council workbook rows were atomically committed as school-scoped DRAFT submission revisions. No school submission was submitted or accepted.",
          afterRef:{assessmentId,parentBatchId:parent.id,schoolCommits:prepared}}
      });
      return "success";
    },{isolationLevel:"Serializable",timeout:60_000});
    revalidatePath("/workspace/councils/"+councilId+"/assessments/"+assessmentId);
    revalidatePath("/workspace/councils/"+councilId+"/assessments/"+assessmentId+"/imports/"+batchId);
    redirect("/workspace/councils/"+councilId+"/assessments/"+assessmentId+"/imports/"+batchId+((outcome==="success"||outcome==="already_committed")?"?committed=1":"?error="+outcome));
  } catch(error) {
    if(error&&typeof error==="object"&&"digest" in error) throw error;
    console.error("Council workbook commit failed",{code:error&&typeof error==="object"?(error as {code?:string}).code:"UNKNOWN"});
    redirect("/workspace/councils/"+councilId+"/assessments/"+assessmentId+"/imports/"+batchId+"?error=commit_failed");
  } finally {await prisma.$disconnect().catch(()=>undefined);}
}

export async function completeCouncilWorkbookUpload(input: {
  councilId: string; assessmentId: string; storageKey: string; originalName: string; byteSize: number;
}): Promise<{ ok: true; batchId: string; sheetCount: number } | { ok: false; error: string }> {
  const { councilId, assessmentId, storageKey, originalName, byteSize } = input;
  const authUserId = await authenticatedUserId();
  if (!authUserId) return { ok: false, error: "unauthenticated" };
  if (typeof storageKey !== "string" || !UUID.test(councilId) || !UUID.test(assessmentId) ||
      !councilPathIsOwned(storageKey, authUserId, councilId, assessmentId)) return { ok: false, error: "invalid_upload" };
  let supabase;
  try { supabase = await createSupabaseServerClient(); }
  catch { return { ok: false, error: "storage_unavailable" }; }
  if (typeof originalName !== "string" || !originalName.toLowerCase().endsWith(".xlsx") ||
      !Number.isSafeInteger(byteSize) || byteSize < 22 || byteSize > XLSX_LIMITS.compressedBytes) {
    await supabase.storage.from(BUCKET).remove([storageKey]);
    return { ok: false, error: "invalid_file" };
  }

  const downloaded = await supabase.storage.from(BUCKET).download(storageKey);
  if (downloaded.error || !downloaded.data) {
    await supabase.storage.from(BUCKET).remove([storageKey]);
    return { ok: false, error: "file_unavailable" };
  }
  const bytes = new Uint8Array(await downloaded.data.arrayBuffer());
  if (bytes.byteLength !== byteSize || bytes.byteLength > XLSX_LIMITS.compressedBytes) { await supabase.storage.from(BUCKET).remove([storageKey]); return { ok: false, error: "file_size_mismatch" }; }

  let workbook;
  try { workbook = parseXlsxWorkbook(bytes); }
  catch (error) { await supabase.storage.from(BUCKET).remove([storageKey]); return { ok: false, error: error instanceof Error ? error.message : "invalid_workbook" }; }
  if (!workbook.sheets.some((sheet) => !sheet.hidden && sheet.rows.length > 0)) { await supabase.storage.from(BUCKET).remove([storageKey]); return { ok: false, error: "no_visible_sheets" }; }

  const hash = await crypto.subtle.digest("SHA-256", bytes);
  const digest = [...new Uint8Array(hash)].map((value) => value.toString(16).padStart(2, "0")).join("");
  const prisma = createApplicationPrisma();
  try {
    const created = await prisma.$transaction(async (tx) => {
      const existing = await tx.importBatch.findFirst({
        where: { assessmentId, batchKind: "COUNCIL_WORKBOOK", sourceFile: { storageKey } },
        select: { id: true }
      });
      if (existing) return { id: existing.id, removeStorage: false, sheetCount: workbook.sheets.length };

      const access = await getCouncilImportAccess(tx, authUserId, councilId, assessmentId);
      if (!access) return null;
      const pending = await tx.importBatch.count({
        where: { assessmentId, batchKind: "COUNCIL_WORKBOOK", status: { notIn: ["COMMITTED", "FAILED", "REJECTED"] } }
      });
      if (pending > 0) return { id: null, removeStorage: true, sheetCount: 0 };

      const file = await tx.sourceFile.create({
        data: {
          storageKey, originalName: originalName.slice(0, 255), mimeType: MIME,
          byteSize: BigInt(bytes.byteLength), sha256: digest, uploadedBy: access.actorId
        }
      });
      const batch = await tx.importBatch.create({
        data: {
          sourceFileId: file.id, assessmentId, assessmentSchoolId: null, batchKind: "COUNCIL_WORKBOOK",
          idempotencyKey: storageKey.split("/").at(-1)!.replace(/\.xlsx$/i, ""),
          initiatedBy: access.actorId, status: "RECEIVED",
          sheets: { create: workbook.sheets.map((sheet) => ({
            sheetName: sheet.name.slice(0, 255), sheetIndex: sheet.index,
            dimensions: { hidden: sheet.hidden, rowCount: sheet.rows.length }
          })) }
        },
        select: { id: true }
      });
      await tx.auditEvent.create({
        data: {
          actorUserId: access.actorId, scopeType: "COUNCIL", scopeId: councilId,
          action: "COUNCIL_ASSESSMENT_WORKBOOK_UPLOADED", resourceType: "IMPORT_BATCH", resourceId: batch.id,
          reason: "Council administrator uploaded a private consolidated XLSX workbook for assessment reconciliation.",
          afterRef: { councilId, assessmentId, batchId: batch.id, sourceFileId: file.id, byteSize: bytes.byteLength, sha256: digest, sheetCount: workbook.sheets.length }
        }
      });
      return { id: batch.id, removeStorage: false, sheetCount: workbook.sheets.length };
    }, { isolationLevel: "Serializable", timeout: 25_000 });

    if (!created || !created.id) {
      await supabase.storage.from(BUCKET).remove([storageKey]);
      return { ok: false, error: "forbidden_or_locked" };
    }
    revalidatePath("/workspace/councils/" + councilId + "/assessments/" + assessmentId);
    return { ok: true, batchId: created.id, sheetCount: created.sheetCount };
  } catch (error) {
    await supabase.storage.from(BUCKET).remove([storageKey]).catch(() => undefined);
    console.error("Council workbook upload finalization failed", {
      code: error && typeof error === "object" ? (error as { code?: string }).code : "UNKNOWN"
    });
    return { ok: false, error: "upload_finalize_failed" };
  } finally {
    await prisma.$disconnect().catch(() => undefined);
  }
}
