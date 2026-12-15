import { createSupabaseServerClient } from "@/lib/supabase/server";
import { createApplicationPrisma } from "@/lib/db/prisma";
import { hasPermission, resolveAccessContext } from "@/lib/authz/access";
import { findAccessProfile, toAccessUser } from "@/lib/authz/repository";
import { buildSchoolGradeAnalytics, type SchoolAnalyticsCandidateInput } from "@/lib/modules/reporting-publication";
import { buildLearningAreaRankings, type LearningAreaRankingCandidate } from "@/lib/modules/reporting-publication";
import { buildAssessmentAnalytics, type AnalyticsBand, type AnalyticsMarkState } from "@/lib/modules/reporting-publication";

type SnapshotArea = { id: string; code: string; name: string; required: boolean; markState: string; numericMark: number | null; maxMark: number };
type SnapshotRow = { candidateId: string; candidateNumber: string | null; learnerName: string; schoolId: string; gradeId: string; gradeCode: string; gradeLabel: string; total: number | null; completenessState: string; rankEligible: boolean; genderCode: string | null; genderCaptured: boolean; schoolStream: { id: string; code: string; name: string } | null; streamCaptured: boolean; learningAreas: SnapshotArea[] };
type AssessmentAnalytics = ReturnType<typeof buildAssessmentAnalytics>;
type GradeResults = {
  gradeId: string; gradeCode: string; gradeLabel: string;
  areas: Array<{ id: string; code: string; name: string; maxMark: number }>;
  analytics: ReturnType<typeof buildSchoolGradeAnalytics>;
  analyticalAvailable: boolean;
  analyticalSummary: AssessmentAnalytics["summary"] | null;
  performanceBands: AssessmentAnalytics["performanceBands"];
  areaGradeDistributions: Array<{ id: string; code: string; name: string; gradeDistribution: AssessmentAnalytics["areaStats"][number]["gradeDistribution"] }>;
  topPerformers: Array<{ candidateId: string; candidateNumber: string | null; learnerName: string; schoolName: string; genderCode: string | null; average: number; rank: number }>;
  areaRankings: ReturnType<typeof buildLearningAreaRankings>;
  candidates: Array<{ id: string; candidateNumber: string | null; learnerName: string; total: number | null; rank: number | null; marks: Record<string, number | null> }>;
};

function numeric(value: unknown): number | null {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "string" && value.trim() !== "" && Number.isFinite(Number(value))) return Number(value);
  return null;
}
function object(value: unknown): Record<string, unknown> | null {
  return value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : null;
}
function analyticsBands(value: unknown): AnalyticsBand[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((item): AnalyticsBand[] => {
    const band = object(item);
    if (!band || typeof band.code !== "string" || typeof band.label !== "string" ||
        numeric(band.min) === null || (band.max !== null && numeric(band.max) === null)) return [];
    return [{
      code: band.code, label: band.label, min: numeric(band.min)!,
      max: band.max === null ? null : numeric(band.max),
      ...(band.maxExclusive === true ? { maxExclusive: true } : {})
    }];
  });
}

function snapshotRow(value: unknown): SnapshotRow | null {
  const row = object(value);
  if (!row || typeof row.candidateId !== "string" || typeof row.schoolId !== "string" || typeof row.gradeId !== "string" || typeof row.learnerName !== "string") return null;
  const areas = Array.isArray(row.learningAreas) ? row.learningAreas.flatMap((item): SnapshotArea[] => {
    const area = object(item);
    if (!area || typeof area.id !== "string" || typeof area.code !== "string" || typeof area.name !== "string") return [];
    return [{
      id: area.id, code: area.code, name: area.name,
      required: area.required === true,
      markState: typeof area.markState === "string" ? area.markState : "MISSING",
      numericMark: numeric(area.numericMark),
      maxMark: numeric(area.maxMark) ?? 0
    }];
  }) : [];
  return {
    candidateId: row.candidateId,
    candidateNumber: typeof row.candidateNumber === "string" ? row.candidateNumber : null,
    learnerName: row.learnerName, schoolId: row.schoolId, gradeId: row.gradeId,
    gradeCode: typeof row.gradeCode === "string" ? row.gradeCode : "",
    gradeLabel: typeof row.gradeLabel === "string" ? row.gradeLabel : "Grade",
    total: numeric(row.total),
    completenessState: typeof row.completenessState === "string" ? row.completenessState : "INCOMPLETE",
    rankEligible: row.rankEligible === true,
    genderCode: typeof row.genderCode === "string" ? row.genderCode : null,
    genderCaptured: Object.prototype.hasOwnProperty.call(row, "genderCode"),
    schoolStream: (() => {
      const stream = object(row.schoolStream);
      return stream && typeof stream.id === "string" && typeof stream.code === "string" && typeof stream.name === "string"
        ? { id: stream.id, code: stream.code, name: stream.name } : null;
    })(),
    streamCaptured: Object.prototype.hasOwnProperty.call(row, "schoolStream"),
    learningAreas: areas
  };
}

export type SchoolPublishedResults =
  | { kind: "unauthenticated" }
  | { kind: "profile_missing" }
  | { kind: "forbidden" }
  | { kind: "not_found" }
  | { kind: "unavailable" }
  | { kind: "not_published" }
  | { kind: "ready"; schoolName: string; schoolCode: string | null; assessmentTitle: string; periodLabel: string; publishedAt: Date | null; publicationVersion: number; teacherView: boolean; grades: GradeResults[] };

export async function getSchoolPublishedResults(schoolId: string, assessmentId: string): Promise<SchoolPublishedResults> {
  let authUserId: string;
  try {
    const supabase = await createSupabaseServerClient();
    const result = await supabase.auth.getUser();
    if (result.error || !result.data.user) return { kind: "unauthenticated" };
    authUserId = result.data.user.id;
  } catch { return { kind: "unavailable" }; }

  const prisma = createApplicationPrisma();
  try {
    const profile = await findAccessProfile(prisma, authUserId);
    if (!profile) return { kind: "profile_missing" };
    const context = resolveAccessContext(toAccessUser(profile), { type: "SCHOOL", schoolId });
    if (!context || !hasPermission(context, "school.assessments.results.read")) return { kind: "forbidden" };

    const school = await prisma.school.findFirst({ where: { id: schoolId, status: "ACTIVE" }, select: { id: true, name: true, officialCode: true } });
    if (!school) return { kind: "not_found" };
    const participation = await prisma.assessmentSchool.findFirst({
      where: {
        assessmentId, status: { in: ["ACCEPTED", "ACTIVE"] },
        councilSchool: { schoolId, status: "ACTIVE", school: { status: "ACTIVE" } },
        assessment: { council: { status: "ACTIVE" } }
      },
      select: {
        id: true,
        assessment: { select: { title: true, periodLabel: true } }
      }
    });
    if (!participation) return { kind: "not_found" };

    const publication = await prisma.publication.findFirst({
      where: { status: "PUBLISHED", snapshot: { reportRun: { assessmentId } } },
      orderBy: [{ publishedAt: "desc" }, { version: "desc" }],
      select: {
        version: true, publishedAt: true,
        snapshot: { select: {
          candidateRows: { select: { resultSnapshot: true } },
          reportRun: { select: { sourceManifest: true } }
        } }
      }
    });
    if (!publication) return { kind: "not_published" };

    const sourceManifest = object(publication.snapshot.reportRun.sourceManifest) ?? {};
    const analyticsProfiles = Array.isArray(sourceManifest.analyticsProfiles)
      ? sourceManifest.analyticsProfiles.map(object).filter((item): item is Record<string, unknown> => item !== null)
      : [];
    const rows = publication.snapshot.candidateRows.map((item) => snapshotRow(item.resultSnapshot))
      .filter((row): row is SnapshotRow => !!row && row.schoolId === schoolId);
    const candidateIds = rows.map((row) => row.candidateId);
    const schoolAdmin = hasPermission(context, "school.staff.manage");
    // Published snapshots are authoritative for school administrators. Only teacher
    // authorization needs a live candidate lookup to enforce current stream assignments.
    const candidateRecords = !schoolAdmin && candidateIds.length ? await prisma.assessmentCandidate.findMany({
      where: { id: { in: candidateIds }, assessmentSchoolId: participation.id },
      select: { id: true, schoolStreamId: true }
    }) : [];
    const candidateStreams = new Map(candidateRecords.map((item) => [item.id, item.schoolStreamId]));
    const assignments = schoolAdmin ? [] : await prisma.teacherAssignment.findMany({
      where: { membershipId: context.membership.id, status: "ACTIVE", learningArea: { is: { grade: { is: { assessmentId } } } } },
      select: { assessmentLearningAreaId: true, schoolStreamId: true, learningArea: { select: { assessmentGradeId: true } } }
    });

    const byGrade = new Map<string, {
      gradeId: string; gradeCode: string; gradeLabel: string;
      areas: Map<string, { id: string; code: string; name: string; maxMark: number }>;
      candidates: GradeResults["candidates"];
      analyticsCandidates: SchoolAnalyticsCandidateInput[];
      analyticsRows: SnapshotRow[];
      rankingCandidates: LearningAreaRankingCandidate[];
    }>();
    for (const row of rows) {
      let group = byGrade.get(row.gradeId);
      if (!group) {
        group = { gradeId: row.gradeId, gradeCode: row.gradeCode, gradeLabel: row.gradeLabel, areas: new Map(), candidates: [], analyticsCandidates: [], analyticsRows: [], rankingCandidates: [] };
        byGrade.set(row.gradeId, group);
      }
      // Whole-school aggregates use the immutable published cohort for both roles.
      // They expose summary measures, never unassigned learner-level marks.
      group.analyticsCandidates.push({
        total: row.total, completenessState: row.completenessState, rankEligible: row.rankEligible,
        genderCode: row.genderCode, genderCaptured: row.genderCaptured,
        schoolStream: row.schoolStream, streamCaptured: row.streamCaptured,
        areas: row.learningAreas
      });
      group.analyticsRows.push(row);
      const streamId = candidateStreams.get(row.candidateId) ?? null;
      if (!schoolAdmin && !candidateStreams.has(row.candidateId)) continue;
      const visibleAreas = schoolAdmin ? row.learningAreas : row.learningAreas.filter((area) => assignments.some((assignment) =>
        assignment.assessmentLearningAreaId === area.id &&
        assignment.learningArea.assessmentGradeId === row.gradeId &&
        (assignment.schoolStreamId === null || assignment.schoolStreamId === streamId)
      ));
      if (!visibleAreas.length) continue;
      for (const area of visibleAreas) {
        if (!group.areas.has(area.id)) group.areas.set(area.id, { id: area.id, code: area.code, name: area.name, maxMark: area.maxMark });
      }
      const marks = Object.fromEntries(visibleAreas.map((area) => [area.id, area.markState === "RECORDED" ? area.numericMark : null]));
      group.candidates.push({
        id: row.candidateId, candidateNumber: row.candidateNumber, learnerName: row.learnerName,
        total: schoolAdmin ? row.total : null, rank: schoolAdmin && row.rankEligible ? 0 : null, marks
      });
      group.rankingCandidates.push({
        candidateId: row.candidateId, candidateNumber: row.candidateNumber,
        learnerName: row.learnerName, schoolName: school.name,
        areas: visibleAreas.map((area) => ({ id: area.id, code: area.code, name: area.name, markState: area.markState, numericMark: area.numericMark }))
      });
    }
    const grades = [...byGrade.values()].map((group): GradeResults => {
      const analyticsProfile = analyticsProfiles.find((item) => item.gradeId === group.gradeId) ?? null;
      const requiredMaxMarks = group.analyticsRows.flatMap((row) => row.learningAreas
        .filter((area) => area.required).map((area) => area.maxMark));
      const scaleMax = numeric(analyticsProfile?.scaleMax) ?? (requiredMaxMarks.length ? Math.max(...requiredMaxMarks) : 100);
      const scaleMin = numeric(analyticsProfile?.scaleMin) ?? 0;
      const analytical = analyticsProfile && scaleMax > scaleMin
        ? buildAssessmentAnalytics(group.analyticsRows.map((row) => ({
          candidateId: row.candidateId, candidateNumber: row.candidateNumber,
          learnerName: row.learnerName, schoolName: school.name,
          gradeId: row.gradeId, gradeLabel: row.gradeLabel, genderCode: row.genderCode,
          areas: row.learningAreas.map((area) => ({
            id: area.id, code: area.code, name: area.name, required: area.required,
            markState: (["RECORDED", "MISSING", "EXEMPT", "NOT_ASSESSED", "INVALID"].includes(area.markState)
              ? area.markState : "INVALID") as AnalyticsMarkState,
            numericMark: area.numericMark, maxMark: area.maxMark
          }))
        })), {
          scaleMin, scaleMax,
          gradeBands: analyticsBands(analyticsProfile.gradeBands),
          performanceBands: analyticsBands(analyticsProfile.performanceBands),
          cohortBenchmark: numeric(analyticsProfile.benchmark),
          supportThreshold: numeric(analyticsProfile.supportThreshold),
          topN: 10
        })
        : null;
      const ranked = group.candidates.filter((candidate) => candidate.rank !== null)
        .sort((a, b) => (b.total ?? 0) - (a.total ?? 0) || a.learnerName.localeCompare(b.learnerName, "en", { sensitivity: "base" }) || (a.candidateNumber ?? "").localeCompare(b.candidateNumber ?? "", "en", { numeric: true }));
      let previousTotal: number | null = null;
      let currentRank = 0;
      ranked.forEach((candidate, index) => {
        if (previousTotal === null || candidate.total !== previousTotal) currentRank = index + 1;
        candidate.rank = currentRank;
        previousTotal = candidate.total;
      });
      const rankById = new Map(ranked.map((candidate) => [candidate.id, candidate.rank]));
      return {
        gradeId: group.gradeId, gradeCode: group.gradeCode, gradeLabel: group.gradeLabel,
        areas: [...group.areas.values()],
        analytics: buildSchoolGradeAnalytics(group.analyticsCandidates),
        analyticalAvailable: analytical !== null,
        analyticalSummary: analytical?.summary ?? null,
        performanceBands: analytical?.performanceBands ?? [],
        areaGradeDistributions: analytical?.areaStats.map(({ id, code, name, gradeDistribution }) => ({ id, code, name, gradeDistribution })) ?? [],
        topPerformers: schoolAdmin ? (analytical?.candidateAverages
          .filter((row) => row.average !== null && row.rank !== null)
          .map((row) => ({
            candidateId: row.candidateId, candidateNumber: row.candidateNumber,
            learnerName: row.learnerName, schoolName: row.schoolName,
            genderCode: group.analyticsRows.find((candidate) => candidate.candidateId === row.candidateId)?.genderCode ?? null,
            average: row.average!, rank: row.rank!
          }))
          .sort((a, b) => a.rank - b.rank || b.average - a.average ||
            a.learnerName.localeCompare(b.learnerName, "en", { sensitivity: "base" })) ?? []) : [],
        areaRankings: buildLearningAreaRankings(group.rankingCandidates),
        candidates: group.candidates.map((candidate) => ({ ...candidate, rank: rankById.get(candidate.id) ?? null }))
          .sort((a, b) => a.learnerName.localeCompare(b.learnerName))
      };
    }).sort((a,b) => a.gradeCode.localeCompare(b.gradeCode));
    return {
      kind: "ready", schoolName: school.name, schoolCode: school.officialCode, assessmentTitle: participation.assessment.title,
      periodLabel: participation.assessment.periodLabel, publishedAt: publication.publishedAt,
      publicationVersion: publication.version, teacherView: !schoolAdmin, grades
    };
  } catch (error) {
    const value = error && typeof error === "object" ? error as { name?: unknown; code?: unknown } : {};
    console.error("School published results query failed", { name: typeof value.name === "string" ? value.name : "UnknownError", code: typeof value.code === "string" ? value.code : undefined });
    return { kind: "unavailable" };
  } finally { await prisma.$disconnect().catch(() => undefined); }
}
