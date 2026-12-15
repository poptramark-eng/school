"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { createApplicationPrisma } from "@/lib/db/prisma";
import { hasPermission, resolveAccessContext } from "@/lib/authz/access";
import { findAccessProfile, toAccessUser } from "@/lib/authz/repository";
import { getAssessmentConfigurationReopenBlocker, isAssessmentConfigurationComplete, normaliseLearningArea, parseAssessmentLearningAreaScoring, parseAssessmentWindow, parseSchoolGradeSelections } from "@/lib/modules/assessment-management";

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
      if (!actor || actor.status !== "ACTIVE") return "forbidden" as const;
      const context = resolveAccessContext(toAccessUser(actor), { type: "COUNCIL", councilId });
      if (!context || !hasPermission(context, CONFIGURE_PERMISSION)) return "forbidden" as const;
      const assessment = await tx.assessment.findFirst({ where: { id: assessmentId, councilId }, select: { id: true, status: true, grades: { where: { status: "ACTIVE" }, select: { id: true } } } });
      if (!assessment) return "not_found" as const;
      if (assessment.status !== "DRAFT" && assessment.status !== "CONFIGURED") return "locked" as const;
      const now = new Date();
      const affiliations = await tx.councilSchool.findMany({
        where: { councilId, status: "ACTIVE", school: { status: "ACTIVE" }, AND: [{ OR: [{ startsAt: null }, { startsAt: { lte: now } }] }, { OR: [{ endsAt: null }, { endsAt: { gt: now } }] }] },
        select: { id: true }
      });
      const selections = parseSchoolGradeSelections(formData.getAll("schoolGradePairs"), new Set(affiliations.map((item) => item.id)), new Set(assessment.grades.map((grade) => grade.id)));
      if (!selections) return "invalid_selection" as const;
      const requestedSchoolIds = [...new Set(selections.map((item) => item.councilSchoolId))];
      const existingParticipations = await tx.assessmentSchool.findMany({
        where: { assessmentId, councilSchoolId: { in: requestedSchoolIds } },
        select: { id: true, councilSchoolId: true, status: true }
      });
      if (existingParticipations.some((item) => item.status === "DECLINED" || item.status === "WITHDRAWN")) return "participation_conflict" as const;
      const existingBySchool = new Map(existingParticipations.map((item) => [item.councilSchoolId, item]));
      const existingGradePairs = existingParticipations.length ? await tx.assessmentSchoolGrade.findMany({
        where: { assessmentId, assessmentSchoolId: { in: existingParticipations.map((item) => item.id) } },
        select: { assessmentSchoolId: true, assessmentGradeId: true }
      }) : [];
      const existingPairKeys = new Set(existingGradePairs.map((item) => item.assessmentSchoolId + ":" + item.assessmentGradeId));
      const newSelections = selections.filter((selection) => {
        const existing = existingBySchool.get(selection.councilSchoolId);
        return !existing || !existingPairKeys.has(existing.id + ":" + selection.assessmentGradeId);
      });
      if (!newSelections.length) return "no_changes" as const;
      const grouped = new Map<string, string[]>();
      for (const selection of newSelections) grouped.set(selection.councilSchoolId, [...(grouped.get(selection.councilSchoolId) ?? []), selection.assessmentGradeId]);
      const reInvitedParticipations: Array<{ id: string; previousStatus: string }> = [];
      for (const [councilSchoolId, gradeIds] of grouped) {
        const existingParticipation = existingBySchool.get(councilSchoolId);
        if (existingParticipation && (existingParticipation.status === "ACCEPTED" || existingParticipation.status === "ACTIVE")) {
          await tx.assessmentSchool.update({ where: { id: existingParticipation.id }, data: { status: "INVITED", invitedAt: now, acceptedAt: null } });
          reInvitedParticipations.push({ id: existingParticipation.id, previousStatus: existingParticipation.status });
        }
        const participation = existingParticipation ?? await tx.assessmentSchool.create({
          data: { assessmentId, councilId, councilSchoolId, status: "INVITED", invitedAt: now, requiredSubmission: true },
          select: { id: true }
        });
        await tx.assessmentSchoolGrade.createMany({
          data: gradeIds.map((assessmentGradeId) => ({ assessmentSchoolId: participation.id, assessmentId, assessmentGradeId })),
          skipDuplicates: true
        });
      }
      await tx.auditEvent.create({
        data: { actorUserId: actor.id, scopeType: "COUNCIL", scopeId: councilId, action: "ASSESSMENT_SCHOOLS_ADDED", resourceType: "ASSESSMENT", resourceId: assessmentId, reason: "Participating school and grade eligibility added or updated before assessment opening. No external invitations were sent.", beforeRef: { reInvitedParticipations }, afterRef: { schoolCount: grouped.size, schoolGradePairs: newSelections, reInvitedParticipationIds: reInvitedParticipations.map((item) => item.id) } }
      });
      return "success" as const;
    }, { isolationLevel: "Serializable" });
    if (outcome === "success" || outcome === "no_changes") {
      revalidatePath(`/workspace/councils/${councilId}/assessments/${assessmentId}`);
      return outcome === "no_changes" ? { ok: true, unchanged: true } : { ok: true };
    }
    return { ok: false, code: outcome };
  } catch (caught) {
    if (caught && typeof caught === "object" && "digest" in caught) throw caught;
    const code = caught && typeof caught === "object" ? (caught as { code?: unknown }).code : undefined;
    console.error("Assessment school participation update failed", { code: typeof code === "string" ? code : "UNKNOWN" });
    return { ok: false, code: "save_failed" };
  } finally { await prisma.$disconnect().catch(() => undefined); }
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
