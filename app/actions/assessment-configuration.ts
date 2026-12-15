"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { createApplicationPrisma } from "@/lib/db/prisma";
import { hasPermission, resolveAccessContext } from "@/lib/authz/access";
import { findAccessProfile, toAccessUser } from "@/lib/authz/repository";
import { getAssessmentConfigurationReopenBlocker, isAssessmentConfigurationComplete, normaliseLearningArea, parseAssessmentLearningAreaScoring, parseAssessmentWindow, parseSchoolGradeSelections, planAssessmentSchoolGradeScopeChange, planAssessmentSchoolWithdrawal } from "@/lib/modules/assessment-management";

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const CONFIGURE_PERMISSION = "council.assessments.configure";

async function authenticatedUserId(): Promise<string | null> {
  try {
    const supabase = await createSupabaseServerClient();
    const { data: { user }, error } = await supabase.auth.getUser();
    return error || !user ? null : user.id;
  } catch {
    return null;
  }
}

function assessmentPath(councilId: string, assessmentId: string, query: string): string {
  return `/workspace/councils/${councilId}/assessments/${assessmentId}?${query}`;
}

export async function addAssessmentLearningArea(formData: FormData): Promise<{ ok: true } | { ok: false; code: string }> {
  const councilId = String(formData.get("councilId") ?? "");
  const assessmentId = String(formData.get("assessmentId") ?? "");
  const gradeId = String(formData.get("gradeId") ?? "");
  const area = normaliseLearningArea(formData.get("name"));
  const scoring = parseAssessmentLearningAreaScoring({ maxMark: formData.get("maxMark"), required: formData.get("required") === "on" });
  if (![councilId, assessmentId, gradeId].every((id) => UUID_PATTERN.test(id))) redirect("/workspace");
  if (!area) return { ok: false, code: "invalid_area" };
  if (!scoring) return { ok: false, code: "invalid_scoring" };
  const userId = await authenticatedUserId();
  if (!userId) redirect("/login");
  const prisma = createApplicationPrisma();
  try {
    const outcome = await prisma.$transaction(async (tx) => {
      const actor = await findAccessProfile(tx, userId);
      if (!actor || actor.status !== "ACTIVE") return "forbidden" as const;
      const context = resolveAccessContext(toAccessUser(actor), { type: "COUNCIL", councilId });
      if (!context || !hasPermission(context, CONFIGURE_PERMISSION)) return "forbidden" as const;
      const assessment = await tx.assessment.findFirst({ where: { id: assessmentId, councilId }, select: { id: true, status: true } });
      if (!assessment) return "not_found" as const;
      if (assessment.status !== "DRAFT") return "locked" as const;
      const grade = await tx.assessmentGrade.findFirst({ where: { id: gradeId, assessmentId, status: "ACTIVE" }, select: { id: true } });
      if (!grade) return "invalid_grade" as const;
      const existing = await tx.assessmentLearningArea.findFirst({ where: { assessmentGradeId: gradeId, code: area.code }, select: { id: true } });
      if (existing) return "duplicate_area" as const;
      const displayOrder = await tx.assessmentLearningArea.count({ where: { assessmentGradeId: gradeId, status: "ACTIVE" } }) + 1;
      const created = await tx.assessmentLearningArea.create({
        data: { assessmentGradeId: gradeId, code: area.code, name: area.name, displayOrder, maxMark: scoring.maxMark, required: scoring.required, status: "ACTIVE" },
        select: { id: true, code: true, name: true, displayOrder: true }
      });
      await tx.auditEvent.create({
        data: { actorUserId: actor.id, scopeType: "COUNCIL", scopeId: councilId, action: "ASSESSMENT_LEARNING_AREA_ADDED", resourceType: "ASSESSMENT_LEARNING_AREA", resourceId: created.id, reason: "Learning area manually added to a draft assessment grade with explicit scoring configuration.", afterRef: { assessmentId, gradeId, ...created, maxMark: scoring.maxMark, required: scoring.required } }
      });
      return "success" as const;
    }, { isolationLevel: "Serializable" });
    if (outcome === "success") {
      revalidatePath(`/workspace/councils/${councilId}/assessments/${assessmentId}`);
      return { ok: true };
    }
    return { ok: false, code: outcome };
  } catch (caught) {
    if (caught && typeof caught === "object" && "digest" in caught) throw caught;
    const code = caught && typeof caught === "object" ? (caught as { code?: unknown }).code : undefined;
    console.error("Assessment learning area update failed", { code: typeof code === "string" ? code : "UNKNOWN" });
    return { ok: false, code: "save_failed" };
  } finally { await prisma.$disconnect().catch(() => undefined); }
}

export async function saveAssessmentWindow(formData: FormData): Promise<{ ok: true } | { ok: false; code: string }> {
  const councilId = String(formData.get("councilId") ?? "");
  const assessmentId = String(formData.get("assessmentId") ?? "");
  if (![councilId, assessmentId].every((id) => UUID_PATTERN.test(id))) redirect("/workspace?error=invalid_window");
  const userId = await authenticatedUserId();
  if (!userId) redirect("/login");
  const prisma = createApplicationPrisma();
  try {
    const outcome = await prisma.$transaction(async (tx) => {
      const actor = await findAccessProfile(tx, userId);
      if (!actor || actor.status !== "ACTIVE") return "forbidden" as const;
      const context = resolveAccessContext(toAccessUser(actor), { type: "COUNCIL", councilId });
      if (!context || !hasPermission(context, CONFIGURE_PERMISSION)) return "forbidden" as const;
      const [assessment, council] = await Promise.all([
        tx.assessment.findFirst({ where: { id: assessmentId, councilId }, select: { id: true, status: true, startsAt: true, closesAt: true } }),
        tx.council.findUnique({ where: { id: councilId }, select: { id: true, timezone: true, status: true } })
      ]);
      if (!assessment || !council || council.status !== "ACTIVE") return "not_found" as const;
      if (assessment.status !== "DRAFT") return "locked" as const;
      const window = parseAssessmentWindow(formData.get("startsAt"), formData.get("closesAt"), council.timezone);
      if (!window) return "invalid_window" as const;
      await tx.assessment.update({ where: { id: assessmentId }, data: window });
      await tx.auditEvent.create({
        data: { actorUserId: actor.id, scopeType: "COUNCIL", scopeId: councilId, action: "ASSESSMENT_WINDOW_UPDATED", resourceType: "ASSESSMENT", resourceId: assessmentId, reason: "Assessment submission window configured in the council timezone.", beforeRef: { startsAt: assessment.startsAt?.toISOString() ?? null, closesAt: assessment.closesAt?.toISOString() ?? null }, afterRef: { startsAt: window.startsAt.toISOString(), closesAt: window.closesAt.toISOString(), timeZone: council.timezone } }
      });
      return "success" as const;
    }, { isolationLevel: "Serializable" });
    if (outcome === "success") {
      revalidatePath(`/workspace/councils/${councilId}/assessments/${assessmentId}`);
      return { ok: true };
    }
    return { ok: false, code: outcome };
  } catch (caught) {
    if (caught && typeof caught === "object" && "digest" in caught) throw caught;
    const code = caught && typeof caught === "object" ? (caught as { code?: unknown }).code : undefined;
    console.error("Assessment window update failed", { code: typeof code === "string" ? code : "UNKNOWN" });
    return { ok: false, code: "save_failed" };
  } finally { await prisma.$disconnect().catch(() => undefined); }
}

export async function addAssessmentSchools(formData: FormData): Promise<{ ok: true; unchanged?: boolean } | { ok: false; code: string }> {
  const councilId = String(formData.get("councilId") ?? "");
  const assessmentId = String(formData.get("assessmentId") ?? "");
  if (![councilId, assessmentId].every((id) => UUID_PATTERN.test(id))) redirect("/workspace?error=invalid_participation");
  const userId = await authenticatedUserId();
  if (!userId) redirect("/login");
  const prisma = createApplicationPrisma();
  try {
    const outcome = await prisma.$transaction(async (tx) => {
      const actor = await findAccessProfile(tx, userId);
      if (!actor || actor.status !== "ACTIVE") return { kind: "error" as const, code: "forbidden" as const };
      const context = resolveAccessContext(toAccessUser(actor), { type: "COUNCIL", councilId });
      if (!context || !hasPermission(context, CONFIGURE_PERMISSION)) return { kind: "error" as const, code: "forbidden" as const };
      const assessment = await tx.assessment.findFirst({
        where: { id: assessmentId, councilId },
        select: { id: true, status: true, grades: { where: { status: "ACTIVE" }, select: { id: true } } }
      });
      if (!assessment) return { kind: "error" as const, code: "not_found" as const };
      if (assessment.status !== "DRAFT" && assessment.status !== "CONFIGURED") return { kind: "error" as const, code: "locked" as const };

      const now = new Date();
      const affiliations = await tx.councilSchool.findMany({
        where: {
          councilId, status: "ACTIVE", school: { status: "ACTIVE" },
          AND: [{ OR: [{ startsAt: null }, { startsAt: { lte: now } }] }, { OR: [{ endsAt: null }, { endsAt: { gt: now } }] }]
        },
        select: { id: true, schoolId: true }
      });
      const activeSchoolIds = affiliations.map((item) => item.id);
      const visibleSchoolIds = formData.getAll("visibleCouncilSchoolIds").map(String);
      const visibleSchoolSet = new Set(visibleSchoolIds);
      if (visibleSchoolSet.size !== visibleSchoolIds.length || visibleSchoolIds.some((id) => !activeSchoolIds.includes(id))) {
        return { kind: "error" as const, code: "invalid_selection" as const };
      }
      const rawSelections = formData.getAll("schoolGradePairs");
      const pageSelections = rawSelections.length
        ? parseSchoolGradeSelections(rawSelections, visibleSchoolSet, new Set(assessment.grades.map((grade) => grade.id)))
        : [];
      if (!pageSelections) return { kind: "error" as const, code: "invalid_selection" as const };

      const existingParticipations = activeSchoolIds.length ? await tx.assessmentSchool.findMany({
        where: { assessmentId, councilSchoolId: { in: activeSchoolIds } },
        select: {
          id: true, councilSchoolId: true, status: true,
          submission: { select: { id: true } },
          grades: { select: { assessmentGradeId: true } }
        }
      }) : [];
      const existingBySchool = new Map(existingParticipations.map((item) => [item.councilSchoolId, item]));
      const currentPairs = existingParticipations
        .filter((item) => ["INVITED", "ACCEPTED", "ACTIVE"].includes(item.status))
        .flatMap((item) => item.grades.map((grade) => ({
          councilSchoolId: item.councilSchoolId,
          assessmentGradeId: grade.assessmentGradeId
        })));
      // The form is paginated/searchable. A save is a replacement only for the
      // schools explicitly displayed in that form; preserve every other page.
      const selections = [
        ...currentPairs.filter((pair) => !visibleSchoolSet.has(pair.councilSchoolId)),
        ...pageSelections
      ];
      const closedSchoolIds = new Set(existingParticipations
        .filter((item) => item.status === "DECLINED" || item.status === "WITHDRAWN")
        .map((item) => item.councilSchoolId));
      if (selections.some((item) => closedSchoolIds.has(item.councilSchoolId))) return { kind: "error" as const, code: "participation_conflict" as const };

      const participationIds = existingParticipations.map((item) => item.id);
      const [candidateRows, importRows] = participationIds.length ? await Promise.all([
        tx.assessmentCandidate.findMany({
          where: { assessmentSchoolId: { in: participationIds } },
          select: { assessmentSchoolId: true, assessmentGradeId: true }
        }),
        tx.importBatch.findMany({
          where: { assessmentId, assessmentSchoolId: { in: participationIds } },
          select: { assessmentSchoolId: true }
        })
      ]) : [[], []];
      const schoolByParticipation = new Map(existingParticipations.map((item) => [item.id, item.councilSchoolId]));
      const protectedPairKeys = new Set(candidateRows.flatMap((item) => {
        const schoolId = schoolByParticipation.get(item.assessmentSchoolId);
        return schoolId ? [schoolId + ":" + item.assessmentGradeId] : [];
      }));
      const importedParticipationIds = new Set(importRows.map((item) => item.assessmentSchoolId));
      const protectedSchoolIds = new Set(existingParticipations
        .filter((item) => item.submission !== null || importedParticipationIds.has(item.id))
        .map((item) => item.councilSchoolId));
      const scopePlan = planAssessmentSchoolGradeScopeChange({
        status: assessment.status,
        gradeIds: assessment.grades.map((grade) => grade.id),
        currentPairs,
        nextPairs: selections,
        protectedSchoolIds,
        protectedPairKeys
      });
      if (!scopePlan.ok) return { kind: "error" as const, code: scopePlan.blocker };
      const { added, removed } = scopePlan.plan;
      if (!added.length && !removed.length) return { kind: "unchanged" as const };

      const changedSchoolIds = new Set([...added, ...removed].map((item) => item.councilSchoolId));
      if ([...changedSchoolIds].some((schoolId) => closedSchoolIds.has(schoolId))) return { kind: "error" as const, code: "participation_conflict" as const };

      const resetParticipations: Array<{ id: string; previousStatus: string }> = [];
      const participationIdBySchool = new Map<string, string>();
      for (const schoolId of changedSchoolIds) {
        const existing = existingBySchool.get(schoolId);
        if (!existing) {
          if (!added.some((item) => item.councilSchoolId === schoolId)) continue;
          const created = await tx.assessmentSchool.create({
            data: { assessmentId, councilId, councilSchoolId: schoolId, status: "INVITED", invitedAt: now, requiredSubmission: true },
            select: { id: true }
          });
          participationIdBySchool.set(schoolId, created.id);
          continue;
        }
        participationIdBySchool.set(schoolId, existing.id);
        if (existing.status === "ACCEPTED" || existing.status === "ACTIVE") {
          await tx.assessmentSchool.update({
            where: { id: existing.id },
            data: { status: "INVITED", invitedAt: now, acceptedAt: null }
          });
          resetParticipations.push({ id: existing.id, previousStatus: existing.status });
        }
      }

      if (removed.length) {
        await tx.assessmentSchoolGrade.deleteMany({
          where: {
            OR: removed.map((item) => ({
              assessmentSchoolId: existingBySchool.get(item.councilSchoolId)!.id,
              assessmentGradeId: item.assessmentGradeId
            }))
          }
        });
      }
      if (added.length) {
        await tx.assessmentSchoolGrade.createMany({
          data: added.map((item) => ({
            assessmentSchoolId: participationIdBySchool.get(item.councilSchoolId)!,
            assessmentId,
            assessmentGradeId: item.assessmentGradeId
          })),
          skipDuplicates: true
        });
      }

      await tx.auditEvent.create({
        data: {
          actorUserId: actor.id,
          scopeType: "COUNCIL",
          scopeId: councilId,
          action: "ASSESSMENT_SCHOOL_SCOPE_UPDATED",
          resourceType: "ASSESSMENT",
          resourceId: assessmentId,
          reason: "Council administrator corrected participating school-grade scope before assessment opening. Scope with candidate, submission or import dependencies is protected. Changed accepted schools were returned to INVITED; no external email was sent.",
          beforeRef: { schoolGradePairs: currentPairs },
          afterRef: {
            schoolGradePairs: selections,
            addedSchoolGradePairs: added,
            removedSchoolGradePairs: removed,
            resetParticipations,
            invitationDelivery: "NOT_SENT"
          }
        }
      });
      return {
        kind: "success" as const,
        schoolIds: affiliations.filter((item) => changedSchoolIds.has(item.id)).map((item) => item.schoolId)
      };
    }, { isolationLevel: "Serializable" });

    if (outcome.kind === "success") {
      revalidatePath(`/workspace/councils/${councilId}`);
      revalidatePath(`/workspace/councils/${councilId}/assessments/${assessmentId}`);
      for (const schoolId of outcome.schoolIds) revalidatePath(`/workspace/schools/${schoolId}`);
      return { ok: true };
    }
    if (outcome.kind === "unchanged") {
      revalidatePath(`/workspace/councils/${councilId}/assessments/${assessmentId}`);
      return { ok: true, unchanged: true };
    }
    return { ok: false, code: outcome.code };
  } catch (caught) {
    if (caught && typeof caught === "object" && "digest" in caught) throw caught;
    const code = caught && typeof caught === "object" ? (caught as { code?: unknown }).code : undefined;
    console.error("Assessment school scope update failed", { code: typeof code === "string" ? code : "UNKNOWN" });
    return { ok: false, code: "save_failed" };
  } finally { await prisma.$disconnect().catch(() => undefined); }
}


export async function withdrawAssessmentSchoolParticipation(formData: FormData): Promise<{ ok: true } | { ok: false; code: string }> {
  const councilId = String(formData.get("councilId") ?? "");
  const assessmentId = String(formData.get("assessmentId") ?? "");
  const councilSchoolId = String(formData.get("councilSchoolId") ?? "");
  const reason = String(formData.get("reason") ?? "").trim();
  if (![councilId, assessmentId, councilSchoolId].every((id) => UUID_PATTERN.test(id))) {
    return { ok: false, code: "invalid_selection" };
  }
  if (reason.length < 10 || reason.length > 500) return { ok: false, code: "invalid_reason" };
  const userId = await authenticatedUserId();
  if (!userId) redirect("/login");
  const prisma = createApplicationPrisma();
  try {
    const now = new Date();
    const outcome = await prisma.$transaction(async (tx) => {
      const actor = await findAccessProfile(tx, userId);
      if (!actor || actor.status !== "ACTIVE") return { kind: "error" as const, code: "forbidden" as const };
      const context = resolveAccessContext(toAccessUser(actor), { type: "COUNCIL", councilId });
      if (!context || !hasPermission(context, CONFIGURE_PERMISSION)) return { kind: "error" as const, code: "forbidden" as const };
      const assessment = await tx.assessment.findFirst({
        where: { id: assessmentId, councilId },
        select: {
          id: true,
          status: true,
          grades: { where: { status: "ACTIVE" }, select: { id: true } },
          participations: {
            select: {
              id: true,
              councilSchoolId: true,
              status: true,
              requiredSubmission: true,
              grades: { select: { assessmentGradeId: true } },
              candidates: { take: 1, select: { id: true } },
              submission: { select: { id: true } },
              imports: { take: 1, select: { id: true } },
              councilSchool: {
                select: {
                  schoolId: true,
                  status: true,
                  startsAt: true,
                  endsAt: true,
                  school: { select: { status: true } }
                }
              }
            }
          }
        }
      });
      if (!assessment) return { kind: "error" as const, code: "not_found" as const };
      const target = assessment.participations.find((item) => item.councilSchoolId === councilSchoolId);
      if (!target) return { kind: "error" as const, code: "not_found" as const };
      const participants = assessment.participations.map((item) => ({
        councilSchoolId: item.councilSchoolId,
        status: item.status,
        requiredSubmission: item.requiredSubmission,
        gradeIds: item.grades.map((grade) => grade.assessmentGradeId),
        affiliationActive:
          item.councilSchool.status === "ACTIVE" &&
          (!item.councilSchool.startsAt || item.councilSchool.startsAt <= now) &&
          (!item.councilSchool.endsAt || item.councilSchool.endsAt > now),
        schoolActive: item.councilSchool.school.status === "ACTIVE"
      }));
      const plan = planAssessmentSchoolWithdrawal({
        status: assessment.status,
        targetCouncilSchoolId: councilSchoolId,
        gradeIds: assessment.grades.map((grade) => grade.id),
        participants,
        hasCandidates: target.candidates.length > 0,
        hasSubmission: target.submission !== null,
        hasImports: target.imports.length > 0
      });
      if (!plan.ok) return { kind: "error" as const, code: plan.blocker };
      const changed = await tx.assessmentSchool.updateMany({
        where: { id: target.id, assessmentId, councilId, status: target.status },
        data: { status: "WITHDRAWN" }
      });
      if (changed.count !== 1) return { kind: "error" as const, code: "conflict" as const };
      await tx.auditEvent.create({
        data: {
          actorUserId: actor.id,
          scopeType: "COUNCIL",
          scopeId: councilId,
          action: "ASSESSMENT_SCHOOL_WITHDRAWN",
          resourceType: "ASSESSMENT_SCHOOL",
          resourceId: target.id,
          reason: "Council administrator withdrew a school from a pre-opening assessment. Historical grade links and all school records were retained. " + reason,
          beforeRef: {
            status: target.status,
            requiredSubmission: target.requiredSubmission,
            gradeIds: target.grades.map((grade) => grade.assessmentGradeId)
          },
          afterRef: {
            status: "WITHDRAWN",
            effectiveAt: now.toISOString(),
            reason,
            recordsPreserved: true,
            remainingParticipatingSchoolIds: plan.plan.remainingSchoolIds
          }
        }
      });
      return { kind: "success" as const, schoolId: target.councilSchool.schoolId };
    }, { isolationLevel: "Serializable" });
    if (outcome.kind === "success") {
      revalidatePath(`/workspace/councils/${councilId}`);
      revalidatePath(`/workspace/councils/${councilId}/assessments/${assessmentId}`);
      revalidatePath(`/workspace/schools/${outcome.schoolId}`);
      return { ok: true };
    }
    return { ok: false, code: outcome.code };
  } catch (caught) {
    if (caught && typeof caught === "object" && "digest" in caught) throw caught;
    const code = caught && typeof caught === "object" ? (caught as { code?: unknown }).code : undefined;
    console.error("Assessment school withdrawal failed", { code: typeof code === "string" ? code : "UNKNOWN" });
    return { ok: false, code: "save_failed" };
  } finally {
    await prisma.$disconnect().catch(() => undefined);
  }
}

export async function configureAssessment(formData: FormData): Promise<void> {
  const councilId = String(formData.get("councilId") ?? "");
  const assessmentId = String(formData.get("assessmentId") ?? "");
  if (![councilId, assessmentId].every((id) => UUID_PATTERN.test(id))) redirect("/workspace?error=invalid_assessment");
  const userId = await authenticatedUserId();
  if (!userId) redirect("/login");
  const prisma = createApplicationPrisma();
  try {
    const outcome = await prisma.$transaction(async (tx) => {
      const actor = await findAccessProfile(tx, userId);
      if (!actor || actor.status !== "ACTIVE") return "forbidden" as const;
      const context = resolveAccessContext(toAccessUser(actor), { type: "COUNCIL", councilId });
      if (!context || !hasPermission(context, CONFIGURE_PERMISSION)) return "forbidden" as const;
      const assessment = await tx.assessment.findFirst({
        where: { id: assessmentId, councilId },
        select: {
          id: true, status: true, startsAt: true, closesAt: true,
          grades: { where: { status: "ACTIVE" }, select: { id: true, areas: { where: { status: "ACTIVE" }, select: { id: true } } } },
          participations: { where: { status: { in: ["INVITED", "ACCEPTED", "ACTIVE"] } }, select: { councilSchoolId: true, grades: { select: { assessmentGradeId: true } } } }
        }
      });
      if (!assessment) return "not_found" as const;
      if (assessment.status !== "DRAFT") return "locked" as const;
      const now = new Date();
      const activeAffiliations = await tx.councilSchool.findMany({
        where: { councilId, status: "ACTIVE", school: { status: "ACTIVE" }, AND: [{ OR: [{ startsAt: null }, { startsAt: { lte: now } }] }, { OR: [{ endsAt: null }, { endsAt: { gt: now } }] }] },
        select: { id: true }
      });
      const activeSchoolIds = new Set(activeAffiliations.map((item) => item.id));
      const eligibleParticipations = assessment.participations.filter((item) => activeSchoolIds.has(item.councilSchoolId));
      const pairs = eligibleParticipations.flatMap((participation) => participation.grades.map((grade) => ({ councilSchoolId: participation.councilSchoolId, assessmentGradeId: grade.assessmentGradeId })));
      const complete = isAssessmentConfigurationComplete({
        gradeIds: assessment.grades.map((grade) => grade.id),
        gradeIdsWithAreas: new Set(assessment.grades.filter((grade) => grade.areas.length > 0).map((grade) => grade.id)),
        schoolIds: eligibleParticipations.map((participation) => participation.councilSchoolId),
        schoolGradePairs: pairs, startsAt: assessment.startsAt, closesAt: assessment.closesAt
      });
      if (!complete) return "configuration_incomplete" as const;
      await tx.assessment.update({ where: { id: assessmentId }, data: { status: "CONFIGURED" } });
      await tx.auditEvent.create({
        data: { actorUserId: actor.id, scopeType: "COUNCIL", scopeId: councilId, action: "ASSESSMENT_CONFIGURED", resourceType: "ASSESSMENT", resourceId: assessmentId, reason: "Draft assessment passed configuration completeness checks.", afterRef: { status: "CONFIGURED", gradeCount: assessment.grades.length, learningAreaCount: assessment.grades.reduce((sum, grade) => sum + grade.areas.length, 0), participatingSchoolCount: assessment.participations.length, schoolGradePairCount: pairs.length, startsAt: assessment.startsAt?.toISOString(), closesAt: assessment.closesAt?.toISOString() } }
      });
      return "success" as const;
    }, { isolationLevel: "Serializable" });
    if (outcome === "success") { revalidatePath(`/workspace/councils/${councilId}`); revalidatePath(`/workspace/councils/${councilId}/assessments/${assessmentId}`); redirect(assessmentPath(councilId, assessmentId, "configured=1")); }
    redirect(assessmentPath(councilId, assessmentId, "error=" + outcome));
  } catch (caught) {
    if (caught && typeof caught === "object" && "digest" in caught) throw caught;
    const code = caught && typeof caught === "object" ? (caught as { code?: unknown }).code : undefined;
    console.error("Assessment configuration transition failed", { code: typeof code === "string" ? code : "UNKNOWN" });
    redirect(assessmentPath(councilId, assessmentId, "error=save_failed"));
  } finally { await prisma.$disconnect().catch(() => undefined); }
}


export async function reopenAssessmentConfiguration(formData: FormData): Promise<void> {
  const councilId = String(formData.get("councilId") ?? "");
  const assessmentId = String(formData.get("assessmentId") ?? "");
  if (![councilId, assessmentId].every((id) => UUID_PATTERN.test(id))) redirect("/workspace?error=invalid_assessment");
  const userId = await authenticatedUserId();
  if (!userId) redirect("/login");
  const prisma = createApplicationPrisma();
  try {
    const outcome = await prisma.$transaction(async (tx) => {
      const actor = await findAccessProfile(tx, userId);
      if (!actor || actor.status !== "ACTIVE") return "forbidden" as const;
      const context = resolveAccessContext(toAccessUser(actor), { type: "COUNCIL", councilId });
      if (!context || !hasPermission(context, CONFIGURE_PERMISSION)) return "forbidden" as const;

      const assessment = await tx.assessment.findFirst({
        where: { id: assessmentId, councilId },
        select: {
          id: true,
          status: true,
          participations: {
            select: {
              id: true,
              status: true,
              acceptedAt: true,
              submission: { select: { id: true } },
              councilSchool: { select: { schoolId: true } }
            }
          }
        }
      });
      if (!assessment) return "not_found" as const;

      const pendingImportCount = await tx.importBatch.count({
        where: { assessmentId, status: { notIn: ["COMMITTED", "FAILED", "REJECTED"] } }
      });
      const blocker = getAssessmentConfigurationReopenBlocker({
        status: assessment.status,
        hasSubmission: assessment.participations.some((participation) => participation.submission !== null),
        hasPendingImport: pendingImportCount > 0
      });
      if (blocker) return blocker;

      const now = new Date();
      const acceptedParticipations = assessment.participations.filter(
        (participation) => participation.status === "ACCEPTED" || participation.status === "ACTIVE"
      );
      const changed = await tx.assessment.updateMany({
        where: { id: assessmentId, councilId, status: "CONFIGURED" },
        data: { status: "DRAFT" }
      });
      if (changed.count !== 1) return "not_configured" as const;

      const reset = await tx.assessmentSchool.updateMany({
        where: { assessmentId, status: { in: ["ACCEPTED", "ACTIVE"] } },
        data: { status: "INVITED", invitedAt: now, acceptedAt: null }
      });
      if (reset.count !== acceptedParticipations.length) {
        throw new Error("assessment_configuration_reopen_conflict");
      }

      await tx.auditEvent.create({
        data: {
          actorUserId: actor.id,
          scopeType: "COUNCIL",
          scopeId: councilId,
          action: "ASSESSMENT_CONFIGURATION_REOPENED",
          resourceType: "ASSESSMENT",
          resourceId: assessmentId,
          reason: "Council administrator reopened a configured assessment before submission or pending import activity. Accepted school responses were reset so schools must accept the revised configuration again; no external email was sent.",
          beforeRef: {
            status: "CONFIGURED",
            acceptedParticipations: acceptedParticipations.map((participation) => ({
              assessmentSchoolId: participation.id,
              status: participation.status,
              acceptedAt: participation.acceptedAt?.toISOString() ?? null
            }))
          },
          afterRef: {
            status: "DRAFT",
            resetParticipationCount: reset.count,
            resetParticipationIds: acceptedParticipations.map((participation) => participation.id),
            invitationDelivery: "NOT_SENT"
          }
        }
      });
      return {
        kind: "success" as const,
        schoolIds: acceptedParticipations.map((participation) => participation.councilSchool.schoolId)
      };
    }, { isolationLevel: "Serializable" });

    if (typeof outcome === "object" && outcome.kind === "success") {
      revalidatePath(`/workspace/councils/${councilId}`);
      revalidatePath(`/workspace/councils/${councilId}/assessments/${assessmentId}`);
      for (const schoolId of outcome.schoolIds) revalidatePath(`/workspace/schools/${schoolId}`);
      redirect(assessmentPath(councilId, assessmentId, "reopened=1"));
    }
    redirect(assessmentPath(councilId, assessmentId, "error=" + outcome));
  } catch (caught) {
    if (caught && typeof caught === "object" && "digest" in caught) throw caught;
    const code = caught && typeof caught === "object" ? (caught as { code?: unknown }).code : undefined;
    const message = caught instanceof Error ? caught.message : "";
    console.error("Assessment configuration reopen failed", { code: typeof code === "string" ? code : message || "UNKNOWN" });
    redirect(assessmentPath(councilId, assessmentId, "error=" + (message === "assessment_configuration_reopen_conflict" ? "reopen_conflict" : "reopen_failed")));
  } finally { await prisma.$disconnect().catch(() => undefined); }
}


export async function updateAssessmentLearningArea(formData: FormData): Promise<{ ok: true; unchanged?: boolean } | { ok: false; code: string }> {
  const councilId = String(formData.get("councilId") ?? "");
  const assessmentId = String(formData.get("assessmentId") ?? "");
  const gradeId = String(formData.get("gradeId") ?? "");
  const learningAreaId = String(formData.get("learningAreaId") ?? "");
  const area = normaliseLearningArea(formData.get("name"));
  const scoring = parseAssessmentLearningAreaScoring({
    maxMark: formData.get("maxMark"),
    required: formData.get("required") === "on"
  });
  if (![councilId, assessmentId, gradeId, learningAreaId].every((id) => UUID_PATTERN.test(id))) {
    return { ok: false, code: "invalid_area" };
  }
  if (!area) return { ok: false, code: "invalid_area" };
  if (!scoring) return { ok: false, code: "invalid_scoring" };
  const userId = await authenticatedUserId();
  if (!userId) redirect("/login");
  const prisma = createApplicationPrisma();
  try {
    const outcome = await prisma.$transaction(async (tx) => {
      const actor = await findAccessProfile(tx, userId);
      if (!actor || actor.status !== "ACTIVE") return "forbidden" as const;
      const context = resolveAccessContext(toAccessUser(actor), { type: "COUNCIL", councilId });
      if (!context || !hasPermission(context, CONFIGURE_PERMISSION)) return "forbidden" as const;
      const assessment = await tx.assessment.findFirst({
        where: { id: assessmentId, councilId },
        select: { id: true, status: true }
      });
      if (!assessment) return "not_found" as const;
      if (assessment.status !== "DRAFT") return "locked" as const;
      const grade = await tx.assessmentGrade.findFirst({
        where: { id: gradeId, assessmentId, status: "ACTIVE" },
        select: { id: true }
      });
      if (!grade) return "invalid_grade" as const;
      const existing = await tx.assessmentLearningArea.findFirst({
        where: { id: learningAreaId, assessmentGradeId: gradeId, status: "ACTIVE" },
        select: {
          id: true,
          code: true,
          name: true,
          maxMark: true,
          required: true,
          rubricVersions: { select: { id: true }, take: 1 },
          teacherAssignments: { select: { id: true }, take: 1 },
          results: { select: { id: true }, take: 1 },
          stagedResults: { select: { id: true }, take: 1 }
        }
      });
      if (!existing) return "area_unavailable" as const;
      if (existing.rubricVersions.length || existing.teacherAssignments.length || existing.results.length || existing.stagedResults.length) {
        return "area_in_use" as const;
      }
      const duplicate = await tx.assessmentLearningArea.findFirst({
        where: { assessmentGradeId: gradeId, code: area.code, id: { not: learningAreaId } },
        select: { id: true }
      });
      if (duplicate) return "duplicate_area" as const;
      const before = {
        code: existing.code,
        name: existing.name,
        maxMark: existing.maxMark.toString(),
        required: existing.required
      };
      const after = {
        code: area.code,
        name: area.name,
        maxMark: scoring.maxMark,
        required: scoring.required
      };
      if (before.code === after.code && before.name === after.name && before.maxMark === after.maxMark && before.required === after.required) {
        return "unchanged" as const;
      }
      const updated = await tx.assessmentLearningArea.updateMany({
        where: { id: learningAreaId, assessmentGradeId: gradeId, status: "ACTIVE" },
        data: { code: area.code, name: area.name, maxMark: scoring.maxMark, required: scoring.required }
      });
      if (updated.count !== 1) return "area_unavailable" as const;
      await tx.auditEvent.create({
        data: {
          actorUserId: actor.id,
          scopeType: "COUNCIL",
          scopeId: councilId,
          action: "ASSESSMENT_LEARNING_AREA_UPDATED",
          resourceType: "ASSESSMENT_LEARNING_AREA",
          resourceId: learningAreaId,
          reason: "Council administrator corrected an active learning area's name or scoring settings while the assessment remained a draft and before rubric or result records depended on it.",
          beforeRef: { assessmentId, gradeId, ...before },
          afterRef: { assessmentId, gradeId, ...after }
        }
      });
      return "success" as const;
    }, { isolationLevel: "Serializable" });
    if (outcome === "success" || outcome === "unchanged") {
      revalidatePath(`/workspace/councils/${councilId}/assessments/${assessmentId}`);
      return outcome === "unchanged" ? { ok: true, unchanged: true } : { ok: true };
    }
    return { ok: false, code: outcome };
  } catch (caught) {
    if (caught && typeof caught === "object" && "digest" in caught) throw caught;
    const code = caught && typeof caught === "object" ? (caught as { code?: unknown }).code : undefined;
    console.error("Assessment learning area correction failed", { code: typeof code === "string" ? code : "UNKNOWN" });
    return { ok: false, code: "save_failed" };
  } finally { await prisma.$disconnect().catch(() => undefined); }
}
