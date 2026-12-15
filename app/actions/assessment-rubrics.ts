"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { createApplicationPrisma } from "@/lib/db/prisma";
import type { Prisma } from "@/generated/prisma/client";
import { hasPermission, resolveAccessContext } from "@/lib/authz/access";
import { findAccessProfile, toAccessUser } from "@/lib/authz/repository";
import { buildCriterionScopedRubric, hasSameCriterionScope, validateNumericRubricBands, validateRubricDescriptors, type RubricCriterion, type RubricPerformanceLevel, type RubricDescriptor, type RubricNumericBand } from "@/lib/modules/competency-rubrics";

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const CODE_PATTERN = /^[A-Z0-9][A-Z0-9_-]{0,31}$/;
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

function rubricPath(councilId: string, assessmentId: string, query: string): string {
  return `/workspace/councils/${councilId}/assessments/${assessmentId}?${query}`;
}

function formStrings(formData: FormData, key: string): string[] {
  return formData.getAll(key).map((value) => String(value ?? "").trim());
}

function parseRubricDefinition(formData: FormData, maxMark: number) {
  const title = String(formData.get("rubricTitle") ?? "").trim();
  const reason = String(formData.get("reason") ?? "").trim();
  if (title.length < 2 || title.length > 120 || reason.length < 5 || reason.length > 1000) return null;

  const criterionCodes = formStrings(formData, "criterionCode");
  const criterionTitles = formStrings(formData, "criterionTitle");
  const criterionDescriptions = formStrings(formData, "criterionDescription");
  const criterionStrands = formStrings(formData, "criterionStrand");
  const criterionSubStrands = formStrings(formData, "criterionSubStrand");
  const criterionOutcomes = formStrings(formData, "criterionLearningOutcome");
  const criterionLengths = [criterionTitles, criterionDescriptions, criterionStrands, criterionSubStrands, criterionOutcomes];
  if (criterionCodes.length < 1 || criterionCodes.length > 40 || criterionLengths.some((items) => items.length !== criterionCodes.length)) return null;

  const levelCodes = formStrings(formData, "performanceLevelCode");
  const levelLabels = formStrings(formData, "performanceLevelLabel");
  if (levelCodes.length < 1 || levelCodes.length > 12 || levelLabels.length !== levelCodes.length) return null;

  const criteria: RubricCriterion[] = criterionCodes.map((code, index) => ({
    code, title: criterionTitles[index], description: criterionDescriptions[index],
    strand: criterionStrands[index] || null, subStrand: criterionSubStrands[index] || null,
    learningOutcome: criterionOutcomes[index] || null, displayOrder: index + 1
  }));
  const performanceLevels: RubricPerformanceLevel[] = levelCodes.map((code, index) => ({
    code, label: levelLabels[index], displayOrder: index + 1
  }));

  if (criteria.some((item) => !CODE_PATTERN.test(item.code) || item.title.length < 2 || item.title.length > 120 || item.description.length < 3 || item.description.length > 2000) ||
      performanceLevels.some((item) => !CODE_PATTERN.test(item.code) || item.label.length < 2 || item.label.length > 100) ||
      new Set(criteria.map((item) => item.code)).size !== criteria.length ||
      new Set(performanceLevels.map((item) => item.code)).size !== performanceLevels.length) return null;

  const descriptorCriterionCodes = formStrings(formData, "descriptorCriterionCode");
  const descriptorLevelCodes = formStrings(formData, "descriptorPerformanceLevelCode");
  const descriptorTexts = formStrings(formData, "descriptorText");
  if (descriptorCriterionCodes.length !== criteria.length * performanceLevels.length ||
      descriptorLevelCodes.length !== descriptorCriterionCodes.length ||
      descriptorTexts.length !== descriptorCriterionCodes.length) return null;
  const descriptors: RubricDescriptor[] = descriptorCriterionCodes.map((criterionCode, index) => ({
    criterionCode, performanceLevelCode: descriptorLevelCodes[index], descriptor: descriptorTexts[index]
  }));
  const descriptorValidation = validateRubricDescriptors(criteria, performanceLevels, descriptors, true);
  if (!descriptorValidation.valid) return null;

  const bandCodes = formStrings(formData, "numericBandCode");
  const bandLabels = formStrings(formData, "numericBandLabel");
  const bandLowers = formStrings(formData, "numericBandLower");
  const bandUppers = formStrings(formData, "numericBandUpper");
  const bandLengths = [bandLabels, bandLowers, bandUppers];
  if (bandCodes.length > 20 || bandLengths.some((items) => items.length !== bandCodes.length)) return null;
  const numericBands: RubricNumericBand[] = [];
  for (let index = 0; index < bandCodes.length; index += 1) {
    const lowerBound = Number(bandLowers[index]);
    const upperBound = bandUppers[index] === "" ? null : Number(bandUppers[index]);
    if (!CODE_PATTERN.test(bandCodes[index]) || bandLabels[index].length < 1 || bandLabels[index].length > 100 ||
        !Number.isFinite(lowerBound) || (upperBound !== null && !Number.isFinite(upperBound))) return null;
    numericBands.push({ code: bandCodes[index], label: bandLabels[index], lowerBound, upperBound, displayOrder: index + 1 });
  }
  if (numericBands.length && !validateNumericRubricBands(numericBands, { scoreMin: 0, scoreMax: maxMark }).valid) return null;

  return { title, reason, criteria, performanceLevels, descriptors, numericBands };
}

async function getDraftArea(tx: Prisma.TransactionClient, councilId: string, assessmentId: string, areaId: string) {
  const assessment = await tx.assessment.findFirst({
    where: { id: assessmentId, councilId },
    select: { id: true, status: true, grades: { where: { status: "ACTIVE" }, select: { id: true, gradeCode: true } } }
  });
  if (!assessment) return { kind: "not_found" as const };
  if (assessment.status !== "DRAFT") return { kind: "locked" as const };
  const gradeIds = assessment.grades.map((grade) => grade.id);
  const area = await tx.assessmentLearningArea.findFirst({
    where: { id: areaId, assessmentGradeId: { in: gradeIds }, status: "ACTIVE" },
    select: { id: true, code: true, maxMark: true, assessmentGradeId: true }
  });
  if (!area) return { kind: "rubric_area_unavailable" as const };
  const grade = assessment.grades.find((item) => item.id === area.assessmentGradeId);
  if (!grade) return { kind: "rubric_area_unavailable" as const };
  return { kind: "ready" as const, assessment, grade, area };
}

async function findVerifiedCurriculumRubric(tx: Parameters<Parameters<ReturnType<typeof createApplicationPrisma>["$transaction"]>[0]>[0], rubricId: string, gradeCode: string, learningAreaCode: string) {
  const now = new Date();
  return tx.curriculumRubricVersion.findFirst({
    where: {
      id: rubricId, verified: true, gradeCode, learningAreaCode,
      AND: [
        { OR: [{ effectiveFrom: null }, { effectiveFrom: { lte: now } }] },
        { OR: [{ effectiveTo: null }, { effectiveTo: { gt: now } }] }
      ]
    },
    include: {
      criteria: { orderBy: { displayOrder: "asc" } },
      performanceLevels: {
        orderBy: { displayOrder: "asc" },
        include: { descriptors: { include: { criterion: { select: { code: true } } } } }
      },
      numericBands: { orderBy: { displayOrder: "asc" } },
      rightsReviews: { orderBy: [{ reviewedAt: "desc" }, { id: "desc" }], take: 1, select: { status: true, evidenceReference: true, reviewedAt: true } }
    }
  });
}

function hasReusableSourceRights(source: NonNullable<Awaited<ReturnType<typeof findVerifiedCurriculumRubric>>>): boolean {
  const status = source.rightsReviews[0]?.status;
  return status === "PERMISSION_GRANTED" || status === "OPEN_LICENSE";
}

function curriculumSnapshot(source: NonNullable<Awaited<ReturnType<typeof findVerifiedCurriculumRubric>>>, selected: NonNullable<ReturnType<typeof buildCriterionScopedRubric>>) {
  return {
    schemaVersion: 2,
    provenance: source.provenance,
    curriculumVersion: source.curriculumVersion,
    curriculumRubricVersionId: source.id,
    catalogueVersion: source.version,
    gradeCode: source.gradeCode,
    learningAreaCode: source.learningAreaCode,
    title: source.title,
    source: { title: source.sourceTitle, url: source.sourceUrl, page: source.sourcePage, checksum: source.sourceChecksum },
    scope: selected.scope,
    criteria: selected.criteria.map((item) => ({
      code: item.code, title: item.title, description: item.description, strand: item.strand,
      subStrand: item.subStrand, learningOutcome: item.learningOutcome, displayOrder: item.displayOrder
    })),
    performanceLevels: source.performanceLevels.map((item) => ({ code: item.code, label: item.label, displayOrder: item.displayOrder })),
    descriptors: selected.descriptors,
    numericBands: source.numericBands.map((item) => ({
      code: item.code, label: item.label, lowerBound: item.lowerBound.toString(),
      upperBound: item.upperBound?.toString() ?? null, displayOrder: item.displayOrder
    }))
  };
}

export async function selectAssessmentCurriculumRubric(formData: FormData): Promise<void> {
  const councilId = String(formData.get("councilId") ?? "");
  const assessmentId = String(formData.get("assessmentId") ?? "");
  const areaId = String(formData.get("assessmentLearningAreaId") ?? "");
  const rubricId = String(formData.get("curriculumRubricVersionId") ?? "");
  const selectedCriterionCodes = formStrings(formData, "criterionCode");
  if (![councilId, assessmentId, areaId, rubricId].every((id) => UUID_PATTERN.test(id))) redirect("/workspace?error=invalid_rubric");
  const userId = await authenticatedUserId();
  if (!userId) redirect("/login");

  const prisma = createApplicationPrisma();
  try {
    const outcome = await prisma.$transaction(async (tx) => {
      const actor = await findAccessProfile(tx, userId);
      if (!actor || actor.status !== "ACTIVE") return "forbidden" as const;
      const context = resolveAccessContext(toAccessUser(actor), { type: "COUNCIL", councilId });
      if (!context || !hasPermission(context, CONFIGURE_PERMISSION)) return "forbidden" as const;
      const target = await getDraftArea(tx, councilId, assessmentId, areaId);
      if (target.kind !== "ready") return target.kind;
      const source = await findVerifiedCurriculumRubric(tx, rubricId, target.grade.gradeCode, target.area.code);
      if (!source) return "rubric_source_unavailable" as const;
      if (!hasReusableSourceRights(source)) return "rubric_source_rights_unapproved" as const;
      const sourceDescriptors: RubricDescriptor[] = source.performanceLevels.flatMap((level) => level.descriptors.map((item) => ({
        criterionCode: item.criterion.code, performanceLevelCode: level.code, descriptor: item.descriptor
      })));
      const sourceCriteria: RubricCriterion[] = source.criteria.map((item) => ({
        code: item.code, title: item.title, description: item.description, strand: item.strand,
        subStrand: item.subStrand, learningOutcome: item.learningOutcome, displayOrder: item.displayOrder
      }));
      const sourceLevels: RubricPerformanceLevel[] = source.performanceLevels.map((item) => ({
        code: item.code, label: item.label, displayOrder: item.displayOrder
      }));
      const sourceBands: RubricNumericBand[] = source.numericBands.map((item) => ({
        code: item.code, label: item.label, lowerBound: Number(item.lowerBound),
        upperBound: item.upperBound === null ? null : Number(item.upperBound), displayOrder: item.displayOrder
      }));
      if (!validateRubricDescriptors(sourceCriteria, sourceLevels, sourceDescriptors).valid ||
          (sourceBands.length > 0 && !validateNumericRubricBands(sourceBands, { scoreMin: 0, scoreMax: Number(target.area.maxMark) }).valid)) {
        return "rubric_source_invalid" as const;
      }
      const selected = buildCriterionScopedRubric(sourceCriteria, sourceDescriptors, selectedCriterionCodes);
      if (!selected) return "invalid_rubric_scope" as const;
      if (!validateRubricDescriptors(selected.criteria, sourceLevels, selected.descriptors).valid) {
        return "rubric_source_invalid" as const;
      }
      const latest = await tx.assessmentLearningAreaRubricVersion.findFirst({
        where: { assessmentLearningAreaId: areaId }, orderBy: { version: "desc" }, select: { id: true, version: true, source: true, curriculumRubricVersionId: true, definitionSnapshot: true }
      });
      if (latest?.source === "CURRICULUM_DEFAULT" && latest.curriculumRubricVersionId === source.id &&
          hasSameCriterionScope(latest.definitionSnapshot, selected.scope.criterionCodes)) return "already_selected" as const;
      await tx.assessmentLearningAreaRubricVersion.create({
        data: {
          assessmentLearningAreaId: areaId, version: (latest?.version ?? 0) + 1,
          source: "CURRICULUM_DEFAULT", curriculumRubricVersionId: source.id,
          reason: null, definitionSnapshot: curriculumSnapshot(source, selected), createdBy: actor.id
        }
      });
      await tx.auditEvent.create({
        data: {
          actorUserId: actor.id, scopeType: "COUNCIL", scopeId: councilId,
          action: "ASSESSMENT_CURRICULUM_RUBRIC_SELECTED", resourceType: "ASSESSMENT_LEARNING_AREA",
          resourceId: areaId, reason: "Verified curriculum rubric selected for a draft assessment learning area.",
          afterRef: { assessmentId, gradeCode: target.grade.gradeCode, learningAreaCode: target.area.code, curriculumRubricVersionId: source.id, version: (latest?.version ?? 0) + 1, criterionCodes: selected.scope.criterionCodes }
        }
      });
      return "success" as const;
    }, { isolationLevel: "Serializable" });
    if (outcome === "success" || outcome === "already_selected") {
      revalidatePath(`/workspace/councils/${councilId}/assessments/${assessmentId}`);
      redirect(rubricPath(councilId, assessmentId, outcome === "success" ? "saved=rubric" : "saved=rubric_unchanged"));
    }
    redirect(rubricPath(councilId, assessmentId, "error=" + outcome));
  } catch (caught) {
    if (caught && typeof caught === "object" && "digest" in caught) throw caught;
    const code = caught && typeof caught === "object" ? (caught as { code?: unknown }).code : undefined;
    console.error("Curriculum rubric selection failed", { code: typeof code === "string" ? code : "UNKNOWN" });
    redirect(rubricPath(councilId, assessmentId, "error=rubric_save_failed"));
  } finally {
    await prisma.$disconnect().catch(() => undefined);
  }
}

export async function createAssessmentRubricOverride(formData: FormData): Promise<{ ok: true } | { ok: false; code: string }> {
  const councilId = String(formData.get("councilId") ?? "");
  const assessmentId = String(formData.get("assessmentId") ?? "");
  const areaId = String(formData.get("assessmentLearningAreaId") ?? "");
  const baseRubricId = String(formData.get("baseCurriculumRubricVersionId") ?? "");
  if (![councilId, assessmentId, areaId].every((id) => UUID_PATTERN.test(id)) || (baseRubricId && !UUID_PATTERN.test(baseRubricId))) return { ok: false, code: "invalid_rubric" };
  const userId = await authenticatedUserId();
  if (!userId) redirect("/login");

  const prisma = createApplicationPrisma();
  try {
    const outcome = await prisma.$transaction(async (tx) => {
      const actor = await findAccessProfile(tx, userId);
      if (!actor || actor.status !== "ACTIVE") return "forbidden" as const;
      const context = resolveAccessContext(toAccessUser(actor), { type: "COUNCIL", councilId });
      if (!context || !hasPermission(context, CONFIGURE_PERMISSION)) return "forbidden" as const;
      const target = await getDraftArea(tx, councilId, assessmentId, areaId);
      if (target.kind !== "ready") return target.kind;
      const parsed = parseRubricDefinition(formData, Number(target.area.maxMark));
      if (!parsed) return "invalid_rubric_definition" as const;
      const source = baseRubricId
        ? await findVerifiedCurriculumRubric(tx, baseRubricId, target.grade.gradeCode, target.area.code)
        : null;
      if (baseRubricId && !source) return "rubric_source_unavailable" as const;
      if (source && !hasReusableSourceRights(source)) return "rubric_source_rights_unapproved" as const;

      const latest = await tx.assessmentLearningAreaRubricVersion.findFirst({
        where: { assessmentLearningAreaId: areaId }, orderBy: { version: "desc" }, select: { version: true }
      });
      const version = (latest?.version ?? 0) + 1;
      const snapshot = {
        schemaVersion: 1,
        provenance: "COUNCIL_OVERRIDE",
        curriculumVersion: source?.curriculumVersion ?? null,
        gradeCode: target.grade.gradeCode,
        learningAreaCode: target.area.code,
        title: parsed.title,
        source: source ? { title: source.sourceTitle, url: source.sourceUrl, page: source.sourcePage, checksum: source.sourceChecksum } : { title: "Council-defined rubric", url: null, page: null, checksum: null },
        criteria: parsed.criteria,
        performanceLevels: parsed.performanceLevels,
        descriptors: parsed.descriptors,
        numericBands: parsed.numericBands
      };
      await tx.assessmentLearningAreaRubricVersion.create({
        data: {
          assessmentLearningAreaId: areaId, version, source: "ASSESSMENT_OVERRIDE",
          curriculumRubricVersionId: source?.id ?? null, reason: parsed.reason,
          definitionSnapshot: snapshot, createdBy: actor.id
        }
      });
      await tx.auditEvent.create({
        data: {
          actorUserId: actor.id, scopeType: "COUNCIL", scopeId: councilId,
          action: "ASSESSMENT_RUBRIC_OVERRIDDEN", resourceType: "ASSESSMENT_LEARNING_AREA",
          resourceId: areaId, reason: parsed.reason,
          afterRef: { assessmentId, gradeCode: target.grade.gradeCode, learningAreaCode: target.area.code, sourceCurriculumRubricVersionId: source?.id ?? null, version, criterionCount: parsed.criteria.length, performanceLevelCount: parsed.performanceLevels.length, descriptorCount: parsed.descriptors.length, numericBandCount: parsed.numericBands.length }
        }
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
    console.error("Assessment rubric override failed", { code: typeof code === "string" ? code : "UNKNOWN" });
    redirect(rubricPath(councilId, assessmentId, "error=rubric_save_failed"));
  } finally {
    await prisma.$disconnect().catch(() => undefined);
  }
}
