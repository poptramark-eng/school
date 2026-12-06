import { createSupabaseServerClient } from "@/lib/supabase/server";
import { createApplicationPrisma } from "@/lib/db/prisma";
import { hasPermission, resolveAccessContext } from "@/lib/authz/access";
import { findAccessProfile, toAccessUser } from "@/lib/authz/repository";
import { parseXlsxWorkbook, type WorkbookSheet } from "@/lib/imports/xlsx";

const BUCKET = "school-assessment-imports";

export type ImportWorkspace =
  | { kind: "unauthenticated" }
  | { kind: "profile_missing" }
  | { kind: "forbidden" }
  | { kind: "not_found" }
  | { kind: "unavailable" }
  | {
      kind: "ready";
      school: { id: string; name: string };
      assessment: { id: string; title: string; periodLabel: string; status: string; closesAt: Date | null };
      batch: { id: string; status: string; createdAt: Date; originalName: string; byteSize: string; sheetCount: number };
      grades: Array<{ id: string; code: string; label: string; areas: Array<{ id: string; code: string; name: string; maxMark: string; required: boolean }> }>;
      sheets: Array<{ index: number; name: string; hidden: boolean; rows: Array<{ rowNumber: number; cells: Array<{ reference: string; value: string; type: string }> }> }>;
      candidates: Array<{ id: string; learnerId: string; learnerIdentifier: string; displayName: string; genderCode: string | null; gradeId: string; gradeCode: string; gradeLabel: string }>;
      stagedCandidates: Array<{ id: string; identityStatus: string; learnerIdentifier: string; learnerName: string; genderCode: string; matchMethod: string | null; gradeCode: string; rowReference: string; results: Array<{ id: string; areaId: string; areaName: string; maxMark: string; required: boolean; markState: string; numericMark: string | null }> }>;
      issues: Array<{ id: string; code: string; severity: string; message: string; rowReference: string | null; status: string }>;
      canCommit: boolean;
    };

function getCellValue(cell: { type: string; rawText: string | null; cachedValueText: string | null } | undefined): string {
  if (!cell) return "";
  if (cell.type === "formula") return cell.cachedValueText ?? "";
  return cell.rawText ?? "";
}

function toPreview(sheets: WorkbookSheet[]) {
  return sheets.map((sheet) => ({
    index: sheet.index, name: sheet.name, hidden: sheet.hidden,
    rows: (() => {
      const populatedRows = sheet.rows.filter((row) => row.cells.some((cell) => getCellValue(cell).trim().length > 0));
      return [...populatedRows.slice(0, 38), ...populatedRows.slice(-12)]
        .filter((row, index, rows) => rows.findIndex((item) => item.rowNumber === row.rowNumber) === index);
    })().map((row) => ({
      rowNumber: row.rowNumber,
      cells: row.cells.slice(0, 200).map((cell) => ({
        reference: cell.reference.replace(/[0-9]/g, ""),
        value: getCellValue(cell).slice(0, 120),
        type: cell.type
      }))
    }))
  }));
}

export async function getSchoolImportWorkspace(schoolId: string, assessmentId: string, batchId: string): Promise<ImportWorkspace> {
  let authUserId: string;
  try {
    const supabase = await createSupabaseServerClient();
    const identity = await supabase.auth.getUser();
    if (identity.error || !identity.data.user) return { kind: "unauthenticated" };
    authUserId = identity.data.user.id;
  } catch { return { kind: "unavailable" }; }

  const prisma = createApplicationPrisma();
  try {
    const profile = await findAccessProfile(prisma, authUserId);
    if (!profile) return { kind: "profile_missing" };
    const context = resolveAccessContext(toAccessUser(profile), { type: "SCHOOL", schoolId });
    if (!context) return { kind: "forbidden" };
    const isSchoolAdmin = hasPermission(context, "school.staff.manage");
    if (!isSchoolAdmin && !hasPermission(context, "school.assessments.results.enter")) return { kind: "forbidden" };
    const teacherAssignments = isSchoolAdmin ? [] : await prisma.teacherAssignment.findMany({
      where: { membershipId: context.membership.id, status: "ACTIVE", learningArea: { is: { grade: { is: { assessmentId } } } } },
      select: { assessmentLearningAreaId: true, schoolStreamId: true, learningArea: { select: { assessmentGradeId: true } } }
    });
    if (!isSchoolAdmin && teacherAssignments.length === 0) return { kind: "forbidden" };
    const now = new Date();
    const [school, participation] = await Promise.all([
      prisma.school.findFirst({ where: { id: schoolId, status: "ACTIVE" }, select: { id: true, name: true } }),
      prisma.assessmentSchool.findFirst({
        where: {
          assessmentId, status: { in: ["ACCEPTED", "ACTIVE"] },
          councilSchool: { schoolId, status: "ACTIVE", school: { status: "ACTIVE" },
            AND: [{ OR: [{ startsAt: null }, { startsAt: { lte: now } }] }, { OR: [{ endsAt: null }, { endsAt: { gt: now } }] }] },
          assessment: { council: { status: "ACTIVE" } }
        },
        select: { id: true, assessment: { select: { id: true, title: true, periodLabel: true, status: true, closesAt: true } },
          grades: { where: { grade: { status: "ACTIVE" } }, select: { grade: { select: {
            id: true, gradeCode: true, gradeLabel: true, areas: { where: { status: "ACTIVE" }, orderBy: { displayOrder: "asc" },
              select: { id: true, code: true, name: true, maxMark: true, required: true } }
          } } } } }
      })
    ]);
    if (!school || !participation) return { kind: "not_found" };
    const batch = await prisma.importBatch.findFirst({
      where: { id: batchId, assessmentId, assessmentSchoolId: participation.id },
      include: {
        sourceFile: true, sheets: true, commit: true,
        issues: { orderBy: [{ severity: "desc" }], select: { id: true, code: true, severity: true, message: true, importRowReference: true, status: true } },
        stagedCandidates: {
          orderBy: [{ gradeCode: "asc" }, { row: { rowNumber: "asc" } }],
          include: {
            row: { include: { sheet: true, cells: true } },
            results: { include: { learningArea: { select: { id: true, code: true, name: true, maxMark: true, required: true } } } }
          }
        }
      }
    });
    if (!batch || (!isSchoolAdmin && batch.sourceFile.uploadedBy !== profile.id)) return { kind: "not_found" };
    let sheets: Array<{ index: number; name: string; hidden: boolean; rows: Array<{ rowNumber: number; cells: Array<{ reference: string; value: string; type: string }> }> }> = [];
    if (batch.status === "RECEIVED") {
      const supabase = await createSupabaseServerClient();
      const download = await supabase.storage.from(BUCKET).download(batch.sourceFile.storageKey);
      if (download.error || !download.data) return { kind: "unavailable" };
      const bytes = new Uint8Array(await download.data.arrayBuffer());
      const workbook = parseXlsxWorkbook(bytes);
      sheets = toPreview(workbook.sheets) as typeof sheets;
    } else {
      sheets = batch.sheets.map((sheet) => ({
        index: sheet.sheetIndex, name: sheet.sheetName, hidden: Boolean((sheet.dimensions as { hidden?: boolean } | null)?.hidden), rows: []
      })) as typeof sheets;
    }
    const candidateRows = await prisma.assessmentCandidate.findMany({
      where: { assessmentSchoolId: participation.id },
      orderBy: [{ grade: { gradeCode: "asc" } }, { learnerNameSnapshot: "asc" }],
      select: { id: true, learnerId: true, learnerNameSnapshot: true, schoolStreamId: true, grade: { select: { id: true, gradeCode: true, gradeLabel: true } },
        learner: { select: { learnerIdentifier: true, genderCode: true } } }
    });
    const candidatesInScope = candidateRows.filter((candidate) =>
      isSchoolAdmin || teacherAssignments.some((assignment) =>
        assignment.learningArea.assessmentGradeId === candidate.grade.id &&
        (assignment.schoolStreamId === null || assignment.schoolStreamId === candidate.schoolStreamId)
      )
    );
    const candidatesByLearner = new Map(candidatesInScope.map((candidate) => [candidate.learnerId, candidate]));
    const stagedCandidates = batch.stagedCandidates.map((staged) => {
      const identity = staged.row.identityFields as { learnerIdentifier?: string; learnerName?: string; genderCode?: string } | null;
      const parsedContext = staged.row.parsedContext as { matchMethod?: string | null } | null;
      const ref = staged.row.sheet.sheetIndex + ":" + staged.row.rowNumber;
      const matched = staged.matchedLearnerId ? candidatesByLearner.get(staged.matchedLearnerId) : undefined;
      return {
        id: staged.id, identityStatus: staged.identityStatus,
        learnerIdentifier: identity?.learnerIdentifier ?? "", learnerName: identity?.learnerName ?? "",
        genderCode: identity?.genderCode ?? "", matchMethod: parsedContext?.matchMethod ?? null,
        gradeCode: staged.gradeCode, rowReference: ref,
        results: staged.results.filter((result) => isSchoolAdmin || !!matched && teacherAssignments.some((assignment) =>
          assignment.assessmentLearningAreaId === result.learningArea.id &&
          assignment.learningArea.assessmentGradeId === matched.grade.id &&
          (assignment.schoolStreamId === null || assignment.schoolStreamId === matched.schoolStreamId)
        )).map((result) => ({
          id: result.id, areaId: result.learningArea.id, areaName: result.learningArea.name,
          maxMark: result.learningArea.maxMark.toString(), required: result.learningArea.required,
          markState: result.markState, numericMark: result.numericMark?.toString() ?? null
        }))
      };
    });
    const openErrors = batch.issues.filter((issue) => issue.status === "OPEN" && issue.severity === "ERROR").length;
    const canCommit = batch.status === "READY_TO_COMMIT" && openErrors === 0 && !batch.commit;
    return {
      kind: "ready", school, assessment: participation.assessment,
      batch: { id: batch.id, status: batch.status, createdAt: batch.createdAt, originalName: batch.sourceFile.originalName,
        byteSize: batch.sourceFile.byteSize.toString(), sheetCount: batch.sheets.length },
      grades: participation.grades.map(({ grade }) => ({
        id: grade.id, code: grade.gradeCode, label: grade.gradeLabel,
        areas: grade.areas.filter((area) => isSchoolAdmin || teacherAssignments.some((assignment) =>
          assignment.assessmentLearningAreaId === area.id && assignment.learningArea.assessmentGradeId === grade.id
        )).map((area) => ({ ...area, maxMark: area.maxMark.toString() }))
      })).filter((grade) => grade.areas.length > 0),
      sheets,
      candidates: candidatesInScope.map((candidate) => ({
        id: candidate.id, learnerId: candidate.learnerId, learnerIdentifier: candidate.learner.learnerIdentifier,
        displayName: candidate.learnerNameSnapshot, genderCode: candidate.learner.genderCode,
        gradeId: candidate.grade.id, gradeCode: candidate.grade.gradeCode, gradeLabel: candidate.grade.gradeLabel
      })),
      stagedCandidates, issues: batch.issues.map((issue) => ({
        id: issue.id, code: issue.code, severity: issue.severity, message: issue.message,
        rowReference: issue.importRowReference, status: issue.status
      })),
      canCommit
    };
  } catch (error) {
    console.error("School import workspace query failed", { name: error instanceof Error ? error.name : "UnknownError" });
    return { kind: "unavailable" };
  } finally { await prisma.$disconnect().catch(() => undefined); }
}
