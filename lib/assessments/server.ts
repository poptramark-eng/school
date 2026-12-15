import { createSupabaseServerClient } from "@/lib/supabase/server";
import { createApplicationPrisma } from "@/lib/db/prisma";
import { hasPermission, resolveAccessContext } from "@/lib/authz/access";
import { findAccessProfile, toAccessUser } from "@/lib/authz/repository";
import { getSchoolLearnerPageCount, parseSchoolLearnerPage, SCHOOL_LEARNER_PAGE_SIZE } from "@/lib/schools/learner-pagination";

function rubricSnapshotCriterionCodes(snapshot: unknown): string[] {
  if (!snapshot || typeof snapshot !== "object" || Array.isArray(snapshot)) return [];
  const record = snapshot as Record<string, unknown>;
  const scope = record.scope && typeof record.scope === "object" && !Array.isArray(record.scope)
    ? record.scope as Record<string, unknown>
    : null;
  const scopedCodes = scope?.criterionCodes;
  if (Array.isArray(scopedCodes)) return scopedCodes.filter((code): code is string => typeof code === "string");
  const criteria = record.criteria;
  return Array.isArray(criteria)
    ? criteria.flatMap((criterion) =>
        criterion && typeof criterion === "object" && !Array.isArray(criterion) &&
        typeof (criterion as Record<string, unknown>).code === "string"
          ? [(criterion as Record<string, unknown>).code as string]
          : [])
    : [];
}

export type CouncilAssessmentWorkspace =
  | { kind: "unauthenticated" }
  | { kind: "profile_missing" }
  | { kind: "forbidden" }
  | { kind: "not_found" }
  | { kind: "unavailable" }
  | {
      kind: "ready";
      actorName: string;
      canConfigure: boolean;
      canOpen: boolean;
      canClose: boolean;
      canConsolidate: boolean;
      canApproveReports: boolean;
      canPublishReports: boolean;
      canReviewSubmissions: boolean;
      canImportWorkbooks: boolean;
      council: { id: string; name: string; timezone: string };
      assessment: {
        id: string; title: string; periodLabel: string; status: string;
        startsAt: Date | null; closesAt: Date | null;
        grades: Array<{ id: string; gradeCode: string; gradeLabel: string; areas: Array<{ id: string; code: string; name: string; displayOrder: number; maxMark: string; required: boolean; rubricCatalogue: Array<{
          id: string; curriculumVersion: string; gradeCode: string; learningAreaCode: string; version: number; rightsStatus: string;
          provenance: string; title: string; sourceTitle: string; sourceUrl: string; sourcePage: string | null;
          verifiedAt: Date | null; effectiveFrom: Date | null; effectiveTo: Date | null;
          criteriaCount: number; performanceLevelCount: number; numericBandCount: number;
          criteria: Array<{ code: string; title: string; description: string; strand: string | null; subStrand: string | null; learningOutcome: string | null; displayOrder: number }>;
          performanceLevels: Array<{ code: string; label: string; displayOrder: number }>;
          descriptors: Array<{ criterionCode: string; performanceLevelCode: string; descriptor: string }>;
          numericBands: Array<{ code: string; label: string; lowerBound: string; upperBound: string | null; displayOrder: number }>;
        }>; rubricRightsStatus: string; rubricHistory: Array<{ id: string; version: number; source: string; reason: string | null; createdAt: Date; curriculumTitle: string | null; curriculumVersion: number | null; provenance: string | null; creatorName: string; criterionCodes: string[] }> }> }>;
        participations: Array<{ id: string; councilSchoolId: string; schoolName: string; status: string; geographySnapshotStatus: string | null; geographyMissingLevels: string[]; geographySnapshotIssues: string[]; grades: Array<{ assessmentGradeId: string }>; submission: { id: string; status: string; revisionId: string | null; revisionNumber: number | null; revisionStatus: string | null; submittedAt: Date | null; candidateCount: number; incompleteCandidateCount: number } | null }>;
      };
      schools: Array<{ id: string; schoolName: string; officialCode: string | null }>;
      schoolSearch: string;
      schoolsTotal: number;
      schoolsPage: number;
      schoolsPageCount: number;
      schoolsPageSize: number;
      preservedSchoolGradePairs: Array<{ councilSchoolId: string; assessmentGradeId: string }>;
    };

export async function getCouncilAssessmentWorkspace(councilId: string, assessmentId: string, options: { schoolPage?: unknown; schoolSearch?: unknown } = {}): Promise<CouncilAssessmentWorkspace> {
  let identity;
  try {
    const supabase = await createSupabaseServerClient();
    const result = await supabase.auth.getUser();
    if (result.error || !result.data.user) return { kind: "unauthenticated" };
    identity = result.data.user;
  } catch {
    return { kind: "unavailable" };
  }

  const prisma = createApplicationPrisma();
  try {
    const profile = await findAccessProfile(prisma, identity.id);
    if (!profile) return { kind: "profile_missing" };
    const context = resolveAccessContext(toAccessUser(profile), { type: "COUNCIL", councilId });
    if (!context || !hasPermission(context, "council.workspace.read")) return { kind: "forbidden" };

    const council = await prisma.council.findUnique({
      where: { id: councilId }, select: { id: true, name: true, timezone: true, status: true }
    });
    if (!council) return { kind: "not_found" };
    if (council.status !== "ACTIVE") return { kind: "forbidden" };

    const assessment = await prisma.assessment.findFirst({
      where: { id: assessmentId, councilId },
      select: {
        id: true, title: true, periodLabel: true, status: true, startsAt: true, closesAt: true,
        grades: {
          where: { status: "ACTIVE" }, orderBy: { gradeCode: "asc" },
          select: {
            id: true, gradeCode: true, gradeLabel: true,
            areas: { where: { status: "ACTIVE" }, orderBy: { displayOrder: "asc" },
              select: { id: true, code: true, name: true, displayOrder: true, maxMark: true, required: true,
                rubricVersions: { orderBy: { version: "desc" }, take: 5, select: { id: true, version: true, source: true, reason: true, createdAt: true, definitionSnapshot: true, curriculumRubricVersion: { select: { title: true, version: true, provenance: true } }, creator: { select: { displayName: true } } } }
              }
            }
          }
        },
        participations: {
          select: {
            id: true, councilSchoolId: true, status: true, geographySnapshot: true,
            councilSchool: { select: { school: { select: { name: true } } } },
            grades: { select: { assessmentGradeId: true } },
            submission: {
              select: {
                id: true, status: true,
                currentRevision: { select: { id: true, revisionNumber: true, status: true, submittedAt: true, candidateResults: { select: { completenessState: true } } } }
              }
            }
          }
        }
      }
    });
    if (!assessment) return { kind: "not_found" };

    const rubricPairs = assessment.grades.flatMap((grade) => grade.areas.map((area) => ({ gradeCode: grade.gradeCode, learningAreaCode: area.code })));
    const rubricMetadata = rubricPairs.length ? await prisma.curriculumRubricVersion.findMany({
      where: { verified: true, OR: rubricPairs, AND: [
        { OR: [{ effectiveFrom: null }, { effectiveFrom: { lte: new Date() } }] },
        { OR: [{ effectiveTo: null }, { effectiveTo: { gt: new Date() } }] }
      ] },
      orderBy: [{ gradeCode: "asc" }, { learningAreaCode: "asc" }, { version: "desc" }],
      select: { id: true, gradeCode: true, learningAreaCode: true, version: true,
        rightsReviews: { orderBy: { reviewSequence: "desc" }, take: 1,
          select: { status: true, evidenceReference: true, reviewedAt: true, reviewSequence: true } } }
    }) : [];
    const rightsClearedRubricIds = rubricMetadata.filter((rubric) =>
      ["PERMISSION_GRANTED", "OPEN_LICENSE"].includes(rubric.rightsReviews[0]?.status ?? "NOT_REVIEWED")
    ).map((rubric) => rubric.id);
    const curriculumRubrics = rightsClearedRubricIds.length ? await prisma.curriculumRubricVersion.findMany({
      where: { id: { in: rightsClearedRubricIds } },
      orderBy: [{ gradeCode: "asc" }, { learningAreaCode: "asc" }, { version: "desc" }],
      select: {
        id: true, curriculumVersion: true, gradeCode: true, learningAreaCode: true, version: true,
        provenance: true, title: true, sourceTitle: true, sourceUrl: true, sourcePage: true,
        verifiedAt: true, effectiveFrom: true, effectiveTo: true,
        criteria: { orderBy: { displayOrder: "asc" }, select: { code: true, title: true, description: true, strand: true, subStrand: true, learningOutcome: true, displayOrder: true } },
        performanceLevels: { orderBy: { displayOrder: "asc" }, select: { code: true, label: true, displayOrder: true,
          descriptors: { select: { descriptor: true, criterion: { select: { code: true } } } } } },
        numericBands: { orderBy: { displayOrder: "asc" }, select: { code: true, label: true, lowerBound: true, upperBound: true, displayOrder: true } }
      }
    }) : [];

    const now = new Date();
    const schoolSearch = String(options.schoolSearch ?? "").trim().replace(/\s+/g, " ").slice(0, 100);
    const activeCouncilSchoolWhere = {
      councilId, status: "ACTIVE" as const, school: { status: "ACTIVE" as const },
      AND: [{ OR: [{ startsAt: null }, { startsAt: { lte: now } }] }, { OR: [{ endsAt: null }, { endsAt: { gt: now } }] }]
    };
    const schoolWhere = {
      ...activeCouncilSchoolWhere,
      ...(schoolSearch ? { school: { status: "ACTIVE" as const, OR: [
        { name: { contains: schoolSearch, mode: "insensitive" as const } },
        { officialCode: { contains: schoolSearch, mode: "insensitive" as const } }
      ] } } : {})
    };
    const [schoolsTotal, activeCouncilSchools] = await Promise.all([
      prisma.councilSchool.count({ where: schoolWhere }),
      prisma.councilSchool.findMany({ where: activeCouncilSchoolWhere, select: { id: true } })
    ]);
    const schoolsPageCount = getSchoolLearnerPageCount(schoolsTotal);
    const schoolsPage = Math.min(parseSchoolLearnerPage(options.schoolPage), schoolsPageCount);
    const schools = await prisma.councilSchool.findMany({
      where: schoolWhere,
      orderBy: [{ school: { name: "asc" } }, { id: "asc" }],
      skip: (schoolsPage - 1) * SCHOOL_LEARNER_PAGE_SIZE,
      take: SCHOOL_LEARNER_PAGE_SIZE,
      select: { id: true, school: { select: { name: true, officialCode: true } } }
    });
    const activeCouncilSchoolIds = new Set(activeCouncilSchools.map((item) => item.id));
    const activeAssessmentGradeIds = new Set(assessment.grades.map((grade) => grade.id));
    const preservedSchoolGradePairs = assessment.participations
      .filter((item) => ["INVITED", "ACCEPTED", "ACTIVE"].includes(item.status) && activeCouncilSchoolIds.has(item.councilSchoolId))
      .flatMap((item) => item.grades
        .filter((grade) => activeAssessmentGradeIds.has(grade.assessmentGradeId))
        .map((grade) => ({ councilSchoolId: item.councilSchoolId, assessmentGradeId: grade.assessmentGradeId })));

    return {
      kind: "ready", actorName: profile.displayName,
      canConfigure: hasPermission(context, "council.assessments.configure"),
      canOpen: hasPermission(context, "council.assessments.open"),
      canClose: hasPermission(context, "council.assessments.close"),
      canConsolidate: hasPermission(context, "council.reports.consolidate"),
      canApproveReports: hasPermission(context, "council.reports.approve"),
      canPublishReports: hasPermission(context, "council.reports.publish"),
      canReviewSubmissions: hasPermission(context, "council.assessments.submissions.review"),
      canImportWorkbooks: hasPermission(context, "council.assessments.workbooks.import"),
      council: { id: council.id, name: council.name, timezone: council.timezone },
      assessment: {
        id: assessment.id, title: assessment.title, periodLabel: assessment.periodLabel, status: assessment.status,
        startsAt: assessment.startsAt, closesAt: assessment.closesAt,
        grades: assessment.grades.map((grade) => ({
          id: grade.id, gradeCode: grade.gradeCode, gradeLabel: grade.gradeLabel,
          areas: grade.areas.map((area) => ({ ...area, maxMark: area.maxMark.toString(), rubricCatalogue: curriculumRubrics.filter((rubric) => rubric.gradeCode === grade.gradeCode && rubric.learningAreaCode === area.code).map((rubric) => ({
              id: rubric.id, curriculumVersion: rubric.curriculumVersion, gradeCode: rubric.gradeCode, learningAreaCode: rubric.learningAreaCode,
              version: rubric.version, rightsStatus: rubricMetadata.find((item) => item.id === rubric.id)?.rightsReviews[0]?.status ?? "NOT_REVIEWED", provenance: rubric.provenance, title: rubric.title, sourceTitle: rubric.sourceTitle,
              sourceUrl: rubric.sourceUrl, sourcePage: rubric.sourcePage, verifiedAt: rubric.verifiedAt,
              effectiveFrom: rubric.effectiveFrom, effectiveTo: rubric.effectiveTo,
              criteriaCount: rubric.criteria.length, performanceLevelCount: rubric.performanceLevels.length, numericBandCount: rubric.numericBands.length,
              criteria: rubric.criteria,
              performanceLevels: rubric.performanceLevels.map(({ descriptors: _descriptors, ...level }) => level),
              descriptors: rubric.performanceLevels.flatMap((level) => level.descriptors.map((item) => ({
                criterionCode: item.criterion.code, performanceLevelCode: level.code, descriptor: item.descriptor
              }))),
              numericBands: rubric.numericBands.map((band) => ({
                code: band.code, label: band.label, lowerBound: band.lowerBound.toString(),
                upperBound: band.upperBound?.toString() ?? null, displayOrder: band.displayOrder
              }))
            })), rubricRightsStatus: rubricMetadata.find((rubric) => rubric.gradeCode === grade.gradeCode && rubric.learningAreaCode === area.code)?.rightsReviews[0]?.status ?? "NOT_REVIEWED", rubricHistory: area.rubricVersions.map((item) => ({ id: item.id, version: item.version, source: item.source, reason: item.reason, createdAt: item.createdAt, curriculumTitle: item.curriculumRubricVersion?.title ?? null, curriculumVersion: item.curriculumRubricVersion?.version ?? null, provenance: item.curriculumRubricVersion?.provenance ?? null, creatorName: item.creator.displayName, criterionCodes: rubricSnapshotCriterionCodes(item.definitionSnapshot) })) }))
        })),
        participations: assessment.participations.map((participation) => {
          const snapshot = participation.geographySnapshot && typeof participation.geographySnapshot === "object" && !Array.isArray(participation.geographySnapshot)
            ? participation.geographySnapshot as Record<string, unknown>
            : null;
          const missingLevels = Array.isArray(snapshot?.missingLevels)
            ? snapshot.missingLevels.filter((level): level is string => typeof level === "string")
            : [];
          const issues = Array.isArray(snapshot?.issues)
            ? snapshot.issues.filter((issue): issue is string => typeof issue === "string")
            : [];
          return {
          id: participation.id, councilSchoolId: participation.councilSchoolId,
          schoolName: participation.councilSchool.school.name, status: participation.status,
          geographySnapshotStatus: typeof snapshot?.status === "string" ? snapshot.status : null,
          geographyMissingLevels: missingLevels,
          geographySnapshotIssues: issues,
          grades: participation.grades,
          submission: participation.submission ? {
            id: participation.submission.id, status: participation.submission.status,
            revisionId: participation.submission.currentRevision?.id ?? null,
            revisionNumber: participation.submission.currentRevision?.revisionNumber ?? null,
            revisionStatus: participation.submission.currentRevision?.status ?? null,
            submittedAt: participation.submission.currentRevision?.submittedAt ?? null,
            candidateCount: participation.submission.currentRevision?.candidateResults.length ?? 0,
            incompleteCandidateCount: participation.submission.currentRevision?.candidateResults.filter((item) => item.completenessState !== "COMPLETE").length ?? 0
          } : null
        };
        })
      },
      schools: schools.map((item) => ({ id: item.id, schoolName: item.school.name, officialCode: item.school.officialCode })),
      schoolSearch,
      schoolsTotal,
      schoolsPage,
      schoolsPageCount,
      schoolsPageSize: SCHOOL_LEARNER_PAGE_SIZE,
      preservedSchoolGradePairs
    };
  } catch (error) {
    const value = error && typeof error === "object" ? error as { name?: unknown; code?: unknown } : {};
    console.error("Council assessment workspace query failed", { name: typeof value.name === "string" ? value.name : "UnknownError", code: typeof value.code === "string" ? value.code : undefined });
    return { kind: "unavailable" };
  } finally {
    await prisma.$disconnect().catch(() => undefined);
  }
}