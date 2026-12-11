"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { createApplicationPrisma } from "@/lib/db/prisma";
import type { Prisma } from "@/generated/prisma/client";
import { hasPermission, resolveAccessContext } from "@/lib/authz/access";
import { findAccessProfile, toAccessUser } from "@/lib/authz/repository";
import { normalizeLearnerIdentifier, parseSchoolLearnerInput } from "@/lib/schools/validation";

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

export type EnrolSchoolLearnerState =
  | { kind: "idle" }
  | { kind: "error"; code: string }
  | { kind: "success"; result: "success" | "already_enrolled" | "gender_recorded" };

export async function enrolSchoolLearner(
  _previousState: EnrolSchoolLearnerState,
  formData: FormData
): Promise<EnrolSchoolLearnerState> {
  const schoolId = String(formData.get("schoolId") ?? "");
  const parsed = parseSchoolLearnerInput({
    learnerIdentifier: formData.get("learnerIdentifier"),
    displayName: formData.get("displayName"),
    genderCode: formData.get("genderCode")
  });
  if (!UUID_PATTERN.test(schoolId) || !parsed) return { kind: "error", code: "invalid_input" };
  const authUserId = await getAuthUserId();
  if (!authUserId) redirect("/login");

  const prisma = createApplicationPrisma();
  try {
    const outcome = await prisma.$transaction(async (tx) => {
      const actor = await getActor(authUserId, schoolId, "school.learners.manage", tx);
      if (!actor) return "forbidden" as const;

      const school = await tx.school.findFirst({ where: { id: schoolId, status: "ACTIVE" }, select: { id: true, name: true } });
      if (!school) return "school_unavailable" as const;

      const normalizedIdentifier = normalizeLearnerIdentifier(parsed.learnerIdentifier);
      const today = nairobiToday();
      let learner = await tx.learner.findUnique({ where: { normalizedIdentifier } });
      if (learner && learner.displayName.trim().replace(/\\s+/g, " ").toLowerCase() !== parsed.displayName.toLowerCase()) {
        return "identity_conflict" as const;
      }

      if (!learner) {
        learner = await tx.learner.create({
          data: {
            learnerIdentifier: parsed.learnerIdentifier,
            normalizedIdentifier,
            displayName: parsed.displayName,
            genderCode: parsed.genderCode
          }
        });
      }

      await tx.$queryRaw`SELECT pg_advisory_xact_lock(hashtextextended('school_enrolment:' || ${learner.id}::text, 0)) IS NULL AS lock_acquired`;

      const existing = await tx.schoolEnrolment.findMany({
        where: { learnerId: learner.id, OR: [{ endsOn: null }, { endsOn: { gt: today } }] },
        select: { id: true, schoolId: true, startsOn: true, status: true }
      });
      const recordMissingGender = async () => {
        if (parsed.genderCode === null) return false;
        const updated = await tx.learner.updateMany({
          where: { id: learner.id, genderCode: null },
          data: { genderCode: parsed.genderCode }
        });
        if (updated.count !== 1) return false;
        await tx.auditEvent.create({
          data: {
            actorUserId: actor.id,
            scopeType: "SCHOOL",
            scopeId: schoolId,
            action: "SCHOOL_LEARNER_GENDER_RECORDED",
            resourceType: "LEARNER",
            resourceId: learner.id,
            reason: "School administrator recorded a previously unrecorded learner gender value for assessment reporting.",
            beforeRef: { genderCode: null },
            afterRef: { genderCode: parsed.genderCode }
          }
        });
        return true;
      };
      const sameSchool = existing.find((item) => item.schoolId === schoolId && item.status === "ACTIVE" && item.startsOn <= today);
      if (sameSchool) return await recordMissingGender() ? "gender_recorded" as const : "already_enrolled" as const;
      if (existing.length) return "enrolment_conflict" as const;
      await recordMissingGender();

      const enrolment = await tx.schoolEnrolment.create({
        data: { learnerId: learner.id, schoolId, startsOn: today, status: "ACTIVE" }
      });
      await tx.auditEvent.create({
        data: {
          actorUserId: actor.id,
          scopeType: "SCHOOL",
          scopeId: schoolId,
          action: "SCHOOL_LEARNER_ENROLLED",
          resourceType: "SCHOOL_ENROLMENT",
          resourceId: enrolment.id,
          reason: "School administrator added an existing or new learner identity to the school's active register.",
          afterRef: { learnerId: learner.id, schoolId, startsOn: today.toISOString().slice(0, 10) }
        }
      });
      return "success" as const;
    }, { isolationLevel: "Serializable" });

    revalidatePath("/workspace/schools/" + schoolId);
    revalidatePath("/workspace/schools/" + schoolId + "/learners");
    if (outcome === "success" || outcome === "already_enrolled" || outcome === "gender_recorded") {
      return { kind: "success", result: outcome };
    }
    return { kind: "error", code: outcome };
  } catch (caught) {
    const code = caught && typeof caught === "object" ? (caught as { code?: unknown }).code : undefined;
    const meta = caught && typeof caught === "object" && "meta" in caught ? (caught as { meta?: { code?: unknown } }).meta : undefined;
    console.error("School learner enrolment failed", {
      code: typeof code === "string" ? code : "UNKNOWN",
      databaseCode: typeof meta?.code === "string" ? meta.code : "UNKNOWN"
    });
    return { kind: "error", code: "enrolment_failed" };
  } finally {
    await prisma.$disconnect().catch(() => undefined);
  }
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


export async function selectLearnersForAssessment(formData: FormData): Promise<void> {
  const schoolId = String(formData.get("schoolId") ?? "");
  const assessmentId = String(formData.get("assessmentId") ?? "");
  const learnerIds = formData.getAll("learnerIds").map((value) => String(value));
  const selections = learnerIds.map((learnerId) => ({
    learnerId,
    assessmentGradeId: String(formData.get("grade_" + learnerId) ?? ""),
    schoolStreamId: String(formData.get("stream_" + learnerId) ?? "") || null
  }));

  if (
    !UUID_PATTERN.test(schoolId) ||
    !UUID_PATTERN.test(assessmentId) ||
    selections.length === 0 ||
    new Set(learnerIds).size !== learnerIds.length ||
    selections.some((item) =>
      !UUID_PATTERN.test(item.learnerId) ||
      !UUID_PATTERN.test(item.assessmentGradeId) ||
      (item.schoolStreamId !== null && !UUID_PATTERN.test(item.schoolStreamId))
    )
  ) {
    redirect("/workspace/schools/" + schoolId + "/assessments/" + assessmentId + "?error=invalid_candidate_batch");
  }
  if (selections.length > 500) {
    redirect("/workspace/schools/" + schoolId + "/assessments/" + assessmentId + "?error=candidate_batch_too_large");
  }

  const authUserId = await getAuthUserId();
  if (!authUserId) redirect("/login");

  const prisma = createApplicationPrisma();
  try {
    const outcome = await prisma.$transaction(async (tx) => {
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
      const allowedGradeIds = new Set(participation.grades.map((grade) => grade.assessmentGradeId));
      if (selectedGradeIds.some((gradeId) => !allowedGradeIds.has(gradeId))) return { kind: "grade_unavailable" as const };

      const activeGrades = await tx.assessmentGrade.findMany({
        where: { id: { in: selectedGradeIds }, assessmentId, status: "ACTIVE" },
        select: { id: true }
      });
      if (activeGrades.length !== selectedGradeIds.length) return { kind: "grade_unavailable" as const };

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
      if (todayEnrolments.length !== learnerIds.length) return { kind: "learner_not_enrolled" as const };

      const selectedStreamIds = [...new Set(selections.flatMap((item) => item.schoolStreamId ? [item.schoolStreamId] : []))];
      if (selectedStreamIds.length) {
        const activeStreams = await tx.schoolStream.findMany({
          where: { id: { in: selectedStreamIds }, schoolId, status: "ACTIVE" },
          select: { id: true }
        });
        if (activeStreams.length !== selectedStreamIds.length) return { kind: "stream_unavailable" as const };
      }

      const existingCandidates = await tx.assessmentCandidate.findMany({
        where: { assessmentSchoolId: participation.id, learnerId: { in: learnerIds } },
        select: { learnerId: true }
      });
      if (existingCandidates.length) return { kind: "already_selected" as const };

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

    revalidatePath("/workspace/schools/" + schoolId + "/assessments/" + assessmentId);
    if (outcome.kind === "success") {
      redirect("/workspace/schools/" + schoolId + "/assessments/" + assessmentId + "?candidate=bulk_success&count=" + outcome.count);
    }
    redirect("/workspace/schools/" + schoolId + "/assessments/" + assessmentId + "?error=" + outcome.kind);
  } catch (caught) {
    if (caught && typeof caught === "object" && "digest" in caught) throw caught;
    const code = caught && typeof caught === "object" ? (caught as { code?: unknown }).code : undefined;
    console.error("Bulk assessment candidate selection failed", { code: typeof code === "string" ? code : "UNKNOWN" });
    redirect("/workspace/schools/" + schoolId + "/assessments/" + assessmentId + "?error=candidate_selection_failed");
  } finally {
    await prisma.$disconnect().catch(() => undefined);
  }
}
