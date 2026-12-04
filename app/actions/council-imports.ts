"use server";

import { revalidatePath } from "next/cache";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { createApplicationPrisma } from "@/lib/db/prisma";
import { hasPermission, resolveAccessContext } from "@/lib/authz/access";
import { findAccessProfile, toAccessUser } from "@/lib/authz/repository";
import { parseXlsxWorkbook, XLSX_LIMITS } from "@/lib/imports/xlsx";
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
  if (!originalName.toLowerCase().endsWith(".xlsx") || byteSize < 22 || byteSize > XLSX_LIMITS.compressedBytes ||
      (mimeType && mimeType !== MIME && mimeType !== "application/octet-stream")) return { ok: false, error: "invalid_file" };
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

export async function completeCouncilWorkbookUpload(input: {
  councilId: string; assessmentId: string; storageKey: string; originalName: string; byteSize: number;
}): Promise<{ ok: true; batchId: string; sheetCount: number } | { ok: false; error: string }> {
  const { councilId, assessmentId, storageKey, originalName, byteSize } = input;
  const authUserId = await authenticatedUserId();
  if (!authUserId) return { ok: false, error: "unauthenticated" };
  if (!UUID.test(councilId) || !UUID.test(assessmentId) ||
      !councilPathIsOwned(storageKey, authUserId, councilId, assessmentId)) return { ok: false, error: "invalid_upload" };
  if (!originalName.toLowerCase().endsWith(".xlsx") || byteSize < 22 || byteSize > XLSX_LIMITS.compressedBytes) {
    return { ok: false, error: "invalid_file" };
  }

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
        where: { assessmentId, batchKind: "COUNCIL_WORKBOOK", sourceFile: { storageKey } },
        select: { id: true }
      });
      if (existing) return { id: existing.id, removeStorage: false, sheetCount: workbook.sheets.length };

      const access = await getCouncilImportAccess(tx as never, authUserId, councilId, assessmentId);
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
      if (created?.removeStorage) await supabase.storage.from(BUCKET).remove([storageKey]);
      return { ok: false, error: "forbidden_or_locked" };
    }
    revalidatePath("/workspace/councils/" + councilId + "/assessments/" + assessmentId);
    return { ok: true, batchId: created.id, sheetCount: created.sheetCount };
  } catch (error) {
    console.error("Council workbook upload finalization failed", {
      code: error && typeof error === "object" ? (error as { code?: string }).code : "UNKNOWN"
    });
    return { ok: false, error: "upload_finalize_failed" };
  } finally {
    await prisma.$disconnect().catch(() => undefined);
  }
}
