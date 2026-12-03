"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { createApplicationPrisma } from "@/lib/db/prisma";
import { hasPermission, resolveAccessContext } from "@/lib/authz/access";
import { findAccessProfile, toAccessUser } from "@/lib/authz/repository";
import { getSubmissionBlocker } from "@/lib/assessments/submission";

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

export async function submitSchoolAssessment(formData: FormData): Promise<void> {
  const schoolId = String(formData.get("schoolId") ?? "");
  const assessmentId = String(formData.get("assessmentId") ?? "");
  if (![schoolId, assessmentId].every((value) => UUID_PATTERN.test(value))) redirect("/workspace");

  const authUserId = await authenticatedUserId();
  if (!authUserId) redirect("/login");
  const prisma = createApplicationPrisma();

  try {
    const outcome = await prisma.$transaction(async (tx) => {
      const actor = await findAccessProfile(tx, authUserId);
      if (!actor || actor.status !== "ACTIVE") return "forbidden" as const;
      const context = resolveAccessContext(toAccessUser(actor), { type: "SCHOOL", schoolId });
      if (!context || !hasPermission(context, "school.assessments.submit")) return "forbidden" as const;

      const now = new Date();
      const participation = await tx.assessmentSchool.findFirst({
        where: {
          assessmentId,
          status: { in: ["ACCEPTED", "ACTIVE"] },
          councilSchool: {
            schoolId, status: "ACTIVE", school: { status: "ACTIVE" },
            AND: [{ OR: [{ startsAt: null }, { startsAt: { lte: now } }] }, { OR: [{ endsAt: null }, { endsAt: { gt: now } }] }]
          },
          assessment: { status: "OPEN", closesAt: { gt: now }, council: { status: "ACTIVE" } }
        },
        select: {
          id: true, councilId: true,
          submission: {
            select: {
              id: true, status: true, currentRevisionId: true,
              currentRevision: { select: { id: true, status: true, revisionNumber: true } }
            }
          }
        }
      });
      if (!participation) return "assessment_unavailable" as const;
      const submission = participation.submission;
      const revision = submission?.currentRevision;
      if (!submission || submission.status !== "DRAFT" || !revision || revision.status !== "DRAFT" || submission.currentRevisionId !== revision.id) {
        return "submission_not_draft" as const;
      }

      const [candidateCount, candidateResults, requiredAreasByGrade] = await Promise.all([
        tx.assessmentCandidate.count({ where: { assessmentSchoolId: participation.id } }),
        tx.candidateResult.findMany({
          where: { submissionRevisionId: revision.id },
          select: {
            completenessState: true, assessmentGradeId: true,
            learningAreaResults: {
              where: { learningArea: { required: true, status: "ACTIVE" } },
              select: { markState: true }
            }
          }
        }),
        tx.assessmentSchoolGrade.findMany({
          where: { assessmentSchoolId: participation.id, grade: { is: { status: "ACTIVE" } } },
          select: { assessmentGradeId: true, grade: { select: { areas: { where: { status: "ACTIVE", required: true }, select: { id: true } } } } }
        })
      ]);
      const expectedRequiredCounts = new Map(requiredAreasByGrade.map((item) => [item.assessmentGradeId, item.grade.areas.length]));
      const blocker = getSubmissionBlocker(candidateCount, candidateResults.map((candidate) => ({
        completenessState: candidate.completenessState,
        requiredMarkStates: candidate.learningAreaResults.map((item) => item.markState),
        expectedRequiredMarkCount: expectedRequiredCounts.get(candidate.assessmentGradeId) ?? 0
      })));
      if (blocker) return blocker;

      const revisionChanged = await tx.submissionRevision.updateMany({
        where: { id: revision.id, assessmentSubmissionId: submission.id, status: "DRAFT" },
        data: { status: "SUBMITTED", submittedAt: now }
      });
      if (revisionChanged.count !== 1) throw new Error("Submission revision changed concurrently.");
      const submissionChanged = await tx.assessmentSubmission.updateMany({
        where: { id: submission.id, status: "DRAFT", currentRevisionId: revision.id },
        data: { status: "SUBMITTED" }
      });
      if (submissionChanged.count !== 1) throw new Error("Submission status changed concurrently.");

      await tx.auditEvent.create({
        data: {
          actorUserId: actor.id, scopeType: "SCHOOL", scopeId: schoolId,
          action: "ASSESSMENT_SUBMISSION_SUBMITTED", resourceType: "ASSESSMENT_SUBMISSION",
          resourceId: submission.id,
          reason: "School administrator submitted a complete draft assessment revision for council verification.",
          beforeRef: { submissionStatus: "DRAFT", revisionStatus: "DRAFT", revisionId: revision.id },
          afterRef: {
            submissionStatus: "SUBMITTED", revisionStatus: "SUBMITTED",
            revisionId: revision.id, revisionNumber: revision.revisionNumber,
            candidateCount, submittedAt: now.toISOString()
          }
        }
      });
      return "success" as const;
    }, { isolationLevel: "Serializable" });

    revalidatePath("/workspace/schools/" + schoolId);
    revalidatePath("/workspace/schools/" + schoolId + "/assessments/" + assessmentId);
    if (outcome === "success") redirect("/workspace/schools/" + schoolId + "/assessments/" + assessmentId + "?submission=success");
    redirect("/workspace/schools/" + schoolId + "/assessments/" + assessmentId + "?error=" + outcome);
  } catch (caught) {
    if (caught && typeof caught === "object" && "digest" in caught) throw caught;
    const code = caught && typeof caught === "object" ? (caught as { code?: unknown }).code : undefined;
    console.error("School assessment submission failed", { code: typeof code === "string" ? code : "UNKNOWN" });
    redirect("/workspace/schools/" + schoolId + "/assessments/" + assessmentId + "?error=submission_failed");
  } finally {
    await prisma.$disconnect().catch(() => undefined);
  }
}

export async function startSchoolSubmissionCorrection(formData: FormData): Promise<void> {
  const schoolId = String(formData.get("schoolId") ?? "");
  const assessmentId = String(formData.get("assessmentId") ?? "");
  const reason = String(formData.get("reason") ?? "").trim().replace(/\s+/g, " ");
  if (![schoolId, assessmentId].every((value) => UUID_PATTERN.test(value)) || reason.length < 10 || reason.length > 500) {
    redirect("/workspace/schools/" + schoolId + "/assessments/" + assessmentId + "?error=invalid_correction_reason");
  }

  const authUserId = await authenticatedUserId();
  if (!authUserId) redirect("/login");
  const prisma = createApplicationPrisma();

  try {
    const outcome = await prisma.$transaction(async (tx) => {
      const actor = await findAccessProfile(tx, authUserId);
      if (!actor || actor.status !== "ACTIVE") return "forbidden" as const;
      const context = resolveAccessContext(toAccessUser(actor), { type: "SCHOOL", schoolId });
      if (!context || !hasPermission(context, "school.assessments.results.enter")) return "forbidden" as const;

      const now = new Date();
      const participation = await tx.assessmentSchool.findFirst({
        where: {
          assessmentId,
          status: { in: ["ACCEPTED", "ACTIVE"] },
          councilSchool: {
            schoolId, status: "ACTIVE", school: { status: "ACTIVE" },
            AND: [{ OR: [{ startsAt: null }, { startsAt: { lte: now } }] }, { OR: [{ endsAt: null }, { endsAt: { gt: now } }] }]
          },
          assessment: { status: "OPEN", closesAt: { gt: now }, council: { status: "ACTIVE" } }
        },
        select: {
          id: true,
          submission: {
            select: {
              id: true, status: true, currentRevisionId: true,
              revisions: { select: { revisionNumber: true }, orderBy: { revisionNumber: "desc" }, take: 1 },
              currentRevision: {
                select: {
                  id: true, status: true, revisionNumber: true,
                  candidateResults: {
                    select: {
                      assessmentCandidateId: true, assessmentGradeId: true, completenessState: true,
                      learningAreaResults: {
                        select: {
                          assessmentGradeId: true, assessmentLearningAreaId: true, markState: true,
                          numericMark: true, sourceCellValueId: true, correctedFromId: true
                        }
                      }
                    }
                  }
                }
              }
            }
          }
        }
      });
      const submission = participation?.submission;
      const oldRevision = submission?.currentRevision;
      if (!participation || !submission || submission.status !== "RETURNED" || !oldRevision || oldRevision.status !== "SUBMITTED" || submission.currentRevisionId !== oldRevision.id) {
        return "correction_unavailable" as const;
      }

      const revisionNumber = (submission.revisions[0]?.revisionNumber ?? oldRevision.revisionNumber) + 1;
      const newRevision = await tx.submissionRevision.create({
        data: {
          assessmentSubmissionId: submission.id,
          revisionNumber,
          status: "DRAFT",
          createdBy: actor.id,
          revisionReason: reason,
          candidateResults: {
            create: oldRevision.candidateResults.map((candidate) => ({
              assessmentCandidateId: candidate.assessmentCandidateId,
              assessmentGradeId: candidate.assessmentGradeId,
              completenessState: candidate.completenessState,
              learningAreaResults: {
                create: candidate.learningAreaResults.map((item) => ({
                  assessmentGradeId: item.assessmentGradeId,
                  assessmentLearningAreaId: item.assessmentLearningAreaId,
                  markState: item.markState,
                  numericMark: item.numericMark,
                  sourceCellValueId: item.sourceCellValueId,
                  correctedFromId: item.correctedFromId
                }))
              }
            }))
          }
        },
        select: { id: true, revisionNumber: true }
      });

      const changed = await tx.assessmentSubmission.updateMany({
        where: { id: submission.id, status: "RETURNED", currentRevisionId: oldRevision.id },
        data: { status: "DRAFT", currentRevisionId: newRevision.id }
      });
      if (changed.count !== 1) throw new Error("Returned submission changed concurrently.");

      await tx.auditEvent.create({
        data: {
          actorUserId: actor.id, scopeType: "SCHOOL", scopeId: schoolId,
          action: "ASSESSMENT_SUBMISSION_CORRECTION_STARTED", resourceType: "ASSESSMENT_SUBMISSION",
          resourceId: submission.id,
          reason,
          beforeRef: { submissionStatus: "RETURNED", revisionId: oldRevision.id, revisionNumber: oldRevision.revisionNumber },
          afterRef: { submissionStatus: "DRAFT", revisionId: newRevision.id, revisionNumber: newRevision.revisionNumber, copiedCandidateCount: oldRevision.candidateResults.length }
        }
      });
      return "success" as const;
    }, { isolationLevel: "Serializable" });

    revalidatePath("/workspace/schools/" + schoolId + "/assessments/" + assessmentId);
    if (outcome === "success") redirect("/workspace/schools/" + schoolId + "/assessments/" + assessmentId + "?correction=success");
    redirect("/workspace/schools/" + schoolId + "/assessments/" + assessmentId + "?error=" + outcome);
  } catch (caught) {
    if (caught && typeof caught === "object" && "digest" in caught) throw caught;
    const code = caught && typeof caught === "object" ? (caught as { code?: unknown }).code : undefined;
    console.error("School assessment correction could not start", { code: typeof code === "string" ? code : "UNKNOWN" });
    redirect("/workspace/schools/" + schoolId + "/assessments/" + assessmentId + "?error=correction_failed");
  } finally {
    await prisma.$disconnect().catch(() => undefined);
  }
}
