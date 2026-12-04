import { createSupabaseServerClient } from "@/lib/supabase/server";
import { createApplicationPrisma } from "@/lib/db/prisma";
import { hasPermission, resolveAccessContext } from "@/lib/authz/access";
import { findAccessProfile, toAccessUser } from "@/lib/authz/repository";
import { parseXlsxWorkbook } from "@/lib/imports/xlsx";

const BUCKET = "school-assessment-imports";

export type CouncilWorkbookMappingWorkspace =
  | { kind: "unauthenticated" | "profile_missing" | "forbidden" | "not_found" | "unavailable" }
  | {
      kind: "ready";
      batch: { id: string; status: string; originalName: string; byteSize: string; createdAt: Date };
      assessment: { id: string; title: string; periodLabel: string };
      sheets: Array<{ index: number; name: string; hidden: boolean; rows: Array<{ rowNumber: number; cells: Array<{ reference: string; value: string; type: string }> }> }>;
      schools: Array<{ participationId: string; schoolId: string; name: string; officialCode: string | null; grades: Array<{ id: string; code: string; label: string; areas: Array<{ id: string; code: string; name: string; maxMark: string; required: boolean }> }> }>;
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
      include: { sourceFile: true, sheets: { orderBy: { sheetIndex: "asc" } }, assessment: { select: { id: true, title: true, periodLabel: true } } }
    });
    if (!batch) return { kind: "not_found" };

    let sheets: CouncilWorkbookMappingWorkspace extends { kind: "ready"; sheets: infer T } ? T : never = batch.sheets.map((sheet) => {
      const meta = sheet.dimensions && typeof sheet.dimensions === "object" && !Array.isArray(sheet.dimensions)
        ? sheet.dimensions as { hidden?: boolean } : {};
      return { index: sheet.sheetIndex, name: sheet.sheetName, hidden: Boolean(meta.hidden), rows: [] };
    }) as never;

    if (batch.status === "RECEIVED") {
      const supabase = await createSupabaseServerClient();
      const download = await supabase.storage.from(BUCKET).download(batch.sourceFile.storageKey);
      if (download.error || !download.data) return { kind: "unavailable" };
      const bytes = new Uint8Array(await download.data.arrayBuffer());
      if (bytes.byteLength !== Number(batch.sourceFile.byteSize)) return { kind: "unavailable" };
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
      })) as never;
    }

    const participations = await prisma.assessmentSchool.findMany({
      where: {
        assessmentId, councilId, status: { in: ["ACCEPTED", "ACTIVE"] },
        councilSchool: { status: "ACTIVE", school: { status: "ACTIVE" } }
      },
      orderBy: { councilSchool: { school: { name: "asc" } } },
      select: {
        id: true, councilSchool: { select: { schoolId: true, school: { select: { name: true, officialCode: true } } } },
        grades: { where: { grade: { status: "ACTIVE" } }, select: { grade: { select: {
          id: true, gradeCode: true, gradeLabel: true,
          areas: { where: { status: "ACTIVE" }, orderBy: { displayOrder: "asc" }, select: { id: true, code: true, name: true, maxMark: true, required: true } }
        } } } }
      }
    });

    return {
      kind: "ready",
      batch: { id: batch.id, status: batch.status, originalName: batch.sourceFile.originalName, byteSize: batch.sourceFile.byteSize.toString(), createdAt: batch.createdAt },
      assessment: batch.assessment,
      sheets,
      schools: participations.map((item) => ({
        participationId: item.id, schoolId: item.councilSchool.schoolId,
        name: item.councilSchool.school.name, officialCode: item.councilSchool.school.officialCode,
        grades: item.grades.map(({ grade }) => ({
          id: grade.id, code: grade.gradeCode, label: grade.gradeLabel,
          areas: grade.areas.map((area) => ({ ...area, maxMark: area.maxMark.toString() }))
        }))
      }))
    };
  } catch (error) {
    console.error("Council workbook mapping workspace failed", { name: error instanceof Error ? error.name : "UnknownError" });
    return { kind: "unavailable" };
  } finally { await prisma.$disconnect().catch(() => undefined); }
}
