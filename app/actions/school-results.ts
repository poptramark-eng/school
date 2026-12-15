"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { createApplicationPrisma } from "@/lib/db/prisma";
import { hasPermission, resolveAccessContext } from "@/lib/authz/access";
import { findAccessProfile, toAccessUser } from "@/lib/authz/repository";
import { getCandidateCompleteness, parseManualResultInput } from "@/lib/modules/assessment-operations";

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

export async function saveSchoolAssessmentResult(formData: FormData): Promise<void> {
  const schoolId = String(formData.get("schoolId") ?? "");
  const assessmentId = String(formData.get("assessmentId") ?? "");
  const participationId = String(formData.get("participationId") ?? "");
  const candidateId = String(formData.get("candidateId") ?? "");
  const gradeId = String(formData.get("gradeId") ?? "");
  const areaId = String(formData.get("areaId") ?? "");
  const rawMarkState = formData.get("markState");
  const rawNumericMark = formData.get("numericMark");
  if (![schoolId, assessmentId, participationId, candidateId, gradeId, areaId].every((value) => UUID_PATTERN.test(value))) {
    redirect("/workspace/schools/" + schoolId + "/assessments/" + assessmentId + "?error=invalid_result");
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
          id: participationId,
          assessmentId,
          status: { in: ["ACCEPTED", "ACTIVE"] },
          councilSchool: {
            schoolId, status: "ACTIVE", school: { status: "ACTIVE" },
            AND: [{ OR: [{ startsAt: null }, { startsAt: { lte: now } }] }, { OR: [{ endsAt: null }, { endsAt: { gt: now } }] }]
          },
          assessment: { status: "OPEN", closesAt: { gt: now }, council: { status: "ACTIVE" } }
        },
        select: { id: true }
      });
      if (!participation) return "assessment_unavailable" as const;

      const candidate = await tx.assessmentCandidate.findFirst({
        where: { id: candidateId, assessmentId, assessmentSchoolId: participationId, assessmentGradeId: gradeId, grade: { is: { status: "ACTIVE" } } },
        select: {
          id: true, assessmentGradeId: true, schoolStreamId: true,
          grade: { select: { areas: { where: { id: areaId, status: "ACTIVE" }, select: { id: true, maxMark: true, required: true } } } }
        }
      });
      const area = candidate?.grade.areas[0];
      if (!candidate || !area) return "candidate_or_area_unavailable" as const;
      if (!hasPermission(context, "school.staff.manage")) {
        const streamScopes = candidate.schoolStreamId
          ? [{ schoolStreamId: null }, { schoolStreamId: candidate.schoolStreamId }]
          : [{ schoolStreamId: null }];
        const assignment = await tx.teacherAssignment.findFirst({
          where: {
            membershipId: context.membership.id,
            assessmentLearningAreaId: areaId,
            status: "ACTIVE",
            OR: streamScopes
          },
          select: { id: true }
        });
        if (!assignment) return "assignment_required" as const;
      }
      const parsed = parseManualResultInput({ markState: rawMarkState, numericMark: rawNumericMark, maxMark: area.maxMark.toString() });
      if (!parsed) return "invalid_result" as const;

      let submission = await tx.assessmentSubmission.findUnique({
        where: { assessmentSchoolId: participationId },
        select: {
          id: true, status: true, currentRevisionId: true,
          currentRevision: { select: { id: true, status: true } }
        }
      });
      if (submission && (submission.status !== "DRAFT" || submission.currentRevision?.status !== "DRAFT")) return "submission_locked" as const;

      if (!submission) {
        submission = await tx.assessmentSubmission.create({
          data: { assessmentSchoolId: participationId, status: "DRAFT" },
          select: { id: true, status: true, currentRevisionId: true, currentRevision: { select: { id: true, status: true } } }
        });
        const revision = await tx.submissionRevision.create({
          data: { assessmentSubmissionId: submission.id, revisionNumber: 1, status: "DRAFT", createdBy: actor.id },
          select: { id: true, status: true }
        });
        await tx.assessmentSubmission.update({
          where: { id: submission.id },
          data: { currentRevisionId: revision.id }
        });
        submission = { ...submission, currentRevisionId: revision.id, currentRevision: revision };
        
        const selectedCandidates = await tx.assessmentCandidate.findMany({
          where: { assessmentSchoolId: participationId },
          select: { id: true, assessmentGradeId: true, grade: { select: { areas: { where: { status: "ACTIVE" }, select: { id: true } } } } }
        });
        for (const selected of selectedCandidates) {
          await tx.candidateResult.create({
            data: {
              revision: { connect: { id: revision.id } },
              candidate: {
                connect: {
                  id_assessmentGradeId: {
                    id: selected.id,
                    assessmentGradeId: selected.assessmentGradeId
                  }
                }
              },
              completenessState: "NOT_STARTED",
              learningAreaResults: {
                create: selected.grade.areas.map((learningArea) => ({
                  learningArea: {
                    connect: {
                      id_assessmentGradeId: {
                        id: learningArea.id,
                        assessmentGradeId: selected.assessmentGradeId
                      }
                    }
                  },
                  markState: "MISSING"
                }))
              }
            }
          });
        }
        await tx.auditEvent.create({
          data: {
            actorUserId: actor.id, scopeType: "SCHOOL", scopeId: schoolId,
            action: "ASSESSMENT_RESULT_DRAFT_STARTED", resourceType: "ASSESSMENT_SUBMISSION",
            resourceId: submission.id,
            reason: "School administrator began controlled manual result entry for the selected assessment candidates.",
            afterRef: { assessmentId, assessmentSchoolId: participationId, revisionId: revision.id, revisionNumber: 1, candidateCount: selectedCandidates.length }
          }
        });
      }

      const revisionId = submission.currentRevisionId;
      if (!revisionId) return "submission_unavailable" as const;
      const candidateResult = await tx.candidateResult.findUnique({
        where: { submissionRevisionId_assessmentCandidateId: { submissionRevisionId: revisionId, assessmentCandidateId: candidateId } },
        select: { id: true }
      });
      if (!candidateResult) return "candidate_result_unavailable" as const;
      const existing = await tx.learningAreaResult.findUnique({
        where: { candidateResultId_assessmentLearningAreaId: { candidateResultId: candidateResult.id, assessmentLearningAreaId: areaId } },
        select: { id: true, markState: true, numericMark: true }
      });
      if (!existing) return "result_row_unavailable" as const;

      await tx.learningAreaResult.update({
        where: { id: existing.id },
        data: { markState: parsed.markState, numericMark: parsed.numericMark }
      });
      const requiredRows = await tx.learningAreaResult.findMany({
        where: { candidateResultId: candidateResult.id, learningArea: { required: true, status: "ACTIVE" } },
        select: { markState: true }
      });
      const completenessState = getCandidateCompleteness(requiredRows.map((row) => row.markState as "RECORDED" | "MISSING" | "EXEMPT" | "NOT_ASSESSED" | "INVALID"));
      await tx.candidateResult.update({ where: { id: candidateResult.id }, data: { completenessState } });

      await tx.auditEvent.create({
        data: {
          actorUserId: actor.id, scopeType: "SCHOOL", scopeId: schoolId,
          action: "ASSESSMENT_RESULT_SAVED", resourceType: "LEARNING_AREA_RESULT",
          resourceId: existing.id,
          reason: "School administrator saved a draft learning-area result; the school submission remains unsubmitted.",
          beforeRef: { markState: existing.markState, numericMark: existing.numericMark?.toString() ?? null },
          afterRef: { assessmentId, participationId, candidateId, gradeId, areaId, markState: parsed.markState, numericMark: parsed.numericMark, completenessState, revisionId }
        }
      });
      return "success" as const;
    }, { isolationLevel: "Serializable" });

    revalidatePath("/workspace/schools/" + schoolId + "/assessments/" + assessmentId);
    redirect("/workspace/schools/" + schoolId + "/assessments/" + assessmentId + (outcome === "success" ? "?result=success" : "?error=" + outcome));
  } catch (caught) {
    if (caught && typeof caught === "object" && "digest" in caught) throw caught;
    const value = caught && typeof caught === "object" ? caught as { name?: unknown; code?: unknown; message?: unknown; meta?: { code?: unknown } } : {};
    const message = typeof value.message === "string" ? value.message : "";
    const invocation = message.match(/Invalid `([^\`]+)` invocation/)?.[1] ?? "UNKNOWN";
    const invalidArgument = message.match(/Unknown argument `([^\`]+)`|Argument `([^\`]+)` is missing/)?.slice(1).find(Boolean) ?? "UNKNOWN";
    console.error("School assessment result save failed", {
      name: typeof value.name === "string" ? value.name : "UnknownError",
      code: typeof value.code === "string" ? value.code : "UNKNOWN",
      databaseCode: typeof value.meta?.code === "string" ? value.meta.code : "UNKNOWN",
      invocation,
      invalidArgument
    });
    redirect("/workspace/schools/" + schoolId + "/assessments/" + assessmentId + "?error=result_save_failed");
  } finally {
    await prisma.$disconnect().catch(() => undefined);
  }
}
