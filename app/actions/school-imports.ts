"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { createApplicationPrisma } from "@/lib/db/prisma";
import { hasPermission, resolveAccessContext } from "@/lib/authz/access";
import { findAccessProfile, toAccessUser } from "@/lib/authz/repository";
import { parseManualResultInput, normalizeLearnerIdentifier, getCandidateCompleteness } from "@/lib/schools/validation";
import { parseXlsxWorkbook, XLSX_LIMITS, type WorkbookCell } from "@/lib/imports/xlsx";
import { parseWorkbookMark } from "@/lib/imports/validation";
import { normalizeGenderCode, resolveWorkbookIdentity } from "@/lib/imports/identity-match";
import { isLearningAreaAssigned } from "@/lib/imports/teacher-scope";
import type { Prisma } from "@/generated/prisma/client";

const BUCKET = "school-assessment-imports";
const MIME = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const COLUMN = /^[A-Z]{1,3}$/i;
const MAX_STAGED_ROWS = 1000;

type ImportAccess = { actorId: string; authUserId: string; participationId: string; councilId: string; isSchoolAdmin: boolean; assignments: Array<{ assessmentLearningAreaId: string; schoolStreamId: string | null; learningArea: { assessmentGradeId: string } }> };

function isAssignedArea(access: ImportAccess, areaId: string, gradeId: string, streamId: string | null): boolean {
  return access.isSchoolAdmin || isLearningAreaAssigned(access.assignments, areaId, gradeId, streamId);
}

async function authenticatedUserId(): Promise<string | null> {
  try {
    const supabase = await createSupabaseServerClient();
    const result = await supabase.auth.getUser();
    return result.error ? null : result.data.user?.id ?? null;
  } catch { return null; }
}

async function getImportAccess(
  tx: Prisma.TransactionClient,
  authUserId: string,
  schoolId: string,
  assessmentId: string
): Promise<ImportAccess | null> {
  const actor = await findAccessProfile(tx, authUserId);
  if (!actor || actor.status !== "ACTIVE") return null;
  const context = resolveAccessContext(toAccessUser(actor), { type: "SCHOOL", schoolId });
  if (!context) return null;
  const isSchoolAdmin = hasPermission(context, "school.staff.manage");
  if (!isSchoolAdmin && !hasPermission(context, "school.assessments.results.enter")) return null;
  const assignments = isSchoolAdmin ? [] : await tx.teacherAssignment.findMany({
    where: { membershipId: context.membership.id, status: "ACTIVE", learningArea: { is: { grade: { is: { assessmentId } } } } },
    select: { assessmentLearningAreaId: true, schoolStreamId: true, learningArea: { select: { assessmentGradeId: true } } }
  });
  if (!isSchoolAdmin && assignments.length === 0) return null;
  const now = new Date();
  const participation = await tx.assessmentSchool.findFirst({
    where: {
      assessmentId, status: { in: ["ACCEPTED", "ACTIVE"] },
      councilSchool: {
        schoolId, status: "ACTIVE", school: { status: "ACTIVE" },
        AND: [{ OR: [{ startsAt: null }, { startsAt: { lte: now } }] }, { OR: [{ endsAt: null }, { endsAt: { gt: now } }] }]
      },
      assessment: { status: "OPEN", closesAt: { gt: now }, council: { status: "ACTIVE" } }
    },
    select: { id: true, councilId: true, submission: { select: {
      id: true, status: true, currentRevision: { select: { id: true, status: true, _count: { select: { candidateResults: true } } } }
    } } }
  });
  if (!participation) return null;
  const submission = participation.submission;
  if (submission && (submission.status !== "DRAFT" || submission.currentRevision?.status !== "DRAFT" ||
      (isSchoolAdmin && (submission.currentRevision?._count.candidateResults ?? 0) > 0))) return null;
  const candidates = await tx.assessmentCandidate.count({ where: { assessmentSchoolId: participation.id } });
  if (!candidates) return null;
  return { actorId: actor.id, authUserId, participationId: participation.id, councilId: participation.councilId, isSchoolAdmin, assignments };
}

function importPathIsOwned(path: string, authUserId: string, schoolId: string, assessmentId: string): boolean {
  const parts = path.split("/");
  return parts.length === 4 && parts[0] === authUserId && parts[1] === schoolId &&
    parts[2] === assessmentId && /^[0-9a-f-]{36}\.xlsx$/i.test(parts[3]);
}

function cellByColumn(row: { cells: WorkbookCell[] }, column: string | undefined): WorkbookCell | undefined {
  if (!column) return undefined;
  return row.cells.find((cell) => cell.reference.replace(/[0-9]/g, "").toUpperCase() === column.toUpperCase());
}

function cellValue(cell: WorkbookCell | undefined): string | null {
  if (!cell) return null;
  if (cell.type === "formula") return cell.cachedValueText;
  return cell.rawText;
}

function nameKey(value: string): string {
  return value.trim().replace(/\s+/g, " ").toLocaleLowerCase("en");
}

function rowReference(sheetIndex: number, rowNumber: number): string {
  return sheetIndex + ":" + rowNumber;
}

export async function createSchoolWorkbookUpload(input: {
  schoolId: string; assessmentId: string; originalName: string; byteSize: number; mimeType: string;
}): Promise<{ ok: true; path: string; token: string } | { ok: false; error: string }> {
  const { schoolId, assessmentId, originalName, byteSize, mimeType } = input;
  if (!UUID.test(schoolId) || !UUID.test(assessmentId)) return { ok: false, error: "invalid_scope" };
  if (!originalName.toLowerCase().endsWith(".xlsx") || byteSize < 22 || byteSize > XLSX_LIMITS.compressedBytes ||
      (mimeType && mimeType !== MIME && mimeType !== "application/octet-stream")) return { ok: false, error: "invalid_file" };
  const authUserId = await authenticatedUserId();
  if (!authUserId) return { ok: false, error: "unauthenticated" };
  const prisma = createApplicationPrisma();
  try {
    const access = await prisma.$transaction(async (tx) => {
      const current = await getImportAccess(tx, authUserId, schoolId, assessmentId);
      if (!current) return null;
      const pending = await tx.importBatch.count({ where: { assessmentId, assessmentSchoolId: current.participationId, status: { notIn: ["COMMITTED", "FAILED", "REJECTED"] } } });
      return pending === 0 ? current : null;
    }, { isolationLevel: "Serializable" });
    if (!access) return { ok: false, error: "forbidden_or_locked" };
    const storageKey = authUserId + "/" + schoolId + "/" + assessmentId + "/" + crypto.randomUUID() + ".xlsx";
    const supabase = await createSupabaseServerClient();
    const signed = await supabase.storage.from(BUCKET).createSignedUploadUrl(storageKey, { upsert: false });
    if (signed.error || !signed.data?.token) {
      console.error("Workbook signed upload URL failed", { code: signed.error?.name ?? "UNKNOWN" });
      return { ok: false, error: "storage_unavailable" };
    }
    return { ok: true, path: storageKey, token: signed.data.token };
  } catch (error) {
    console.error("Workbook upload authorization failed", { code: error instanceof Error ? error.name : "UnknownError" });
    return { ok: false, error: "upload_unavailable" };
  } finally {
    await prisma.$disconnect().catch(() => undefined);
  }
}

export async function completeSchoolWorkbookUpload(input: {
  schoolId: string; assessmentId: string; storageKey: string; originalName: string; byteSize: number;
}): Promise<{ ok: true; batchId: string } | { ok: false; error: string }> {
  const { schoolId, assessmentId, storageKey, originalName, byteSize } = input;
  if (!UUID.test(schoolId) || !UUID.test(assessmentId) || !importPathIsOwned(storageKey, (await authenticatedUserId()) ?? "", schoolId, assessmentId)) {
    return { ok: false, error: "invalid_upload" };
  }
  if (!originalName.toLowerCase().endsWith(".xlsx") || byteSize < 22 || byteSize > XLSX_LIMITS.compressedBytes) return { ok: false, error: "invalid_file" };
  const authUserId = await authenticatedUserId();
  if (!authUserId) return { ok: false, error: "unauthenticated" };
  const supabase = await createSupabaseServerClient();
  const downloaded = await supabase.storage.from(BUCKET).download(storageKey);
  if (downloaded.error || !downloaded.data) return { ok: false, error: "file_unavailable" };
  const bytes = new Uint8Array(await downloaded.data.arrayBuffer());
  if (bytes.byteLength !== byteSize || bytes.byteLength > XLSX_LIMITS.compressedBytes) return { ok: false, error: "file_size_mismatch" };
  let workbook;
  try { workbook = parseXlsxWorkbook(bytes); }
  catch (error) { return { ok: false, error: error instanceof Error ? error.message : "invalid_workbook" }; }
  if (!workbook.sheets.some((sheet) => !sheet.hidden && sheet.rows.length > 0)) return { ok: false, error: "no_visible_sheets" };
  const hash = await crypto.subtle.digest("SHA-256", bytes);
  const digest = [...new Uint8Array(hash)].map((value) => value.toString(16).padStart(2, "0")).join("");
  const prisma = createApplicationPrisma();
  try {
    const created = await prisma.$transaction(async (tx) => {
      const existing = await tx.importBatch.findFirst({
        where: { assessmentId, sourceFile: { storageKey } },
        select: { id: true, participation: { select: { councilSchool: { select: { schoolId: true } } } } }
      });
      if (existing?.participation?.councilSchool.schoolId === schoolId) return { id: existing.id, removeStorage: false };
      const access = await getImportAccess(tx, authUserId, schoolId, assessmentId);
      if (!access) return null;
      const pending = await tx.importBatch.count({ where: { assessmentId, assessmentSchoolId: access.participationId, status: { notIn: ["COMMITTED", "FAILED", "REJECTED"] } } });
      if (pending > 0) return { id: null, removeStorage: true };
      const file = await tx.sourceFile.create({
        data: { storageKey, originalName: originalName.slice(0, 255), mimeType: MIME, byteSize: BigInt(bytes.byteLength), sha256: digest, uploadedBy: access.actorId }
      });
      const batch = await tx.importBatch.create({
        data: {
          sourceFileId: file.id, assessmentId, assessmentSchoolId: access.participationId,
          idempotencyKey: storageKey.split("/").at(-1)!.replace(/\.xlsx$/i, ""),
          initiatedBy: access.actorId, status: "RECEIVED",
          sheets: { create: workbook.sheets.map((sheet) => ({
            sheetName: sheet.name.slice(0, 255), sheetIndex: sheet.index,
            dimensions: { hidden: sheet.hidden, rowCount: sheet.rows.length } as Prisma.InputJsonValue
          })) }
        },
        select: { id: true }
      });
      await tx.auditEvent.create({
        data: {
          actorUserId: access.actorId, scopeType: "SCHOOL", scopeId: schoolId,
          action: "ASSESSMENT_WORKBOOK_UPLOADED", resourceType: "IMPORT_BATCH", resourceId: batch.id,
          reason: "School administrator uploaded a private XLSX workbook for assessment result import.",
          afterRef: { assessmentId, batchId: batch.id, sourceFileId: file.id, byteSize: bytes.byteLength, sha256: digest, sheetCount: workbook.sheets.length }
        }
      });
      return { id: batch.id, removeStorage: false };
    }, { isolationLevel: "Serializable", timeout: 25_000 });
    if (!created || !created.id) {
      if (created?.removeStorage) await supabase.storage.from(BUCKET).remove([storageKey]);
      return { ok: false, error: "forbidden_or_locked" };
    }
    revalidatePath("/workspace/schools/" + schoolId + "/assessments/" + assessmentId);
    return { ok: true, batchId: created.id };
  } catch (error) {
    console.error("Workbook upload finalization failed", { code: error && typeof error === "object" ? (error as { code?: string }).code : "UNKNOWN" });
    return { ok: false, error: "upload_finalize_failed" };
  } finally {
    await prisma.$disconnect().catch(() => undefined);
  }
}

export async function stageSchoolWorkbookImport(formData: FormData): Promise<void> {
  const schoolId = String(formData.get("schoolId") ?? ""), assessmentId = String(formData.get("assessmentId") ?? "");
  const batchId = String(formData.get("batchId") ?? ""), mappingText = String(formData.get("mappingJson") ?? "");
  let mappings: Array<{ sheetIndex: number; gradeId: string; headerRow: number; dataStartRow: number; dataEndRow?: number; identifierColumn?: string; learnerNameColumn?: string; genderColumn?: string; gradeCodeColumn?: string; areas: Array<{ areaId: string; column: string }> }> = [];
  try {
    const parsed = JSON.parse(mappingText) as { sheets?: typeof mappings };
    mappings = Array.isArray(parsed.sheets) ? parsed.sheets : [];
  } catch { mappings = []; }
  if (![schoolId, assessmentId, batchId].every((value) => UUID.test(value)) || !mappings.length ||
      mappings.length > 50 || mappings.some((item) =>
        !UUID.test(item.gradeId) || !Number.isInteger(item.sheetIndex) || item.sheetIndex < 0 ||
        !Number.isInteger(item.headerRow) || item.headerRow < 1 || !Number.isInteger(item.dataStartRow) || item.dataStartRow <= item.headerRow || item.dataStartRow > XLSX_LIMITS.rowsPerSheet ||
        (item.dataEndRow !== undefined && (!Number.isInteger(item.dataEndRow) || item.dataEndRow < item.dataStartRow || item.dataEndRow > XLSX_LIMITS.rowsPerSheet)) ||
        (!item.identifierColumn && !item.learnerNameColumn) ||
        (!!item.identifierColumn && !COLUMN.test(item.identifierColumn)) ||
        (!!item.learnerNameColumn && !COLUMN.test(item.learnerNameColumn)) ||
        (!!item.genderColumn && !COLUMN.test(item.genderColumn)) ||
        (!!item.gradeCodeColumn && !COLUMN.test(item.gradeCodeColumn)) ||
        !Array.isArray(item.areas) || item.areas.some((area) => !UUID.test(area.areaId) || !COLUMN.test(area.column)))) {
    redirect("/workspace/schools/" + schoolId + "/assessments/" + assessmentId + "/imports/" + batchId + "?error=invalid_mapping");
  }
  const authUserId = await authenticatedUserId();
  if (!authUserId) redirect("/login");
  const prisma = createApplicationPrisma();
  const supabase = await createSupabaseServerClient();
  try {
    const outcome = await prisma.$transaction(async (tx) => {
      const access = await getImportAccess(tx, authUserId, schoolId, assessmentId);
      if (!access) return "forbidden";
      const batch = await tx.importBatch.findFirst({
        where: { id: batchId, assessmentId, assessmentSchoolId: access.participationId, status: "RECEIVED", ...(access.isSchoolAdmin ? {} : { sourceFile: { uploadedBy: access.actorId } }) },
        include: { sourceFile: true, sheets: true }
      });
      if (!batch) return "batch_unavailable";
      const downloaded = await supabase.storage.from(BUCKET).download(batch.sourceFile.storageKey);
      if (downloaded.error || !downloaded.data) return "file_unavailable";
      const bytes = new Uint8Array(await downloaded.data.arrayBuffer());
      if (bytes.byteLength !== Number(batch.sourceFile.byteSize)) return "file_size_mismatch";
      const workbook = parseXlsxWorkbook(bytes);
      const selectedCandidates = await tx.assessmentCandidate.findMany({
        where: { assessmentSchoolId: access.participationId },
        select: {
          id: true, learnerId: true, assessmentGradeId: true, schoolStreamId: true,
          grade: { select: { gradeCode: true, gradeLabel: true, areas: { where: { status: "ACTIVE" }, orderBy: { displayOrder: "asc" }, select: { id: true, name: true, maxMark: true, required: true } } } },
          learner: { select: { learnerIdentifier: true, normalizedIdentifier: true, displayName: true, genderCode: true } }
        }
      });
      const eligibleCandidates = selectedCandidates.filter((candidate) =>
        access.isSchoolAdmin || candidate.grade.areas.some((area) => isAssignedArea(access, area.id, candidate.assessmentGradeId, candidate.schoolStreamId))
      );
      if (!eligibleCandidates.length) return "no_selected_candidates";
      const selectedByGrade = new Map<string, typeof eligibleCandidates>();
      for (const candidate of eligibleCandidates) selectedByGrade.set(candidate.assessmentGradeId, [...(selectedByGrade.get(candidate.assessmentGradeId) ?? []), candidate]);
      const mappedSheetIndexes = new Set<number>(), mappedGradeIds = new Set<string>();
      const normalizedMappings = [];
      for (const mapping of mappings) {
        if (mappedSheetIndexes.has(mapping.sheetIndex) || mappedGradeIds.has(mapping.gradeId)) return "duplicate_sheet_or_grade";
        mappedSheetIndexes.add(mapping.sheetIndex); mappedGradeIds.add(mapping.gradeId);
        const sheet = workbook.sheets.find((item) => item.index === mapping.sheetIndex);
        if (!sheet || sheet.hidden) return "sheet_unavailable";
        if (!selectedByGrade.has(mapping.gradeId)) return "no_selected_candidates_for_grade";
        const lastMappedRow = mapping.dataEndRow ?? sheet.rows.at(-1)?.rowNumber ?? mapping.dataStartRow;
        if (lastMappedRow < mapping.dataStartRow || lastMappedRow - mapping.dataStartRow + 1 > MAX_STAGED_ROWS) return "row_limit";
        const grade = await tx.assessmentGrade.findFirst({
          where: { id: mapping.gradeId, assessmentId, status: "ACTIVE", schoolGrades: { some: { assessmentSchoolId: access.participationId } } },
          select: { id: true, gradeCode: true, areas: { where: { status: "ACTIVE" }, orderBy: { displayOrder: "asc" }, select: { id: true, name: true, maxMark: true, required: true } } }
        });
        if (!grade || !grade.areas.length) return "grade_unavailable";
        const importAreas = grade.areas.filter((area) =>
          access.isSchoolAdmin || access.assignments.some((assignment) => assignment.assessmentLearningAreaId === area.id && assignment.learningArea.assessmentGradeId === grade.id)
        );
        if (!importAreas.length) return "no_assigned_learning_areas";
        const areaMap = new Map(mapping.areas.map((area) => [area.areaId, area.column.toUpperCase()]));
        if (importAreas.some((area) => area.required && !areaMap.has(area.id))) return "required_area_unmapped";
        if (mapping.areas.some((area) => !importAreas.some((item) => item.id === area.areaId))) return "area_unavailable";
        if (new Set(mapping.areas.map((area) => area.column.toUpperCase())).size !== mapping.areas.length) return "duplicate_column_mapping";
        const allColumns = [mapping.identifierColumn?.toUpperCase(), mapping.learnerNameColumn?.toUpperCase(), mapping.genderColumn?.toUpperCase(), mapping.gradeCodeColumn?.toUpperCase(), ...mapping.areas.map((area) => area.column.toUpperCase())]
          .filter((column): column is string => typeof column === "string" && column.length > 0);
        if (new Set(allColumns).size !== allColumns.length) return "duplicate_column_mapping";
        const header = sheet.rows.find((row) => row.rowNumber === mapping.headerRow);
        if (!header) return "header_row_unavailable";
        const headerValues = new Map(header.cells.map((cell) => [cell.reference.replace(/[0-9]/g, "").toUpperCase(), cellValue(cell) ?? ""]));
        const labelledColumns = [mapping.identifierColumn, mapping.learnerNameColumn, mapping.gradeCodeColumn, ...mapping.areas.map((area) => area.column)]
          .filter((column): column is string => typeof column === "string" && column.length > 0).map((column) => column.toUpperCase());
        if (labelledColumns.some((column) => !headerValues.has(column) || !headerValues.get(column)?.trim())) return "mapped_header_missing";
        if (mapping.genderColumn && !sheet.rows.some((row) => cellByColumn(row, mapping.genderColumn))) return "mapped_header_missing";
        const importSheet = batch.sheets.find((item) => item.sheetIndex === sheet.index);
        if (!importSheet) return "sheet_unavailable";
        normalizedMappings.push({ mapping, sheet, grade, importAreas, areaMap, importSheetId: importSheet.id });
      }
      if (!normalizedMappings.length) return "invalid_mapping";

      type PreparedRow = {
        importSheetId: string; rowNumber: number; rowKind: string;
        identityFields: Prisma.InputJsonValue; parsedContext: Prisma.InputJsonValue;
        matchedLearnerId: string | null; gradeCode: string; identityStatus: string;
        cells: Array<{ cellReference: string; rawType: string; rawText: string | null; formulaText: string | null; cachedValueText: string | null; mappedField: string }>;
        results: Array<{ assessmentLearningAreaId: string; cellReference: string; markState: "RECORDED" | "MISSING" | "EXEMPT" | "NOT_ASSESSED" | "INVALID"; numericMark: string | null }>;
      };
      const preparedRows: PreparedRow[] = [];
      const issueData: Array<{ importBatchId: string; importRowReference: string; code: string; severity: "ERROR"; message: string }> = [];
      const stagedLearnerKeys = new Set<string>(), seenIdentifiers = new Set<string>();
      let actualRows = 0;

      for (const item of normalizedMappings) {
        const { mapping, sheet, grade, importAreas, areaMap, importSheetId } = item;
        const candidates = selectedByGrade.get(grade.id) ?? [];
        const sourceRows = sheet.rows.filter((row) => row.rowNumber >= mapping.dataStartRow && (mapping.dataEndRow === undefined || row.rowNumber <= mapping.dataEndRow));
        for (const sourceRow of sourceRows) {
          const identifier = (cellValue(cellByColumn(sourceRow, mapping.identifierColumn)) ?? "").trim();
          const learnerName = mapping.learnerNameColumn ? (cellValue(cellByColumn(sourceRow, mapping.learnerNameColumn)) ?? "").trim() : "";
          const genderValue = mapping.genderColumn ? (cellValue(cellByColumn(sourceRow, mapping.genderColumn)) ?? "").trim() : "";
          const gradeValue = mapping.gradeCodeColumn ? (cellValue(cellByColumn(sourceRow, mapping.gradeCodeColumn)) ?? "").trim() : "";
          const hasData = !!identifier || !!learnerName || mapping.areas.some((area) => !!cellValue(cellByColumn(sourceRow, area.column))?.trim());
          if (!hasData) continue;
          actualRows++;
          if (actualRows > MAX_STAGED_ROWS) return "row_limit";
          const identityMatch = resolveWorkbookIdentity({ learnerIdentifier: identifier, learnerName, genderCode: genderValue }, candidates.map((candidate) => ({
            learnerId: candidate.learnerId,
            normalizedIdentifier: candidate.learner.normalizedIdentifier,
            displayName: candidate.learnerNameSnapshot,
            genderCode: candidate.learner.genderCode
          })));
          const matched = identityMatch.learnerId ? candidates.find((candidate) => candidate.learnerId === identityMatch.learnerId) : undefined;
          const key = matched ? matched.learnerId + ":" + grade.id : "";
          const normalized = normalizeLearnerIdentifier(identifier);
          const duplicateKey = normalized ? grade.id + ":" + normalized : matched ? grade.id + ":" + matched.learnerId : "";
          let identityStatus: string = identityMatch.status;
          if (matched && !access.isSchoolAdmin && !importAreas.some((area) => isAssignedArea(access, area.id, grade.id, matched.schoolStreamId))) identityStatus = "NOT_ASSIGNED";
          if (matched && identityMatch.method === "IDENTIFIER" && learnerName && nameKey(learnerName) !== nameKey(matched.learnerNameSnapshot)) identityStatus = "NAME_MISMATCH";
          if (matched && identityMatch.method === "IDENTIFIER" && genderValue && matched.learner.genderCode && normalizeGenderCode(genderValue) !== normalizeGenderCode(matched.learner.genderCode)) identityStatus = "GENDER_MISMATCH";
          if (gradeValue && gradeValue.toUpperCase() !== grade.gradeCode.toUpperCase()) identityStatus = "GRADE_MISMATCH";
          if (duplicateKey && seenIdentifiers.has(duplicateKey)) identityStatus = "DUPLICATE";
          if (duplicateKey) seenIdentifiers.add(duplicateKey);
          if (matched && ["MATCHED", "NAME_MISMATCH"].includes(identityStatus) && key) stagedLearnerKeys.add(key);
          const ref = rowReference(sheet.index, sourceRow.rowNumber);
          const cells: PreparedRow["cells"] = [], results: PreparedRow["results"] = [];
          // Unmatched rows retain only the teacher's assigned-area union so a later
          // identity correction can recover their marks. Commit re-filters by the
          // matched learner's exact stream before writing anything.
          const rowAreas = matched
            ? grade.areas.filter((area) => isAssignedArea(access, area.id, grade.id, matched.schoolStreamId))
            : importAreas;
          for (const area of rowAreas) {
            const column = areaMap.get(area.id), sourceCell = column ? cellByColumn(sourceRow, column) : undefined;
            const cellReference = sourceCell?.reference ?? (column ? column + sourceRow.rowNumber : "UNMAPPED_" + area.id);
            const parsed = parseWorkbookMark(sourceCell, area.maxMark.toString());
            cells.push({
              cellReference, rawType: sourceCell?.type ?? "blank", rawText: sourceCell?.rawText ?? null,
              formulaText: sourceCell?.formulaText ?? null, cachedValueText: sourceCell?.cachedValueText ?? null,
              mappedField: "learningArea:" + area.id
            });
            results.push({ assessmentLearningAreaId: area.id, cellReference, ...parsed });
            if (parsed.markState === "INVALID") issueData.push({
              importBatchId: batch.id, importRowReference: ref, code: "INVALID_MARK_" + area.id, severity: "ERROR",
              message: "The value for " + area.name + " is not a valid mark within the configured maximum."
            });
            if (area.required && (parsed.markState === "MISSING" || parsed.markState === "INVALID")) issueData.push({
              importBatchId: batch.id, importRowReference: ref, code: "REQUIRED_MARK_MISSING_" + area.id, severity: "ERROR",
              message: "A valid result is required for " + area.name + "."
            });
          }
          if (identityStatus !== "MATCHED") {
            const messages: Record<string, string> = {
              MISSING_IDENTIFIER: "Both a unique learner identifier and learner name are missing.",
              NOT_SELECTED: "No selected learner matches the supplied identifier or exact name and gender for this grade.",
              AMBIGUOUS_NAME: "More than one selected learner matches this name and gender. Choose the correct learner manually.",
              NOT_ASSIGNED: "The learner is outside your assigned class streams or learning areas.",
              NAME_MISMATCH: "The workbook name differs from the learner register.",
              GENDER_MISMATCH: "The workbook gender differs from the learner register. Confirm the correct learner before importing.",
              GRADE_MISMATCH: "The row grade code differs from the selected worksheet grade.",
              DUPLICATE: "This learner appears more than once in the workbook for this grade."
            };
            issueData.push({ importBatchId: batch.id, importRowReference: ref, code: identityStatus, severity: "ERROR", message: messages[identityStatus] ?? "Learner identity requires review." });
          }
          preparedRows.push({
            importSheetId, rowNumber: sourceRow.rowNumber, rowKind: "DATA",
            identityFields: { learnerIdentifier: identifier, learnerName, genderCode: genderValue, gradeCode: gradeValue } as Prisma.InputJsonValue,
            parsedContext: { gradeId: grade.id, rowReference: ref, matchMethod: identityMatch.method } as Prisma.InputJsonValue,
            matchedLearnerId: ["MATCHED", "NAME_MISMATCH", "GENDER_MISMATCH"].includes(identityStatus) ? matched?.learnerId ?? null : null,
            gradeCode: grade.gradeCode, identityStatus, cells, results
          });
        }
      }
      if (!actualRows) return "no_data_rows";
      const missingCandidates = eligibleCandidates.filter((candidate) => !stagedLearnerKeys.has(candidate.learnerId + ":" + candidate.assessmentGradeId));
      const totalStagedRows = preparedRows.length + missingCandidates.length;
      const stagedCellCount = preparedRows.reduce((sum, row) => sum + row.cells.length, 0) +
        missingCandidates.reduce((sum, candidate) => sum + candidate.grade.areas.length, 0);
      if (totalStagedRows > MAX_STAGED_ROWS) return "row_limit";
      if (stagedCellCount > 30_000) return "cell_limit";

      await tx.importBatch.update({ where: { id: batch.id }, data: { status: "PARSING" } });
      const profile = await tx.importProfile.create({
        data: { councilId: access.councilId, name: "School XLSX import " + batch.id.slice(0, 8), format: "XLSX" },
        select: { id: true }
      });
      const profileVersion = await tx.importProfileVersion.create({
        data: { importProfileId: profile.id, version: 1, parserVersion: "xlsx-parser/1", mappingDefinition: mappings as unknown as Prisma.InputJsonValue },
        select: { id: true }
      });
      await tx.importBatch.update({ where: { id: batch.id }, data: { profileVersionId: profileVersion.id } });
      if (missingCandidates.length) {
        const syntheticSheet = await tx.importSheet.create({
          data: { importBatchId: batch.id, sheetName: "Manual corrections", sheetIndex: 999,
            dimensions: { synthetic: true, rowCount: missingCandidates.length } as Prisma.InputJsonValue }, select: { id: true }
        });
        for (let index = 0; index < missingCandidates.length; index++) {
          const candidate = missingCandidates[index], rowNumber = index + 1, ref = rowReference(999, rowNumber);
          const assignedAreas = candidate.grade.areas.filter((area) => isAssignedArea(access, area.id, candidate.assessmentGradeId, candidate.schoolStreamId));
          const cells = assignedAreas.map((area) => ({
            cellReference: "MANUAL_" + area.id, rawType: "blank", rawText: null, formulaText: null, cachedValueText: null,
            mappedField: "learningArea:" + area.id
          }));
          const results = assignedAreas.map((area) => ({
            assessmentLearningAreaId: area.id, cellReference: "MANUAL_" + area.id, markState: "MISSING" as const, numericMark: null
          }));
          preparedRows.push({
            importSheetId: syntheticSheet.id, rowNumber, rowKind: "MANUAL_MISSING_CANDIDATE",
            identityFields: { learnerIdentifier: candidate.learner.learnerIdentifier, learnerName: candidate.learner.displayName } as Prisma.InputJsonValue,
            parsedContext: { gradeId: candidate.assessmentGradeId, rowReference: ref, synthetic: true } as Prisma.InputJsonValue,
            matchedLearnerId: candidate.learnerId, gradeCode: candidate.grade.gradeCode, identityStatus: "MATCHED", cells, results
          });
          issueData.push({ importBatchId: batch.id, importRowReference: ref, code: "CANDIDATE_NOT_IN_WORKBOOK", severity: "ERROR",
            message: "This selected learner was not in the source workbook. Enter the results manually in this correction row." });
          for (const area of assignedAreas.filter((item) => item.required)) issueData.push({
            importBatchId: batch.id, importRowReference: ref, code: "REQUIRED_MARK_MISSING_" + area.id, severity: "ERROR",
            message: "A valid result is required for " + area.name + "."
          });
        }
      }

      const rowIdByKey = new Map<string, string>();
      for (let offset = 0; offset < preparedRows.length; offset += 500) {
        const part = preparedRows.slice(offset, offset + 500);
        const created = await tx.importRow.createManyAndReturn({
          data: part.map((row) => ({ importSheetId: row.importSheetId, rowNumber: row.rowNumber, rowKind: row.rowKind, identityFields: row.identityFields, parsedContext: row.parsedContext })),
          select: { id: true, importSheetId: true, rowNumber: true }
        });
        for (const row of created) rowIdByKey.set(row.importSheetId + ":" + row.rowNumber, row.id);
      }
      const cellData: Array<{ importRowId: string; cellReference: string; rawType: string; rawText: string | null; formulaText: string | null; cachedValueText: string | null; mappedField: string }> = [];
      for (const row of preparedRows) {
        const rowId = rowIdByKey.get(row.importSheetId + ":" + row.rowNumber)!;
        for (const cell of row.cells) cellData.push({ importRowId: rowId, ...cell });
      }
      const cellIdByKey = new Map<string, string>();
      for (let offset = 0; offset < cellData.length; offset += 500) {
        const created = await tx.importCellValue.createManyAndReturn({
          data: cellData.slice(offset, offset + 500),
          select: { id: true, importRowId: true, cellReference: true }
        });
        for (const cell of created) cellIdByKey.set(cell.importRowId + ":" + cell.cellReference, cell.id);
      }
      const stagedCandidateIdByRow = new Map<string, string>();
      const stagedCandidateData = preparedRows.map((row) => ({
        importBatchId: batch.id, importRowId: rowIdByKey.get(row.importSheetId + ":" + row.rowNumber)!,
        matchedLearnerId: row.matchedLearnerId, gradeCode: row.gradeCode, identityStatus: row.identityStatus
      }));
      for (let offset = 0; offset < stagedCandidateData.length; offset += 500) {
        const created = await tx.stagedCandidate.createManyAndReturn({
          data: stagedCandidateData.slice(offset, offset + 500), select: { id: true, importRowId: true }
        });
        for (const candidate of created) stagedCandidateIdByRow.set(candidate.importRowId, candidate.id);
      }
      const stagedResultData = preparedRows.flatMap((row) => {
        const rowId = rowIdByKey.get(row.importSheetId + ":" + row.rowNumber)!;
        const stagedCandidateId = stagedCandidateIdByRow.get(rowId)!;
        return row.results.map((result) => ({
          importBatchId: batch.id, stagedCandidateId, assessmentLearningAreaId: result.assessmentLearningAreaId,
          sourceCellValueId: cellIdByKey.get(rowId + ":" + result.cellReference)!, markState: result.markState, numericMark: result.numericMark
        }));
      });
      for (let offset = 0; offset < stagedResultData.length; offset += 500) {
        await tx.stagedResult.createMany({ data: stagedResultData.slice(offset, offset + 500) });
      }
      for (let offset = 0; offset < issueData.length; offset += 500) {
        await tx.validationIssue.createMany({ data: issueData.slice(offset, offset + 500) });
      }
      const issueCount = await tx.validationIssue.count({ where: { importBatchId: batch.id, status: "OPEN", severity: "ERROR" } });
      await tx.importBatch.update({ where: { id: batch.id }, data: { status: issueCount ? "NEEDS_REVIEW" : "READY_TO_COMMIT" } });
      await tx.auditEvent.create({
        data: { actorUserId: access.actorId, scopeType: "SCHOOL", scopeId: schoolId, action: "ASSESSMENT_WORKBOOK_STAGED",
          resourceType: "IMPORT_BATCH", resourceId: batch.id,
          reason: "Mapped worksheets were staged against selected school candidates and configured learning areas; row-level issues were recorded for correction.",
          afterRef: { worksheetCount: mappings.length, stagedRows: actualRows, missingSelectedCandidates: missingCandidates.length, issueCount } }
      });
      return "success";
    }, { isolationLevel: "Serializable", timeout: 25_000 });
    revalidatePath("/workspace/schools/" + schoolId + "/assessments/" + assessmentId + "/imports/" + batchId);
    if (outcome === "success") redirect("/workspace/schools/" + schoolId + "/assessments/" + assessmentId + "/imports/" + batchId);
    redirect("/workspace/schools/" + schoolId + "/assessments/" + assessmentId + "/imports/" + batchId + "?error=" + outcome);
  } catch (error) {
    if (error && typeof error === "object" && "digest" in error) throw error;
    const reason = error instanceof Error && ["sheet_unavailable", "row_limit", "no_data_rows"].includes(error.message) ? error.message : "staging_failed";
    console.error("Workbook staging failed", { code: error && typeof error === "object" ? (error as { code?: string }).code : "UNKNOWN" });
    redirect("/workspace/schools/" + schoolId + "/assessments/" + assessmentId + "/imports/" + batchId + "?error=" + reason);
  } finally { await prisma.$disconnect().catch(() => undefined); }
}

export async function resolveSchoolWorkbookCandidate(formData: FormData): Promise<void> {
  const schoolId = String(formData.get("schoolId") ?? ""), assessmentId = String(formData.get("assessmentId") ?? "");
  const batchId = String(formData.get("batchId") ?? ""), stagedCandidateId = String(formData.get("stagedCandidateId") ?? "");
  const candidateId = String(formData.get("candidateId") ?? ""), action = String(formData.get("action") ?? "MATCH");
  const authUserId = await authenticatedUserId();
  if (!authUserId) redirect("/login");
  const prisma = createApplicationPrisma();
  try {
    const outcome = await prisma.$transaction(async (tx) => {
      const access = await getImportAccess(tx, authUserId, schoolId, assessmentId);
      if (!access) return "forbidden";
      const staged = await tx.stagedCandidate.findFirst({
        where: { id: stagedCandidateId, importBatchId: batchId, batch: { assessmentId, assessmentSchoolId: access.participationId, status: "NEEDS_REVIEW", ...(access.isSchoolAdmin ? {} : { sourceFile: { uploadedBy: access.actorId } }) } },
        include: { row: { include: { sheet: true } } }
      });
      if (!staged) return "row_unavailable";
      if (action === "IGNORE") {
        if (!["DUPLICATE", "NOT_SELECTED", "MISSING_IDENTIFIER", "AMBIGUOUS_NAME", "GENDER_MISMATCH", "GRADE_MISMATCH"].includes(staged.identityStatus)) return "ignore_not_allowed";
        await tx.stagedCandidate.update({ where: { id: staged.id }, data: { identityStatus: "IGNORED_DUPLICATE", matchedLearnerId: null } });
      } else {
        const candidate = await tx.assessmentCandidate.findFirst({
          where: { id: candidateId, assessmentSchoolId: access.participationId, grade: { gradeCode: staged.gradeCode } },
          select: {
            learnerId: true, assessmentGradeId: true, schoolStreamId: true,
            grade: { select: { areas: { where: { status: "ACTIVE" }, select: { id: true } } } }
          }
        });
        if (!candidate || (!access.isSchoolAdmin && !candidate.grade.areas.some((area) =>
          isAssignedArea(access, area.id, candidate.assessmentGradeId, candidate.schoolStreamId)
        ))) return "candidate_unavailable";
        const alreadyMatched = await tx.stagedCandidate.findFirst({
          where: { importBatchId: batchId, matchedLearnerId: candidate.learnerId, id: { not: staged.id }, identityStatus: "MATCHED" },
          include: { row: { include: { sheet: true } }, results: true }
        });
        if (alreadyMatched) {
          const isEmptyPlaceholder = alreadyMatched.row.rowKind === "MANUAL_MISSING_CANDIDATE" &&
            alreadyMatched.results.every((item) => item.markState === "MISSING" && item.numericMark === null);
          if (!isEmptyPlaceholder) return "candidate_already_matched";
          const placeholderRef = rowReference(alreadyMatched.row.sheet.sheetIndex, alreadyMatched.row.rowNumber);
          await tx.stagedCandidate.update({ where: { id: alreadyMatched.id }, data: { matchedLearnerId: null, identityStatus: "IGNORED_DUPLICATE" } });
          await tx.validationIssue.updateMany({
            where: { importBatchId: batchId, importRowReference: placeholderRef, status: "OPEN" },
            data: { status: "RESOLVED", resolution: "The source workbook row was matched to this selected learner; the empty placeholder was retired.", resolvedBy: access.actorId, resolvedAt: new Date() }
          });
        }
        await tx.stagedCandidate.update({ where: { id: staged.id }, data: { matchedLearnerId: candidate.learnerId, identityStatus: "MATCHED" } });
      }
      const ref = rowReference(staged.row.sheet.sheetIndex, staged.row.rowNumber);
      await tx.validationIssue.updateMany({
        where: { importBatchId: batchId, importRowReference: ref, code: { in: ["MISSING_IDENTIFIER", "NOT_SELECTED", "AMBIGUOUS_NAME", "NAME_MISMATCH", "GENDER_MISMATCH", "GRADE_MISMATCH", "DUPLICATE"] }, status: "OPEN" },
        data: { status: "RESOLVED", resolution: action === "IGNORE" ? "Duplicate row ignored by school administrator." : "Mapped to a selected learner by school administrator.", resolvedBy: access.actorId, resolvedAt: new Date() }
      });
      const issueCount = await tx.validationIssue.count({ where: { importBatchId: batchId, status: "OPEN", severity: "ERROR" } });
      await tx.importBatch.update({ where: { id: batchId }, data: { status: issueCount ? "NEEDS_REVIEW" : "READY_TO_COMMIT" } });
      await tx.auditEvent.create({
        data: { actorUserId: access.actorId, scopeType: "SCHOOL", scopeId: schoolId, action: "ASSESSMENT_IMPORT_IDENTITY_CORRECTED",
          resourceType: "STAGED_CANDIDATE", resourceId: staged.id, reason: "An authorized school user resolved a staged learner identity.",
          beforeRef: { identityStatus: staged.identityStatus, matchedLearnerId: staged.matchedLearnerId },
          afterRef: { identityStatus: action === "IGNORE" ? "IGNORED_DUPLICATE" : "MATCHED", candidateId: candidateId || null } }
      });
      return "success";
    }, { isolationLevel: "Serializable" });
    revalidatePath("/workspace/schools/" + schoolId + "/assessments/" + assessmentId + "/imports/" + batchId);
    redirect("/workspace/schools/" + schoolId + "/assessments/" + assessmentId + "/imports/" + batchId + (outcome === "success" ? "" : "?error=" + outcome));
  } catch (error) {
    if (error && typeof error === "object" && "digest" in error) throw error;
    redirect("/workspace/schools/" + schoolId + "/assessments/" + assessmentId + "/imports/" + batchId + "?error=correction_failed");
  } finally { await prisma.$disconnect().catch(() => undefined); }
}

export async function correctSchoolWorkbookResult(formData: FormData): Promise<void> {
  const schoolId = String(formData.get("schoolId") ?? ""), assessmentId = String(formData.get("assessmentId") ?? "");
  const batchId = String(formData.get("batchId") ?? ""), stagedResultId = String(formData.get("stagedResultId") ?? "");
  const markState = String(formData.get("markState") ?? ""), numericMark = String(formData.get("numericMark") ?? "");
  const authUserId = await authenticatedUserId();
  if (!authUserId) redirect("/login");
  const prisma = createApplicationPrisma();
  try {
    const outcome = await prisma.$transaction(async (tx) => {
      const access = await getImportAccess(tx, authUserId, schoolId, assessmentId);
      if (!access) return "forbidden";
      const staged = await tx.stagedResult.findFirst({
        where: { id: stagedResultId, importBatchId: batchId, batch: { assessmentId, assessmentSchoolId: access.participationId, status: "NEEDS_REVIEW", ...(access.isSchoolAdmin ? {} : { sourceFile: { uploadedBy: access.actorId } }) } },
        include: { learningArea: { select: { maxMark: true, required: true } }, candidate: { include: { row: { include: { sheet: true } } } } }
      });
      if (!staged) return "result_unavailable";
      if (!access.isSchoolAdmin) {
        const ownerCandidate = await tx.assessmentCandidate.findFirst({
          where: { learnerId: staged.candidate.matchedLearnerId ?? "", assessmentSchoolId: access.participationId },
          select: { assessmentGradeId: true, schoolStreamId: true }
        });
        if (!ownerCandidate || !isAssignedArea(access, staged.assessmentLearningAreaId, ownerCandidate.assessmentGradeId, ownerCandidate.schoolStreamId)) return "forbidden";
      }
      const parsed = parseManualResultInput({ markState, numericMark: markState === "RECORDED" ? numericMark : "", maxMark: staged.learningArea.maxMark.toString() });
      if (!parsed) return "invalid_mark";
      const before = { markState: staged.markState, numericMark: staged.numericMark?.toString() ?? null };
      await tx.stagedResult.update({ where: { id: staged.id }, data: { markState: parsed.markState, numericMark: parsed.numericMark } });
      const ref = rowReference(staged.candidate.row.sheet.sheetIndex, staged.candidate.row.rowNumber);
      const requiredIssueCode = "REQUIRED_MARK_MISSING_" + staged.assessmentLearningAreaId;
      if (parsed.markState === "MISSING" && staged.learningArea.required) {
        const existingIssue = await tx.validationIssue.findFirst({ where: { importBatchId: batchId, importRowReference: ref, code: requiredIssueCode } });
        if (existingIssue) {
          await tx.validationIssue.update({ where: { id: existingIssue.id }, data: { status: "OPEN", resolution: null, resolvedBy: null, resolvedAt: null } });
        } else {
          await tx.validationIssue.create({ data: { importBatchId: batchId, importRowReference: ref, code: requiredIssueCode, severity: "ERROR", message: "A valid result is required for this learning area." } });
        }
      } else {
        await tx.validationIssue.updateMany({
          where: { importBatchId: batchId, importRowReference: ref, code: requiredIssueCode, status: "OPEN" },
          data: { status: "RESOLVED", resolution: "Staged result corrected by school administrator.", resolvedBy: access.actorId, resolvedAt: new Date() }
        });
      }
      await tx.validationIssue.updateMany({
        where: { importBatchId: batchId, importRowReference: ref, code: "INVALID_MARK_" + staged.assessmentLearningAreaId, status: "OPEN" },
        data: { status: "RESOLVED", resolution: "Staged mark corrected by school administrator.", resolvedBy: access.actorId, resolvedAt: new Date() }
      });
      const requiredRows = await tx.stagedResult.findMany({
        where: { stagedCandidateId: staged.stagedCandidateId, learningArea: { required: true, status: "ACTIVE" } },
        select: { markState: true }
      });
      if (!requiredRows.length || requiredRows.every((row) => ["RECORDED", "EXEMPT", "NOT_ASSESSED"].includes(row.markState))) {
        await tx.validationIssue.updateMany({
          where: { importBatchId: batchId, importRowReference: ref, code: "CANDIDATE_NOT_IN_WORKBOOK", status: "OPEN" },
          data: { status: "RESOLVED", resolution: "All required results were entered for this missing workbook candidate.", resolvedBy: access.actorId, resolvedAt: new Date() }
        });
      }
      const issueCount = await tx.validationIssue.count({ where: { importBatchId: batchId, status: "OPEN", severity: "ERROR" } });
      await tx.importBatch.update({ where: { id: batchId }, data: { status: issueCount ? "NEEDS_REVIEW" : "READY_TO_COMMIT" } });
      await tx.auditEvent.create({
        data: { actorUserId: access.actorId, scopeType: "SCHOOL", scopeId: schoolId, action: "ASSESSMENT_IMPORT_RESULT_CORRECTED",
          resourceType: "STAGED_RESULT", resourceId: staged.id, reason: "An authorized school user corrected a staged result before importing it into the draft revision.",
          beforeRef: before, afterRef: { markState: parsed.markState, numericMark: parsed.numericMark, sourceCellValueId: staged.sourceCellValueId } }
      });
      return "success";
    }, { isolationLevel: "Serializable" });
    revalidatePath("/workspace/schools/" + schoolId + "/assessments/" + assessmentId + "/imports/" + batchId);
    redirect("/workspace/schools/" + schoolId + "/assessments/" + assessmentId + "/imports/" + batchId + (outcome === "success" ? "" : "?error=" + outcome));
  } catch (error) {
    if (error && typeof error === "object" && "digest" in error) throw error;
    redirect("/workspace/schools/" + schoolId + "/assessments/" + assessmentId + "/imports/" + batchId + "?error=correction_failed");
  } finally { await prisma.$disconnect().catch(() => undefined); }
}

export async function commitSchoolWorkbookImport(formData: FormData): Promise<void> {
  const schoolId = String(formData.get("schoolId") ?? ""), assessmentId = String(formData.get("assessmentId") ?? "");
  const batchId = String(formData.get("batchId") ?? "");
  const authUserId = await authenticatedUserId();
  if (!authUserId) redirect("/login");
  const prisma = createApplicationPrisma();
  try {
    const outcome = await prisma.$transaction(async (tx) => {
      const access = await getImportAccess(tx, authUserId, schoolId, assessmentId);
      if (!access) return "forbidden";
      const batch = await tx.importBatch.findFirst({
        where: { id: batchId, assessmentId, assessmentSchoolId: access.participationId, status: "READY_TO_COMMIT", ...(access.isSchoolAdmin ? {} : { sourceFile: { uploadedBy: access.actorId } }) },
        include: { commit: true, stagedCandidates: { where: { identityStatus: "MATCHED" }, include: { row: true, results: { include: { learningArea: { select: { required: true, status: true, maxMark: true } } } } } } }
      });
      if (!batch || batch.commit) return "batch_not_ready";
      const openIssues = await tx.validationIssue.count({ where: { importBatchId: batchId, status: "OPEN", severity: "ERROR" } });
      if (openIssues) return "validation_issues";
      const allSelected = await tx.assessmentCandidate.findMany({
        where: { assessmentSchoolId: access.participationId },
        include: { grade: { select: { gradeCode: true, areas: { where: { status: "ACTIVE" }, select: { id: true, required: true } } } } }
      });
      const selected = allSelected.filter((candidate) =>
        access.isSchoolAdmin || candidate.grade.areas.some((area) => isAssignedArea(access, area.id, candidate.assessmentGradeId, candidate.schoolStreamId))
      );
      if (!selected.length) return "no_candidates";
      const stagedByKey = new Map<string, typeof batch.stagedCandidates[number]>();
      for (const staged of batch.stagedCandidates) {
        const context = staged.row.parsedContext as { gradeId?: string } | null;
        if (!context?.gradeId || !staged.matchedLearnerId) continue;
        const key = staged.matchedLearnerId + ":" + context.gradeId;
        if (stagedByKey.has(key)) return "duplicate_candidate";
        stagedByKey.set(key, staged);
      }
      if (stagedByKey.size !== selected.length) return "candidate_coverage";
      const submission = await tx.assessmentSubmission.findUnique({
        where: { assessmentSchoolId: access.participationId },
        include: { currentRevision: { select: { id: true, status: true, _count: { select: { candidateResults: true } } } } }
      });
      if (submission && (submission.status !== "DRAFT" || submission.currentRevision?.status !== "DRAFT" ||
          (access.isSchoolAdmin && (submission.currentRevision?._count.candidateResults ?? 0) > 0))) return "submission_locked";
      const existingRevisionId = submission?.currentRevision?.id;
      if (submission && !existingRevisionId) return "submission_unavailable";
      const existingRows = existingRevisionId ? await tx.candidateResult.findMany({
        where: { submissionRevisionId: existingRevisionId, assessmentCandidateId: { in: selected.map((candidate) => candidate.id) } },
        include: { learningAreaResults: true }
      }) : [];
      const existingByCandidate = new Map(existingRows.map((row) => [row.assessmentCandidateId, row]));
      for (const candidate of selected) {
        const staged = stagedByKey.get(candidate.learnerId + ":" + candidate.assessmentGradeId);
        if (!staged) return "candidate_coverage";
        const scopedResults = staged.results.filter((item) =>
          isAssignedArea(access, item.assessmentLearningAreaId, candidate.assessmentGradeId, candidate.schoolStreamId)
        );
        const stagedByArea = new Map(scopedResults.map((item) => [item.assessmentLearningAreaId, item]));
        const currentByArea = new Map((existingByCandidate.get(candidate.id)?.learningAreaResults ?? [])
          .map((item) => [item.assessmentLearningAreaId, item]));
        const requiredAreas = candidate.grade.areas.filter((area) =>
          area.required && isAssignedArea(access, area.id, candidate.assessmentGradeId, candidate.schoolStreamId)
        );
        for (const area of requiredAreas) {
          const stagedResult = stagedByArea.get(area.id);
          const currentResult = currentByArea.get(area.id);
          const effectiveState = stagedResult && stagedResult.markState !== "MISSING"
            ? stagedResult.markState
            : currentResult?.markState ?? stagedResult?.markState ?? "MISSING";
          if (!["RECORDED", "EXEMPT", "NOT_ASSESSED"].includes(effectiveState)) return "required_results_incomplete";
        }
      }
      let submissionId = submission?.id;
      let revisionId = existingRevisionId;
      if (!submission) {
        const createdSubmission = await tx.assessmentSubmission.create({ data: { assessmentSchoolId: access.participationId, status: "DRAFT" }, select: { id: true } });
        const revision = await tx.submissionRevision.create({ data: { assessmentSubmissionId: createdSubmission.id, revisionNumber: 1, status: "DRAFT", createdBy: access.actorId }, select: { id: true } });
        await tx.assessmentSubmission.update({ where: { id: createdSubmission.id }, data: { currentRevisionId: revision.id } });
        submissionId = createdSubmission.id;
        revisionId = revision.id;
      }
      if (!submissionId || !revisionId) return "submission_unavailable";
      // Refuse to replace a result that has already been entered. Other subjects and streams
      // are never touched by a teacher's partial workbook.
      if (!access.isSchoolAdmin) {
        for (const candidate of selected) {
          const staged = stagedByKey.get(candidate.learnerId + ":" + candidate.assessmentGradeId)!;
          const existing = existingByCandidate.get(candidate.id);
          if (!existing) continue;
          const currentByArea = new Map(existing.learningAreaResults.map((item) => [item.assessmentLearningAreaId, item]));
          for (const item of staged.results.filter((result) =>
            isAssignedArea(access, result.assessmentLearningAreaId, candidate.assessmentGradeId, candidate.schoolStreamId)
          )) {
            const current = currentByArea.get(item.assessmentLearningAreaId);
            if (item.markState !== "MISSING" && current && current.markState !== "MISSING") return "existing_result_conflict";
          }
        }
      }
      for (const candidate of selected) {
        const staged = stagedByKey.get(candidate.learnerId + ":" + candidate.assessmentGradeId)!;
        let candidateResult = existingByCandidate.get(candidate.id);
        if (!candidateResult) {
          candidateResult = await tx.candidateResult.create({
            data: {
              revision: { connect: { id: revisionId } },
              candidate: { connect: { id_assessmentGradeId: { id: candidate.id, assessmentGradeId: candidate.assessmentGradeId } } },
              completenessState: "NOT_STARTED",
              learningAreaResults: { create: candidate.grade.areas.map((area) => ({
                learningArea: { connect: { id_assessmentGradeId: { id: area.id, assessmentGradeId: candidate.assessmentGradeId } } },
                markState: "MISSING"
              })) }
            },
            include: { learningAreaResults: true }
          });
        }
        for (const item of staged.results.filter((result) =>
          isAssignedArea(access, result.assessmentLearningAreaId, candidate.assessmentGradeId, candidate.schoolStreamId)
        )) {
          if (item.markState === "MISSING") continue;
          const existing = await tx.learningAreaResult.findUnique({
            where: { candidateResultId_assessmentLearningAreaId: {
              candidateResultId: candidateResult.id, assessmentLearningAreaId: item.assessmentLearningAreaId
            } },
            select: { id: true, markState: true }
          });
          if (existing) {
            await tx.learningAreaResult.update({
              where: { id: existing.id },
              data: { markState: item.markState, numericMark: item.numericMark, sourceCellValueId: item.sourceCellValueId }
            });
          } else {
            await tx.learningAreaResult.create({
              data: {
                candidateResultId: candidateResult.id, assessmentGradeId: candidate.assessmentGradeId,
                assessmentLearningAreaId: item.assessmentLearningAreaId, markState: item.markState,
                numericMark: item.numericMark, sourceCellValueId: item.sourceCellValueId
              }
            });
          }
        }
        const requiredRows = await tx.learningAreaResult.findMany({
          where: { candidateResultId: candidateResult.id, learningArea: { required: true, status: "ACTIVE" } },
          select: { markState: true }
        });
        const completenessState = getCandidateCompleteness(requiredRows.map((item) => item.markState as "RECORDED" | "MISSING" | "EXEMPT" | "NOT_ASSESSED" | "INVALID"));
        await tx.candidateResult.update({ where: { id: candidateResult.id }, data: { completenessState } });
      }
      const commit = await tx.importCommit.create({ data: { importBatchId: batchId, submissionRevisionId: revisionId, committedBy: access.actorId }, select: { id: true } });
      await tx.importBatch.update({ where: { id: batchId }, data: { status: "COMMITTED", completedAt: new Date() } });
      await tx.auditEvent.create({
        data: {
          actorUserId: access.actorId, scopeType: "SCHOOL", scopeId: schoolId, action: "ASSESSMENT_WORKBOOK_IMPORTED",
          resourceType: "IMPORT_COMMIT", resourceId: commit.id,
          reason: "Validated workbook results were committed atomically to the school's current draft submission revision.",
          afterRef: { assessmentId, batchId, submissionId, revisionId, candidateCount: selected.length }
        }
      });
      return "success";
    }, { isolationLevel: "Serializable", timeout: 25_000 });
    revalidatePath("/workspace/schools/" + schoolId + "/assessments/" + assessmentId);
    revalidatePath("/workspace/schools/" + schoolId + "/assessments/" + assessmentId + "/imports/" + batchId);
    redirect("/workspace/schools/" + schoolId + "/assessments/" + assessmentId + "/imports/" + batchId + (outcome === "success" ? "?committed=1" : "?error=" + outcome));
  } catch (error) {
    if (error && typeof error === "object" && "digest" in error) throw error;
    console.error("Workbook commit failed", { code: error && typeof error === "object" ? (error as { code?: string }).code : "UNKNOWN" });
    redirect("/workspace/schools/" + schoolId + "/assessments/" + assessmentId + "/imports/" + batchId + "?error=commit_failed");
  } finally { await prisma.$disconnect().catch(() => undefined); }
}
