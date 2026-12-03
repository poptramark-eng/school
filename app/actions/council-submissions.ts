"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { createApplicationPrisma } from "@/lib/db/prisma";
import { hasPermission, resolveAccessContext } from "@/lib/authz/access";
import { findAccessProfile, toAccessUser } from "@/lib/authz/repository";

import type { Prisma } from "@/generated/prisma/client";

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

async function authenticatedUserId(): Promise<string | null> {
  try {
    const supabase = await createSupabaseServerClient();
    const result = await supabase.auth.getUser();
    return result.error ? null : result.data.user?.id ?? null;
  } catch {
    return null;
  }
}

async function getCouncilActor(authUserId: string, councilId: string, tx: Prisma.TransactionClient) {
  const council = await tx.council.findFirst({ where: { id: councilId, status: "ACTIVE" }, select: { id: true } });
  if (!council) return null;
  const actor = await findAccessProfile(tx, authUserId);
  if (!actor || actor.status !== "ACTIVE") return null;
  const context = resolveAccessContext(toAccessUser(actor), { type: "COUNCIL", councilId });
  if (!context || !hasPermission(context, "council.assessments.submissions.review")) return null;
  return actor;
}

function redirectToAssessment(councilId: string, assessmentId: string, query: string): never {
  redirect("/workspace/councils/" + councilId + "/assessments/" + assessmentId + "?" + query);
}

export async function verifyCouncilSubmission(formData: FormData): Promise<void> {
  const councilId = String(formData.get("councilId") ?? "");
  const assessmentId = String(formData.get("assessmentId") ?? "");
  const submissionId = String(formData.get("submissionId") ?? "");
  if (![councilId, assessmentId, submissionId].every((value) => UUID_PATTERN.test(value))) redirect("/workspace");

  const authUserId = await authenticatedUserId();
  if (!authUserId) redirect("/login");
  const prisma = createApplicationPrisma();
  try {
    const outcome = await prisma.$transaction(async (tx) => {
      const actor = await getCouncilActor(authUserId, councilId, tx);
      if (!actor) return "forbidden" as const;
      const submission = await tx.assessmentSubmission.findFirst({
        where: { id: submissionId, participation: { is: { assessmentId, councilId } } },
        select: {
          id: true, status: true, currentRevision: { select: { id: true, status: true, revisionNumber: true } }
        }
      });
      if (!submission || submission.status !== "SUBMITTED" || submission.currentRevision?.status !== "SUBMITTED") return "submission_unavailable" as const;

      const changed = await tx.assessmentSubmission.updateMany({
        where: { id: submission.id, status: "SUBMITTED", currentRevisionId: submission.currentRevision.id },
        data: { status: "VERIFIED" }
      });
      if (changed.count !== 1) return "submission_unavailable" as const;

      await tx.verificationReview.create({
        data: {
          submissionRevisionId: submission.currentRevision.id,
          reviewerUserId: actor.id,
          decision: "APPROVED",
          reason: "Council verification completed; the submission is ready for explicit acceptance."
        }
      });
      await tx.auditEvent.create({
        data: {
          actorUserId: actor.id, scopeType: "COUNCIL", scopeId: councilId,
          action: "ASSESSMENT_SUBMISSION_VERIFIED", resourceType: "ASSESSMENT_SUBMISSION",
          resourceId: submission.id,
          reason: "Council administrator verified the submitted revision. Explicit acceptance remains a separate action.",
          beforeRef: { submissionStatus: "SUBMITTED", revisionId: submission.currentRevision.id },
          afterRef: { submissionStatus: "VERIFIED", revisionId: submission.currentRevision.id, revisionNumber: submission.currentRevision.revisionNumber }
        }
      });
      return "success" as const;
    }, { isolationLevel: "Serializable" });

    revalidatePath("/workspace/councils/" + councilId + "/assessments/" + assessmentId);
    if (outcome === "success") redirectToAssessment(councilId, assessmentId, "review=success");
    redirectToAssessment(councilId, assessmentId, "error=" + outcome);
  } catch (caught) {
    if (caught && typeof caught === "object" && "digest" in caught) throw caught;
    const code = caught && typeof caught === "object" ? (caught as { code?: unknown }).code : undefined;
    console.error("Council submission verification failed", { code: typeof code === "string" ? code : "UNKNOWN" });
    redirectToAssessment(councilId, assessmentId, "error=review_failed");
  } finally {
    await prisma.$disconnect().catch(() => undefined);
  }
}

export async function returnCouncilSubmission(formData: FormData): Promise<void> {
  const councilId = String(formData.get("councilId") ?? "");
  const assessmentId = String(formData.get("assessmentId") ?? "");
  const submissionId = String(formData.get("submissionId") ?? "");
  const reason = String(formData.get("reason") ?? "").trim().replace(/\s+/g, " ");
  if (![councilId, assessmentId, submissionId].every((value) => UUID_PATTERN.test(value)) || reason.length < 10 || reason.length > 500) {
    redirectToAssessment(councilId, assessmentId, "error=invalid_return_reason");
  }

  const authUserId = await authenticatedUserId();
  if (!authUserId) redirect("/login");
  const prisma = createApplicationPrisma();
  try {
    const outcome = await prisma.$transaction(async (tx) => {
      const actor = await getCouncilActor(authUserId, councilId, tx);
      if (!actor) return "forbidden" as const;
      const submission = await tx.assessmentSubmission.findFirst({
        where: { id: submissionId, participation: { is: { assessmentId, councilId } } },
        select: {
          id: true, status: true,
          currentRevision: { select: { id: true, status: true, revisionNumber: true } },
          participation: { select: { assessment: { select: { status: true, closesAt: true } } } }
        }
      });
      if (!submission || !["SUBMITTED", "VERIFIED"].includes(submission.status) || submission.currentRevision?.status !== "SUBMITTED") return "submission_unavailable" as const;
      const now = new Date();
      if (submission.participation.assessment.status !== "OPEN" || !submission.participation.assessment.closesAt || submission.participation.assessment.closesAt <= now) return "assessment_not_returnable" as const;

      const changed = await tx.assessmentSubmission.updateMany({
        where: { id: submission.id, status: submission.status, currentRevisionId: submission.currentRevision.id },
        data: { status: "RETURNED" }
      });
      if (changed.count !== 1) return "submission_unavailable" as const;

      await tx.verificationReview.create({
        data: { submissionRevisionId: submission.currentRevision.id, reviewerUserId: actor.id, decision: "RETURNED", reason }
      });
      await tx.auditEvent.create({
        data: {
          actorUserId: actor.id, scopeType: "COUNCIL", scopeId: councilId,
          action: "ASSESSMENT_SUBMISSION_RETURNED", resourceType: "ASSESSMENT_SUBMISSION",
          resourceId: submission.id, reason,
          beforeRef: { submissionStatus: submission.status, revisionId: submission.currentRevision.id },
          afterRef: { submissionStatus: "RETURNED", revisionId: submission.currentRevision.id, revisionNumber: submission.currentRevision.revisionNumber }
        }
      });
      return "success" as const;
    }, { isolationLevel: "Serializable" });

    revalidatePath("/workspace/councils/" + councilId + "/assessments/" + assessmentId);
    if (outcome === "success") redirectToAssessment(councilId, assessmentId, "review=success");
    redirectToAssessment(councilId, assessmentId, "error=" + outcome);
  } catch (caught) {
    if (caught && typeof caught === "object" && "digest" in caught) throw caught;
    const code = caught && typeof caught === "object" ? (caught as { code?: unknown }).code : undefined;
    console.error("Council submission return failed", { code: typeof code === "string" ? code : "UNKNOWN" });
    redirectToAssessment(councilId, assessmentId, "error=review_failed");
  } finally {
    await prisma.$disconnect().catch(() => undefined);
  }
}

export async function acceptCouncilSubmission(formData: FormData): Promise<void> {
  const councilId = String(formData.get("councilId") ?? "");
  const assessmentId = String(formData.get("assessmentId") ?? "");
  const submissionId = String(formData.get("submissionId") ?? "");
  if (![councilId, assessmentId, submissionId].every((value) => UUID_PATTERN.test(value))) redirect("/workspace");

  const authUserId = await authenticatedUserId();
  if (!authUserId) redirect("/login");
  const prisma = createApplicationPrisma();
  try {
    const outcome = await prisma.$transaction(async (tx) => {
      const actor = await getCouncilActor(authUserId, councilId, tx);
      if (!actor) return "forbidden" as const;
      const submission = await tx.assessmentSubmission.findFirst({
        where: { id: submissionId, participation: { is: { assessmentId, councilId } } },
        select: { id: true, status: true, currentRevision: { select: { id: true, status: true, revisionNumber: true } } }
      });
      if (!submission || submission.status !== "VERIFIED" || submission.currentRevision?.status !== "SUBMITTED") return "submission_not_verified" as const;

      const changed = await tx.assessmentSubmission.updateMany({
        where: { id: submission.id, status: "VERIFIED", currentRevisionId: submission.currentRevision.id },
        data: { status: "ACCEPTED" }
      });
      if (changed.count !== 1) return "submission_not_verified" as const;

      await tx.auditEvent.create({
        data: {
          actorUserId: actor.id, scopeType: "COUNCIL", scopeId: councilId,
          action: "ASSESSMENT_SUBMISSION_ACCEPTED", resourceType: "ASSESSMENT_SUBMISSION",
          resourceId: submission.id,
          reason: "Council administrator explicitly accepted a previously verified school submission for later consolidation.",
          beforeRef: { submissionStatus: "VERIFIED", revisionId: submission.currentRevision.id },
          afterRef: { submissionStatus: "ACCEPTED", revisionId: submission.currentRevision.id, revisionNumber: submission.currentRevision.revisionNumber }
        }
      });
      return "success" as const;
    }, { isolationLevel: "Serializable" });

    revalidatePath("/workspace/councils/" + councilId + "/assessments/" + assessmentId);
    if (outcome === "success") redirectToAssessment(councilId, assessmentId, "review=success");
    redirectToAssessment(councilId, assessmentId, "error=" + outcome);
  } catch (caught) {
    if (caught && typeof caught === "object" && "digest" in caught) throw caught;
    const code = caught && typeof caught === "object" ? (caught as { code?: unknown }).code : undefined;
    console.error("Council submission acceptance failed", { code: typeof code === "string" ? code : "UNKNOWN" });
    redirectToAssessment(councilId, assessmentId, "error=review_failed");
  } finally {
    await prisma.$disconnect().catch(() => undefined);
  }
}
