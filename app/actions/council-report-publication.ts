"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { createApplicationPrisma } from "@/lib/db/prisma";
import { hasPermission, resolveAccessContext } from "@/lib/authz/access";
import { findAccessProfile, toAccessUser } from "@/lib/authz/repository";
import { calculateSnapshotHash, isSupportedSnapshotHashVersion } from "@/lib/modules/reporting-publication";
import type { Prisma } from "@/generated/prisma/client";

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const REPORT_TYPE = "COUNCIL_CONSOLIDATION";

type LifecycleResult = { ok: true; status: string } | { ok: false; error: string };

async function authenticatedUserId(): Promise<string | null> {
  try {
    const supabase = await createSupabaseServerClient();
    const result = await supabase.auth.getUser();
    return result.error || !result.data.user ? null : result.data.user.id;
  } catch {
    return null;
  }
}

async function verifySnapshotHash(tx: Prisma.TransactionClient, reportRunId: string) {
  const run = await tx.reportRun.findFirst({
    where: { id: reportRunId, definition: { is: { reportType: REPORT_TYPE } } },
    select: {
      id: true,
      assessmentId: true,
      requestedBy: true,
      status: true,
      sourceManifest: true,
      snapshot: {
        select: {
          id: true,
          snapshotHash: true,
          populationCount: true,
          candidateRows: {
            select: {
              assessmentCandidateId: true,
              totalSnapshot: true,
              completenessState: true,
              rankValues: true,
              resultSnapshot: true
            }
          },
          aggregates: {
            select: { groupingKey: true, measureCode: true, numerator: true, denominator: true, value: true }
          }
        }
      }
    }
  });
  if (!run?.snapshot) return { ok: false as const, error: "report_not_found" };
  const manifest = run.sourceManifest as Record<string, unknown>;
  if (!isSupportedSnapshotHashVersion(manifest.snapshotHashVersion)) return { ok: false as const, error: "regenerate_preview" };
  if (run.snapshot.populationCount !== run.snapshot.candidateRows.length) {
    return { ok: false as const, error: "snapshot_integrity_failed" };
  }

  const rows = run.snapshot.candidateRows.map((row) => ({
    candidateId: row.assessmentCandidateId,
    total: row.totalSnapshot?.toFixed(3) ?? null,
    completenessState: row.completenessState,
    rankValues: row.rankValues,
    resultSnapshot: row.resultSnapshot
  }));
  const aggregates = run.snapshot.aggregates.map((row) => ({
    groupingKey: row.groupingKey as Record<string, unknown>,
    measureCode: row.measureCode,
    numerator: row.numerator?.toFixed(3) ?? null,
    denominator: row.denominator,
    value: row.value?.toFixed(3) ?? null
  }));
  const calculated = await calculateSnapshotHash(manifest, rows, aggregates);
  if (calculated !== run.snapshot.snapshotHash) {
    return { ok: false as const, error: "snapshot_integrity_failed" };
  }
  return { ok: true as const, run, snapshotHash: calculated };
}

async function councilActor(
  tx: Prisma.TransactionClient,
  authUserId: string,
  councilId: string,
  permission: string
) {
  const actor = await findAccessProfile(tx, authUserId);
  if (!actor || actor.status !== "ACTIVE") return null;
  const context = resolveAccessContext(toAccessUser(actor), { type: "COUNCIL", councilId });
  if (!context || !hasPermission(context, permission)) return null;
  return actor;
}

function lifecycleUrl(councilId: string, assessmentId: string, reportRunId: string, status: string) {
  return `/workspace/councils/${councilId}/assessments/${assessmentId}/reports?run=${reportRunId}&${status.startsWith("error:") ? "error=" + status.slice(6) : "notice=" + status}`;
}

async function finish(
  prisma: ReturnType<typeof createApplicationPrisma>,
  councilId: string,
  assessmentId: string,
  reportRunId: string,
  result: LifecycleResult
): Promise<never> {
  await prisma.$disconnect().catch(() => undefined);
  revalidatePath(`/workspace/councils/${councilId}/assessments/${assessmentId}`);
  redirect(lifecycleUrl(councilId, assessmentId, reportRunId, result.ok ? result.status : "error:" + result.error));
}

export async function submitCouncilReportForReview(formData: FormData): Promise<void> {
  const councilId = String(formData.get("councilId") ?? "");
  const assessmentId = String(formData.get("assessmentId") ?? "");
  const reportRunId = String(formData.get("reportRunId") ?? "");
  if (![councilId, assessmentId, reportRunId].every((value) => UUID_PATTERN.test(value))) redirect("/workspace");
  const authUserId = await authenticatedUserId();
  if (!authUserId) redirect("/login");

  const prisma = createApplicationPrisma();
  let outcome: LifecycleResult = { ok: false, error: "review_submission_failed" };
  try {
    outcome = await prisma.$transaction(async (tx) => {
      const locked = await tx.$queryRaw<Array<{ id: string }>>`SELECT id FROM assessment WHERE id = ${assessmentId}::uuid AND council_id = ${councilId}::uuid FOR UPDATE`;
      if (!locked.length) return { ok: false, error: "assessment_not_found" };
      const actor = await councilActor(tx, authUserId, councilId, "council.reports.approve");
      if (!actor) return { ok: false, error: "forbidden" };
      const checked = await verifySnapshotHash(tx, reportRunId);
      if (!checked.ok || checked.run.assessmentId !== assessmentId) return { ok: false, error: checked.ok ? "report_not_found" : checked.error };
      if (checked.run.status !== "PREVIEW_COMPLETE") return { ok: false, error: "report_not_ready_for_review" };

      const changed = await tx.reportRun.updateMany({
        where: { id: reportRunId, assessmentId, status: "PREVIEW_COMPLETE" },
        data: { status: "SUBMITTED_FOR_REVIEW" }
      });
      if (changed.count !== 1) return { ok: false, error: "report_state_conflict" };
      await tx.auditEvent.create({
        data: {
          actorUserId: actor.id, scopeType: "COUNCIL", scopeId: councilId,
          action: "COUNCIL_REPORT_SUBMITTED_FOR_REVIEW", resourceType: "REPORT_RUN", resourceId: reportRunId,
          reason: "Submitted the complete, hash-verified consolidation snapshot for council review.",
          afterRef: { assessmentId, reportRunId, snapshotHash: checked.snapshotHash, status: "SUBMITTED_FOR_REVIEW" }
        }
      });
      return { ok: true, status: "submitted" };
    }, { isolationLevel: "Serializable", timeout: 20_000 });
  } catch (error) {
    console.error("Council report review submission failed", { name: error instanceof Error ? error.name : "UnknownError" });
  }
  await finish(prisma, councilId, assessmentId, reportRunId, outcome);
}

export async function decideCouncilReportReview(formData: FormData): Promise<void> {
  const councilId = String(formData.get("councilId") ?? "");
  const assessmentId = String(formData.get("assessmentId") ?? "");
  const reportRunId = String(formData.get("reportRunId") ?? "");
  const decision = String(formData.get("decision") ?? "");
  const reason = String(formData.get("reason") ?? "").trim();
  if (![councilId, assessmentId, reportRunId].every((value) => UUID_PATTERN.test(value))) redirect("/workspace");
  if (!["APPROVED", "RETURNED", "REJECTED"].includes(decision)) redirect(lifecycleUrl(councilId, assessmentId, reportRunId, "error:invalid_decision"));
  if (decision !== "APPROVED" && reason.length < 5) redirect(lifecycleUrl(councilId, assessmentId, reportRunId, "error:reason_required"));
  if (reason.length > 1000) redirect(lifecycleUrl(councilId, assessmentId, reportRunId, "error:reason_too_long"));
  const authUserId = await authenticatedUserId();
  if (!authUserId) redirect("/login");

  const prisma = createApplicationPrisma();
  let outcome: LifecycleResult = { ok: false, error: "review_decision_failed" };
  try {
    outcome = await prisma.$transaction(async (tx) => {
      const locked = await tx.$queryRaw<Array<{ id: string }>>`SELECT id FROM assessment WHERE id = ${assessmentId}::uuid AND council_id = ${councilId}::uuid FOR UPDATE`;
      if (!locked.length) return { ok: false, error: "assessment_not_found" };
      const actor = await councilActor(tx, authUserId, councilId, "council.reports.approve");
      if (!actor) return { ok: false, error: "forbidden" };
      const checked = await verifySnapshotHash(tx, reportRunId);
      if (!checked.ok || checked.run.assessmentId !== assessmentId) return { ok: false, error: checked.ok ? "report_not_found" : checked.error };
      if (checked.run.status !== "SUBMITTED_FOR_REVIEW") return { ok: false, error: "report_not_awaiting_review" };

      const savedDecision = decision as "APPROVED" | "RETURNED" | "REJECTED";
      const decisionReason = reason || (checked.run.requestedBy === actor.id
        ? "Self-approved the hash-verified report snapshot under the council self-approval policy."
        : "Approved the hash-verified report snapshot.");
      const changed = await tx.reportRun.updateMany({
        where: { id: reportRunId, assessmentId, status: "SUBMITTED_FOR_REVIEW" },
        data: { status: savedDecision }
      });
      if (changed.count !== 1) return { ok: false, error: "report_state_conflict" };
      await tx.publicationApproval.create({
        data: {
          assessmentId, reportRunId, sourceManifestHash: checked.snapshotHash,
          approvedBy: actor.id, decision: savedDecision, reason: decisionReason
        }
      });
      await tx.auditEvent.create({
        data: {
          actorUserId: actor.id, scopeType: "COUNCIL", scopeId: councilId,
          action: "COUNCIL_REPORT_REVIEW_" + savedDecision, resourceType: "REPORT_RUN", resourceId: reportRunId,
          reason: decisionReason,
          afterRef: { assessmentId, reportRunId, snapshotHash: checked.snapshotHash, decision: savedDecision }
        }
      });
      return { ok: true, status: savedDecision.toLowerCase() };
    }, { isolationLevel: "Serializable", timeout: 20_000 });
  } catch (error) {
    console.error("Council report review decision failed", { name: error instanceof Error ? error.name : "UnknownError" });
  }
  await finish(prisma, councilId, assessmentId, reportRunId, outcome);
}

export async function publishCouncilReport(formData: FormData): Promise<void> {
  const councilId = String(formData.get("councilId") ?? "");
  const assessmentId = String(formData.get("assessmentId") ?? "");
  const reportRunId = String(formData.get("reportRunId") ?? "");
  const supersedesPublicationId = String(formData.get("supersedesPublicationId") ?? "") || null;
  const reason = String(formData.get("reason") ?? "").trim();
  if (![councilId, assessmentId, reportRunId].every((value) => UUID_PATTERN.test(value))) redirect("/workspace");
  if (supersedesPublicationId && !UUID_PATTERN.test(supersedesPublicationId)) redirect(lifecycleUrl(councilId, assessmentId, reportRunId, "error:invalid_supersession_target"));
  if (reason.length > 1000) redirect(lifecycleUrl(councilId, assessmentId, reportRunId, "error:reason_too_long"));
  if (supersedesPublicationId && reason.length < 5) redirect(lifecycleUrl(councilId, assessmentId, reportRunId, "error:supersession_reason_required"));
  const authUserId = await authenticatedUserId();
  if (!authUserId) redirect("/login");

  const prisma = createApplicationPrisma();
  let outcome: LifecycleResult = { ok: false, error: "publication_failed" };
  try {
    outcome = await prisma.$transaction(async (tx) => {
      const locked = await tx.$queryRaw<Array<{ id: string }>>`SELECT id FROM assessment WHERE id = ${assessmentId}::uuid AND council_id = ${councilId}::uuid FOR UPDATE`;
      if (!locked.length) return { ok: false, error: "assessment_not_found" };
      const actor = await councilActor(tx, authUserId, councilId, "council.reports.publish");
      if (!actor) return { ok: false, error: "forbidden" };
      const checked = await verifySnapshotHash(tx, reportRunId);
      if (!checked.ok || checked.run.assessmentId !== assessmentId) return { ok: false, error: checked.ok ? "report_not_found" : checked.error };
      if (checked.run.status === "PUBLISHED") return { ok: true, status: "already_published" };
      if (checked.run.status !== "APPROVED") return { ok: false, error: "report_not_approved" };

      const approval = await tx.publicationApproval.findFirst({
        where: { reportRunId, assessmentId, decision: "APPROVED", sourceManifestHash: checked.snapshotHash },
        orderBy: { approvedAt: "desc" },
        select: { id: true, approvedBy: true, sourceManifestHash: true }
      });
      if (!approval) return { ok: false, error: "valid_approval_missing" };

      const reportRuns = await tx.reportRun.findMany({
        where: { assessmentId, definition: { is: { reportType: REPORT_TYPE } } },
        select: { snapshot: { select: { id: true } } }
      });
      const snapshotIds = reportRuns.flatMap((item) => item.snapshot ? [item.snapshot.id] : []);
      const existing = snapshotIds.length ? await tx.publication.findMany({
        where: { publishedSnapshotId: { in: snapshotIds } },
        orderBy: { version: "desc" },
        select: { id: true, version: true, status: true, publishedSnapshotId: true }
      }) : [];
      const alreadyForRun = existing.find((item) => item.publishedSnapshotId === checked.run.snapshot?.id);
      if (alreadyForRun) return { ok: false, error: "report_already_released" };
      const current = existing.filter((item) => item.status === "PUBLISHED");
      if (current.length > 1) return { ok: false, error: "publication_history_conflict" };
      const currentPublication = current[0] ?? null;

      if (currentPublication && supersedesPublicationId !== currentPublication.id) {
        return { ok: false, error: "supersession_target_changed" };
      }
      if (!currentPublication && supersedesPublicationId) {
        return { ok: false, error: "supersession_target_not_current" };
      }
      if (currentPublication && reason.length < 5) return { ok: false, error: "supersession_reason_required" };

      const version = existing.reduce((maximum, item) => Math.max(maximum, item.version), 0) + 1;
      const publishedAt = new Date();
      if (currentPublication) {
        const changed = await tx.publication.updateMany({
          where: { id: currentPublication.id, status: "PUBLISHED" },
          data: { status: "SUPERSEDED" }
        });
        if (changed.count !== 1) return { ok: false, error: "supersession_conflict" };
      }
      const publication = await tx.publication.create({
        data: {
          publishedSnapshotId: checked.run.snapshot!.id,
          status: "PUBLISHED",
          version,
          publishedBy: actor.id,
          publishedAt,
          supersedesPublicationId: currentPublication?.id ?? null
        },
        select: { id: true, version: true }
      });
      if (currentPublication) {
        await tx.auditEvent.create({
          data: {
            actorUserId: actor.id, scopeType: "COUNCIL", scopeId: councilId,
            action: "COUNCIL_REPORT_SUPERSEDED", resourceType: "PUBLICATION", resourceId: currentPublication.id,
            reason,
            beforeRef: { publicationId: currentPublication.id, status: "PUBLISHED" },
            afterRef: { publicationId: currentPublication.id, status: "SUPERSEDED", supersededByPublicationId: publication.id }
          }
        });
      }
      await tx.reportRun.update({ where: { id: reportRunId }, data: { status: "PUBLISHED" } });
      await tx.auditEvent.create({
        data: {
          actorUserId: actor.id, scopeType: "COUNCIL", scopeId: councilId,
          action: "COUNCIL_REPORT_PUBLISHED", resourceType: "PUBLICATION", resourceId: publication.id,
          reason: reason || (currentPublication ? "Published a corrected report version." : "Published the approved council report."),
          afterRef: {
            assessmentId, reportRunId, publicationId: publication.id, version: publication.version,
            snapshotHash: checked.snapshotHash, supersedesPublicationId: currentPublication?.id ?? null
          }
        }
      });
      return { ok: true, status: "published_v" + version };
    }, { isolationLevel: "Serializable", timeout: 25_000 });
  } catch (error) {
    console.error("Council report publication failed", { name: error instanceof Error ? error.name : "UnknownError" });
  }
  await finish(prisma, councilId, assessmentId, reportRunId, outcome);
}
