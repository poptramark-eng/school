import { createSupabaseServerClient } from "@/lib/supabase/server";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { createApplicationPrisma } from "@/lib/db/prisma";
import { hasPermission, resolveAccessContext } from "@/lib/authz/access";
import { findAccessProfile, toAccessUser } from "@/lib/authz/repository";
import { parseXlsxWorkbook, WorkbookParseError } from "@/lib/modules/intake-imports";

const BUCKET = "school-assessment-imports";

type PreviewSheet = { index: number; name: string; hidden: boolean; rows: Array<{ rowNumber: number; cells: Array<{ reference: string; value: string; type: string }> }> };

export type CouncilWorkbookMappingWorkspace =
  | { kind: "unauthenticated" }
  | { kind: "profile_missing" }
  | { kind: "forbidden" }
  | { kind: "not_found" }
  | { kind: "unavailable" }
  | {
      kind: "ready";
      batch: { id: string; status: string; originalName: string; byteSize: string; createdAt: Date; children: Array<{ id: string; status: string; schoolName: string; participationId: string; stagedCount: number; issues: Array<{ id: string; code: string; severity: string; message: string; rowReference: string | null; status: string }>; stagedCandidates: Array<{ id: string; identityStatus: string; gradeCode: string; learnerIdentifier: string; learnerName: string; rowReference: string }> }> };
      assessment: { id: string; title: string; periodLabel: string };
      sheets: PreviewSheet[];
      schools: Array<{ participationId: string; schoolId: string; name: string; officialCode: string | null; candidates: Array<{ id: string; gradeCode: string; learnerIdentifier: string; displayName: string }>; grades: Array<{ id: string; code: string; label: string; areas: Array<{ id: string; code: string; name: string; maxMark: string; required: boolean }> }> }>;
    };

export async function getCouncilWorkbookMappingWorkspace(
  councilId: string, assessmentId: string, batchId: string
): Promise<CouncilWorkbookMappingWorkspace> {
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
    const context = resolveAccessContext(toAccessUser(profile), { type: "COUNCIL", councilId });
    if (!context || !hasPermission(context, "council.assessments.workbooks.import")) return { kind: "forbidden" };

    const batch = await prisma.importBatch.findFirst({
      where: { id: batchId, assessmentId, batchKind: "COUNCIL_WORKBOOK", assessment: { councilId } },
      include: { sourceFile: true, sheets: { orderBy: { sheetIndex: "asc" } }, assessment: { select: { id: true, title: true, periodLabel: true } }, childBatches: { include: { participation: { select: { councilSchool: { select: { school: { select: { name: true } } } } } }, issues: { orderBy: [{ severity: "desc" }], select: { id: true, code: true, severity: true, message: true, importRowReference: true, status: true } }, stagedCandidates: { orderBy: [{ gradeCode: "asc" }, { row: { rowNumber: "asc" } }], include: { row: { include: { sheet: true } } } }, _count: { select: { stagedCandidates: true } } } } }
    });
    if (!batch) return { kind: "not_found" };

    let sheets: PreviewSheet[] = batch.sheets.map((sheet) => {
      const meta = sheet.dimensions && typeof sheet.dimensions === "object" && !Array.isArray(sheet.dimensions)
        ? sheet.dimensions as { hidden?: boolean } : {};
      return { index: sheet.sheetIndex, name: sheet.sheetName, hidden: Boolean(meta.hidden), rows: [] };
    });

    if (batch.status === "RECEIVED") {
      // Aiven authorization above grants this council member access to the batch.
      // Use the server-only Supabase secret so a different authorized council admin can review an uploader-owned object.
      const supabase = createSupabaseAdminClient();
      const download = await supabase.storage.from(BUCKET).download(batch.sourceFile.storageKey);
      if (download.error || !download.data) {
        console.error("Council workbook source download unavailable", {
          code: download.error?.name ?? "NO_DATA",
          ...(process.env.NODE_ENV === "production" || !download.error ? {} : { diagnostic: download.error.message.slice(0, 200) })
        });
        return { kind: "unavailable" };
      }
      const bytes = new Uint8Array(await download.data.arrayBuffer());
      if (bytes.byteLength !== Number(batch.sourceFile.byteSize)) {
        console.error("Council workbook source size mismatch", { expectedBytes: Number(batch.sourceFile.byteSize), actualBytes: bytes.byteLength });
        return { kind: "unavailable" };
      }
      const workbook = parseXlsxWorkbook(bytes);
      sheets = workbook.sheets.map((sheet) => ({
        index: sheet.index, name: sheet.name, hidden: sheet.hidden,
        rows: sheet.rows.slice(0, 40).map((row) => ({
          rowNumber: row.rowNumber,
          cells: row.cells.slice(0, 100).map((cell) => ({
            reference: cell.reference.replace(/[0-9]/g, ""),
            value: (cell.type === "formula" ? cell.cachedValueText : cell.rawText) ?? "",
            type: cell.type
          }))
        }))
      }));
    }

    const participations = await prisma.assessmentSchool.findMany({
      where: {
        assessmentId, councilId, status: { in: ["ACCEPTED", "ACTIVE"] },
        councilSchool: { status: "ACTIVE", school: { status: "ACTIVE" } }
      },
      orderBy: { councilSchool: { school: { name: "asc" } } },
      select: {
        id: true, councilSchool: { select: { schoolId: true, school: { select: { name: true, officialCode: true } } } },
        candidates: { select: { id: true, learner: { select: { learnerIdentifier: true, displayName: true } }, grade: { select: { gradeCode: true } } } },
        grades: { where: { grade: { status: "ACTIVE" } }, select: { grade: { select: {
          id: true, gradeCode: true, gradeLabel: true,
          areas: { where: { status: "ACTIVE" }, orderBy: { displayOrder: "asc" }, select: { id: true, code: true, name: true, maxMark: true, required: true } }
        } } } }
      }
    });

    return {
      kind: "ready",
      batch: { id: batch.id, status: batch.status, originalName: batch.sourceFile.originalName, byteSize: batch.sourceFile.byteSize.toString(), createdAt: batch.createdAt, children: batch.childBatches.map((child) => ({ id: child.id, status: child.status, schoolName: child.participation?.councilSchool.school.name ?? "Unknown school", participationId: child.assessmentSchoolId ?? "", stagedCount: child._count.stagedCandidates, issues: child.issues.map((issue) => ({ id: issue.id, code: issue.code, severity: issue.severity, message: issue.message, rowReference: issue.importRowReference, status: issue.status })), stagedCandidates: child.stagedCandidates.map((staged) => { const identity = staged.row.identityFields as { learnerIdentifier?: string; learnerName?: string } | null; return { id: staged.id, identityStatus: staged.identityStatus, gradeCode: staged.gradeCode, learnerIdentifier: identity?.learnerIdentifier ?? "", learnerName: identity?.learnerName ?? "", rowReference: staged.row.sheet.sheetIndex + ":" + staged.row.rowNumber }; }) })) },
      assessment: batch.assessment,
      sheets,
      schools: participations.map((item) => ({
        participationId: item.id, schoolId: item.councilSchool.schoolId,
        name: item.councilSchool.school.name, officialCode: item.councilSchool.school.officialCode,
        candidates: item.candidates.map((candidate) => ({ id: candidate.id, gradeCode: candidate.grade.gradeCode, learnerIdentifier: candidate.learner.learnerIdentifier, displayName: candidate.learner.displayName })),
        grades: item.grades.map(({ grade }) => ({
          id: grade.id, code: grade.gradeCode, label: grade.gradeLabel,
          areas: grade.areas.map((area) => ({ ...area, maxMark: area.maxMark.toString() }))
        }))
      }))
    };
  } catch (error) {
    const value = error && typeof error === "object" ? error as { code?: unknown } : {};
    console.error("Council workbook mapping workspace failed", {
      name: error instanceof Error ? error.name : "UnknownError",
      code: error instanceof WorkbookParseError ? error.code : typeof value.code === "string" ? value.code : "UNKNOWN",
      ...(process.env.NODE_ENV === "production" || !(error instanceof Error) ? {} : { diagnostic: error.message.slice(0, 240) })
    });
    return { kind: "unavailable" };
  } finally { await prisma.$disconnect().catch(() => undefined); }
}
