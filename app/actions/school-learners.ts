"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { createApplicationPrisma } from "@/lib/db/prisma";
import type { Prisma } from "@/generated/prisma/client";
import { hasPermission, resolveAccessContext } from "@/lib/authz/access";
import { findAccessProfile, toAccessUser } from "@/lib/authz/repository";
import { enrolSchoolLearnerFromForm, type EnrolSchoolLearnerState } from "@/lib/schools/learner-enrolment-service";
import { searchSchoolAssessmentLearners } from "@/lib/schools/assessment-workspace";
import {
  validateCandidateSelectionBatchInput,
  validateCandidateSelectionGradeEligibility,
  validateCandidateSelectionEnrolmentEligibility,
  validateCandidateSelectionStreamEligibility,
  validateNoExistingCandidateSelection
} from "@/lib/modules/assessment-operations";

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function nairobiToday(): Date {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Africa/Nairobi",
    year: "numeric",
    month: "2-digit",
    day: "2-digit"
  }).formatToParts(new Date());
  const values = Object.fromEntries(parts.map((part) => [part.type, part.value]));
  return new Date(Date.UTC(Number(values.year), Number(values.month) - 1, Number(values.day)));
}

async function getActor(authUserId: string, schoolId: string, permission: string, tx: Prisma.TransactionClient) {
  const actor = await findAccessProfile(tx, authUserId);
  if (!actor || actor.status !== "ACTIVE") return null;
  const context = resolveAccessContext(toAccessUser(actor), { type: "SCHOOL", schoolId });
  if (!context || !hasPermission(context, permission)) return null;
  return actor;
}

async function getAuthUserId(): Promise<string | null> {
  try {
    const supabase = await createSupabaseServerClient();
    const result = await supabase.auth.getUser();
    return result.error ? null : result.data.user?.id ?? null;
  } catch {
    return null;
  }
}

export type SearchAvailableAssessmentLearnersResult =
  | {
      ok: true;
      learners: Array<{ id: string; learnerIdentifier: string; displayName: string }>;
      total: number;
      page: number;
      pageCount: number;
      pageSize: number;
    }
  | { ok: false; code: string };

export async function searchAvailableAssessmentLearners(input: {
  schoolId: string;
  assessmentId: string;
  searchTerm: string;
  page: number;
}): Promise<SearchAvailableAssessmentLearnersResult> {
  if (
    !UUID_PATTERN.test(input.schoolId) ||
    !UUID_PATTERN.test(input.assessmentId) ||
    typeof input.searchTerm !== "string" ||
    input.searchTerm.length > 100 ||
    !Number.isSafeInteger(input.page) ||
    input.page < 1
  ) {
    return { ok: false, code: "invalid_search" };
  }

  const result = await searchSchoolAssessmentLearners(
    input.schoolId,
    input.assessmentId,
    input.searchTerm,
    input.page
  );
  if (result.kind === "ready") {
    return {
      ok: true,
      learners: result.learners,
      total: result.total,
      page: result.page,
      pageCount: result.pageCount,
      pageSize: result.pageSize
    };
  }
  return { ok: false, code: result.kind };
}

export async function enrolSchoolLearner(formData: FormData): Promise<EnrolSchoolLearnerState> {
  const result = await enrolSchoolLearnerFromForm(formData);
  if (result.kind === "success") {
    const schoolId = String(formData.get("schoolId") ?? "");
    revalidatePath("/workspace/schools/" + schoolId);
    revalidatePath("/workspace/schools/" + schoolId + "/learners");
    redirect("/workspace/schools/" + schoolId + "/learners?result=" + result.result);
  }
  if (result.code === "unauthenticated") redirect("/login");
  return result;
}

export async function selectLearnerForAssessment(formData: FormData): Promise<void> {
  const schoolId = String(formData.get("schoolId") ?? "");
  const assessmentId = String(formData.get("assessmentId") ?? "");
  const assessmentGradeId = String(formData.get("assessmentGradeId") ?? "");
  const learnerId = String(formData.get("learnerId") ?? "");
  const streamId = String(formData.get("streamId") ?? "") || null;
  if (![schoolId, assessmentId, assessmentGradeId, learnerId].every((value) => UUID_PATTERN.test(value)) || (streamId && !UUID_PATTERN.test(streamId))) {
    redirect("/workspace?error=invalid_candidate");
  }
  const authUserId = await getAuthUserId();
  if (!authUserId) redirect("/login");

  const prisma = createApplicationPrisma();
  try {
    const outcome = await prisma.$transaction(async (tx) => {
      const actor = await getActor(authUserId, schoolId, "school.assessments.candidates.manage", tx);
      if (!actor) return "forbidden" as const;
      const now = new Date();
      const today = nairobiToday();
      const school = await tx.school.findFirst({ where: { id: schoolId, status: "ACTIVE" }, select: { id: true, name: true } });
      if (!school) return "school_unavailable" as const;

      const participation = await tx.assessmentSchool.findFirst({
        where: {
          assessmentId,
          status: { in: ["ACCEPTED", "ACTIVE"] },
          councilSchool: {
            schoolId,
            status: "ACTIVE",
            school: { status: "ACTIVE" },
            AND: [{ OR: [{ startsAt: null }, { startsAt: { lte: now } }] }, { OR: [{ endsAt: null }, { endsAt: { gt: now } }] }]
          },
          grades: { some: { assessmentGradeId } },
          assessment: { status: "OPEN", closesAt: { gt: now }, council: { status: "ACTIVE" } }
        },
        select: { id: true, assessmentId: true, councilId: true, submission: { select: { id: true } } }
      });
      if (!participation) return "assessment_unavailable" as const;
      if (participation.submission) return "candidate_selection_locked" as const;

      const grade = await tx.assessmentGrade.findFirst({
        where: { id: assessmentGradeId, assessmentId, status: "ACTIVE" },
        select: { id: true }
      });
      if (!grade) return "grade_unavailable" as const;

      const enrolment = await tx.schoolEnrolment.findFirst({
        where: {
          learnerId,
          schoolId,
          status: "ACTIVE",
          startsOn: { lte: today },
          OR: [{ endsOn: null }, { endsOn: { gt: today } }]
        },
        select: { learner: { select: { id: true, displayName: true } } }
      });
      if (!enrolment) return "learner_not_enrolled" as const;

      if (streamId) {
        const stream = await tx.schoolStream.findFirst({ where: { id: streamId, schoolId, status: "ACTIVE" }, select: { id: true } });
        if (!stream) return "stream_unavailable" as const;
      }

      const existing = await tx.assessmentCandidate.findFirst({
        where: { assessmentSchoolId: participation.id, learnerId },
        select: { id: true }
      });
      if (existing) return "already_selected" as const;

      const candidate = await tx.assessmentCandidate.create({
        data: {
          assessmentId,
          assessmentSchoolId: participation.id,
          assessmentGradeId,
          learnerId,
          schoolStreamId: streamId,
          learnerNameSnapshot: enrolment.learner.displayName,
          schoolNameSnapshot: school.name
        }
      });
      await tx.auditEvent.create({
        data: {
          actorUserId: actor.id,
          scopeType: "SCHOOL",
          scopeId: schoolId,
          action: "ASSESSMENT_CANDIDATE_SELECTED",
          resourceType: "ASSESSMENT_CANDIDATE",
          resourceId: candidate.id,
          reason: "School administrator selected an actively enrolled learner for an accepted assessment grade.",
          afterRef: { assessmentId, assessmentSchoolId: participation.id, assessmentGradeId, learnerId, schoolStreamId: streamId }
        }
      });
      return "success" as const;
    }, { isolationLevel: "Serializable" });

    revalidatePath("/workspace/schools/" + schoolId + "/assessments/" + assessmentId);
    redirect("/workspace/schools/" + schoolId + "/assessments/" + assessmentId + "?candidate=" + outcome);
  } catch (caught) {
    if (caught && typeof caught === "object" && "digest" in caught) throw caught;
    const code = caught && typeof caught === "object" ? (caught as { code?: unknown }).code : undefined;
    console.error("Assessment candidate selection failed", { code: typeof code === "string" ? code : "UNKNOWN" });
    redirect("/workspace/schools/" + schoolId + "/assessments/" + assessmentId + "?error=candidate_selection_failed");
  } finally {
    await prisma.$disconnect().catch(() => undefined);
  }
}


export type CandidateSelectionResult =
  | { ok: true; count: number }
  | { ok: false; code: string };

type CandidateSelectionOutcome =
  | { kind: "forbidden" }
  | { kind: "school_unavailable" }
  | { kind: "assessment_unavailable" }
  | { kind: "candidate_selection_locked" }
  | { kind: "grade_unavailable" }
  | { kind: "learner_not_enrolled" }
  | { kind: "stream_unavailable" }
  | { kind: "already_selected" }
  | { kind: "success"; count: number };

export async function selectLearnersForAssessment(formData: FormData): Promise<CandidateSelectionResult> {
  const schoolId = String(formData.get("schoolId") ?? "");
  const assessmentId = String(formData.get("assessmentId") ?? "");
  const learnerIds = formData.getAll("learnerIds").map((value) => String(value));
  const selections = learnerIds.map((learnerId) => ({
    learnerId,
    assessmentGradeId: String(formData.get("grade_" + learnerId) ?? ""),
    schoolStreamId: String(formData.get("stream_" + learnerId) ?? "") || null
  }));

  const inputError = validateCandidateSelectionBatchInput(schoolId, assessmentId, selections);
  if (inputError) return { ok: false, code: inputError };

  const authUserId = await getAuthUserId();
  if (!authUserId) redirect("/login");

  const prisma = createApplicationPrisma();
  let outcome: CandidateSelectionOutcome;
  try {
    outcome = await prisma.$transaction(async (tx) => {
      const actor = await getActor(authUserId, schoolId, "school.assessments.candidates.manage", tx);
      if (!actor) return { kind: "forbidden" as const };

      const now = new Date();
      const today = nairobiToday();
      const school = await tx.school.findFirst({
        where: { id: schoolId, status: "ACTIVE" },
        select: { id: true, name: true }
      });
      if (!school) return { kind: "school_unavailable" as const };

      const participation = await tx.assessmentSchool.findFirst({
        where: {
          assessmentId,
          status: { in: ["ACCEPTED", "ACTIVE"] },
          councilSchool: {
            schoolId,
            status: "ACTIVE",
            school: { status: "ACTIVE" },
            AND: [{ OR: [{ startsAt: null }, { startsAt: { lte: now } }] }, { OR: [{ endsAt: null }, { endsAt: { gt: now } }] }]
          },
          assessment: { status: "OPEN", closesAt: { gt: now }, council: { status: "ACTIVE" } }
        },
        select: {
          id: true,
          grades: { select: { assessmentGradeId: true } },
          submission: { select: { id: true } }
        }
      });
      if (!participation) return { kind: "assessment_unavailable" as const };
      if (participation.submission) return { kind: "candidate_selection_locked" as const };

      const selectedGradeIds = [...new Set(selections.map((item) => item.assessmentGradeId))];
      const activeGrades = await tx.assessmentGrade.findMany({
        where: { id: { in: selectedGradeIds }, assessmentId, status: "ACTIVE" },
        select: { id: true }
      });
      const gradeError = validateCandidateSelectionGradeEligibility(
        selections,
        participation.grades.map((grade) => grade.assessmentGradeId),
        activeGrades.map((grade) => grade.id)
      );
      if (gradeError) return { kind: gradeError };

      const todayEnrolments = await tx.schoolEnrolment.findMany({
        where: {
          learnerId: { in: learnerIds },
          schoolId,
          status: "ACTIVE",
          startsOn: { lte: today },
          OR: [{ endsOn: null }, { endsOn: { gt: today } }]
        },
        select: { learnerId: true, learner: { select: { displayName: true } } }
      });
      const enrolmentError = validateCandidateSelectionEnrolmentEligibility(
        selections,
        todayEnrolments.map((item) => item.learnerId)
      );
      if (enrolmentError) return { kind: enrolmentError };

      const selectedStreamIds = [...new Set(selections.flatMap((item) => item.schoolStreamId ? [item.schoolStreamId] : []))];
      if (selectedStreamIds.length) {
        const activeStreams = await tx.schoolStream.findMany({
          where: { id: { in: selectedStreamIds }, schoolId, status: "ACTIVE" },
          select: { id: true }
        });
        const streamError = validateCandidateSelectionStreamEligibility(
          selections,
          activeStreams.map((stream) => stream.id)
        );
        if (streamError) return { kind: streamError };
      }

      const existingCandidates = await tx.assessmentCandidate.findMany({
        where: { assessmentSchoolId: participation.id, learnerId: { in: learnerIds } },
        select: { learnerId: true }
      });
      const duplicateError = validateNoExistingCandidateSelection(
        selections,
        existingCandidates.map((candidate) => candidate.learnerId)
      );
      if (duplicateError) return { kind: duplicateError };

      const namesByLearnerId = new Map(todayEnrolments.map((item) => [item.learnerId, item.learner.displayName]));
      const candidates = selections.map((item) => ({
        id: crypto.randomUUID(),
        assessmentId,
        assessmentSchoolId: participation.id,
        assessmentGradeId: item.assessmentGradeId,
        learnerId: item.learnerId,
        schoolStreamId: item.schoolStreamId,
        learnerNameSnapshot: namesByLearnerId.get(item.learnerId)!,
        schoolNameSnapshot: school.name
      }));

      await tx.assessmentCandidate.createMany({ data: candidates });
      await tx.auditEvent.createMany({
        data: candidates.map((candidate) => ({
          actorUserId: actor.id,
          scopeType: "SCHOOL",
          scopeId: schoolId,
          action: "ASSESSMENT_CANDIDATE_SELECTED",
          resourceType: "ASSESSMENT_CANDIDATE",
          resourceId: candidate.id,
          reason: "School administrator selected an actively enrolled learner for an accepted assessment grade.",
          afterRef: {
            assessmentId,
            assessmentSchoolId: participation.id,
            assessmentGradeId: candidate.assessmentGradeId,
            learnerId: candidate.learnerId,
            schoolStreamId: candidate.schoolStreamId
          }
        }))
      });

      return { kind: "success" as const, count: candidates.length };
    }, { isolationLevel: "Serializable", maxWait: 10_000, timeout: 20_000 });

  } catch (caught) {
    if (caught && typeof caught === "object" && "digest" in caught) throw caught;
    const code = caught && typeof caught === "object" ? (caught as { code?: unknown }).code : undefined;
    console.error("Bulk assessment candidate selection failed", { code: typeof code === "string" ? code : "UNKNOWN" });
    return { ok: false, code: "candidate_selection_failed" };
  } finally {
    await prisma.$disconnect().catch(() => undefined);
  }

  if (outcome.kind !== "success") return { ok: false, code: outcome.kind };
  try {
    revalidatePath("/workspace/schools/" + schoolId + "/assessments/" + assessmentId);
  } catch {
    console.error("Assessment candidate selection committed but path revalidation failed.");
  }
  return { ok: true, count: outcome.count };
}
