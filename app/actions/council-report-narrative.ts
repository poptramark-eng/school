"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { createApplicationPrisma } from "@/lib/db/prisma";
import { hasPermission, resolveAccessContext } from "@/lib/authz/access";
import { findAccessProfile, toAccessUser } from "@/lib/authz/repository";
import { validateReportNarrative } from "@/lib/modules/reporting-publication";

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function narrativeUrl(councilId: string, assessmentId: string, reportRunId: string, status: string) {
  return `/workspace/councils/${councilId}/assessments/${assessmentId}/reports?run=${reportRunId}&${status.startsWith("error:") ? "error=" + status.slice(6) : "notice=" + status}`;
}

export async function saveCouncilReportNarrative(formData: FormData): Promise<void> {
  const councilId = String(formData.get("councilId") ?? "");
  const assessmentId = String(formData.get("assessmentId") ?? "");
  const reportRunId = String(formData.get("reportRunId") ?? "");
  const validation = validateReportNarrative(formData.get("content"));
  if (![councilId, assessmentId, reportRunId].every((value) => UUID_PATTERN.test(value))) redirect("/workspace");
  if (!validation.ok) redirect(narrativeUrl(councilId, assessmentId, reportRunId, "error:" + validation.reason));

  let authUserId: string | null = null;
  try {
    const supabase = await createSupabaseServerClient();
    const result = await supabase.auth.getUser();
    if (!result.error && result.data.user) authUserId = result.data.user.id;
  } catch {
    authUserId = null;
  }
  if (!authUserId) redirect("/login");

  const prisma = createApplicationPrisma();
  let outcome: { ok: true } | { ok: false; error: string } = { ok: false, error: "narrative_save_failed" };
  try {
    outcome = await prisma.$transaction(async (tx) => {
      const locked = await tx.$queryRaw<Array<{ id: string }>>`SELECT id FROM assessment WHERE id = ${assessmentId}::uuid AND council_id = ${councilId}::uuid FOR UPDATE`;
      if (!locked.length) return { ok: false, error: "assessment_not_found" };

      const actor = await findAccessProfile(tx, authUserId);
      if (!actor || actor.status !== "ACTIVE") return { ok: false, error: "forbidden" };
      const context = resolveAccessContext(toAccessUser(actor), { type: "COUNCIL", councilId });
      if (!context || !hasPermission(context, "council.reports.approve")) return { ok: false, error: "forbidden" };

      const run = await tx.reportRun.findFirst({
        where: {
          id: reportRunId,
          assessmentId,
          status: { in: ["PREVIEW_COMPLETE", "SUBMITTED_FOR_REVIEW"] },
          definition: { is: { reportType: "COUNCIL_CONSOLIDATION" } },
          snapshot: { isNot: null }
        },
        select: { id: true }
      });
      if (!run) return { ok: false, error: "narrative_locked" };
      const existingDecision = await tx.publicationApproval.findFirst({ where: { reportRunId }, select: { id: true } });
      if (existingDecision) return { ok: false, error: "narrative_locked" };

      const latest = await tx.reportNarrativeRevision.findFirst({
        where: { reportRunId },
        orderBy: { version: "desc" },
        select: { version: true }
      });
      const version = (latest?.version ?? 0) + 1;
      await tx.reportNarrativeRevision.create({
        data: { reportRunId, version, content: validation.content, editedBy: actor.id }
      });
      await tx.auditEvent.create({
        data: {
          actorUserId: actor.id,
          scopeType: "COUNCIL",
          scopeId: councilId,
          action: "COUNCIL_REPORT_NARRATIVE_UPDATED",
          resourceType: "REPORT_RUN",
          resourceId: reportRunId,
          reason: "Saved report commentary separately from immutable candidate calculations.",
          afterRef: { reportRunId, narrativeVersion: version, characterCount: validation.content.length }
        }
      });
      return { ok: true };
    }, { isolationLevel: "Serializable", timeout: 15_000 });
  } catch (error) {
    console.error("Council report narrative save failed", { name: error instanceof Error ? error.name : "UnknownError" });
  } finally {
    await prisma.$disconnect().catch(() => undefined);
  }

  if (!outcome.ok) redirect(narrativeUrl(councilId, assessmentId, reportRunId, "error:" + outcome.error));
  revalidatePath(`/workspace/councils/${councilId}/assessments/${assessmentId}/reports`);
  redirect(narrativeUrl(councilId, assessmentId, reportRunId, "narrative_saved"));
}
