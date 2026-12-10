import { createSupabaseServerClient } from "@/lib/supabase/server";
import { createApplicationPrisma } from "@/lib/db/prisma";
import { hasPermission, resolveAccessContext } from "@/lib/authz/access";
import { findAccessProfile, toAccessUser } from "@/lib/authz/repository";
import { calculateCandidateAverage, getReportCandidatePageCount, parseReportCandidatePage, REPORT_CANDIDATE_PAGE_SIZE } from "@/lib/assessments/report-pagination";
import { buildLearningAreaRankings, type LearningAreaRankingCandidate } from "@/lib/assessments/learning-area-rankings";

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export type CouncilReportCandidate = {
  candidateNumber: string | null;
  learnerName: string;
  schoolName: string;
  gradeId: string;
  gradeLabel: string;
  total: string | null;
  partialRecordedTotal: string | null;
  average: string | null;
  analyticsAverage: string | null;
  analyticsEligible: boolean;
  analyticsRank: number | null;
  completenessState: string;
  rank: number | null;
  rankEligible: boolean;
  learningAreas: Array<{ id: string; code: string; name: string; required: boolean; markState: string; numericMark: string | null }>;
};

export type CouncilReportAggregate = {
  groupingKey: { scope?: string; gradeId?: string; gradeCode?: string; gradeLabel?: string; schoolId?: string; schoolName?: string; areaId?: string; areaCode?: string; areaName?: string; genderCode?: string; genderLabel?: string; streamId?: string | null; streamCode?: string | null; streamName?: string; geographyNodeId?: string; geographyCode?: string; geographyName?: string; geographyStatus?: string; regionId?: string; regionName?: string; countyId?: string; countyName?: string; subcountyId?: string; subcountyName?: string; zoneId?: string; zoneCode?: string; zoneName?: string; clusterId?: string; clusterCode?: string; clusterName?: string };
  measureCode: string;
  denominator: number | null;
  value: string | null;
};

export type SelectedCouncilReportRun = {
  id: string; status: string; requestedBy: string; startedAt: Date | null; sourceManifest: Record<string, unknown>;
  approvals: Array<{ id: string; decision: string; reason: string | null; approvedBy: string; approvedAt: Date; sourceManifestHash: string }>;
  narrative: { version: number; content: string; editedAt: Date } | null;
  artifacts: Array<{ id: string; format: string; sha256: string; generatedAt: Date; gradeLabel: string | null }>;
  canReviewSelectedRun: boolean;
  snapshotHash: string; populationCount: number;
  candidates: CouncilReportCandidate[];
  learningAreaRankings: ReturnType<typeof buildLearningAreaRankings>;
  analyticsTopPerformers: Array<{ candidateId: string; candidateNumber: string | null; learnerName: string; schoolName: string; genderCode: string | null; average: number; rank: number }>;
  analyticsAvailable: boolean;
  aggregates: CouncilReportAggregate[];
  gradeOptions: Array<{ id: string; code: string; label: string; candidateCount: number }>;
  selectedGradeId: string | null;
  selectedGradeLabel: string | null;
  candidateRowsTotal: number;
  candidatePage: number;
  candidatePageCount: number;
  candidatePageSize: number;
};

export type CouncilConsolidationWorkspace =
  | { kind: "unauthenticated" }
  | { kind: "profile_missing" }
  | { kind: "forbidden" }
  | { kind: "not_found" }
  | { kind: "unavailable" }
  | {
      kind: "ready";
      council: { id: string; name: string; timezone: string };
      assessment: { id: string; title: string; periodLabel: string; status: string };
      runs: Array<{ id: string; status: string; startedAt: Date | null; populationCount: number | null; snapshotHash: string | null }>;
      selectedRun: SelectedCouncilReportRun | null;
      canConsolidate: boolean;
      canApprove: boolean;
      canPublish: boolean;
      publications: Array<{ id: string; version: number; status: string; publishedBy: string | null; publishedAt: Date | null; supersedesPublicationId: string | null; reportRunId: string; snapshotHash: string; reason: string | null }>;
    };

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : {};
}

export async function getCouncilConsolidationWorkspace(
  councilId: string,
  assessmentId: string,
  selectedRunId?: string,
  requestedCandidatePage = 1,
  requestedGradeId?: string
): Promise<CouncilConsolidationWorkspace> {
  if (!UUID_PATTERN.test(councilId) || !UUID_PATTERN.test(assessmentId)) return { kind: "not_found" };
  if (selectedRunId && !UUID_PATTERN.test(selectedRunId)) return { kind: "not_found" };

  let authUserId: string;
  try {
    const supabase = await createSupabaseServerClient();
    const result = await supabase.auth.getUser();
    if (result.error || !result.data.user) return { kind: "unauthenticated" };
    authUserId = result.data.user.id;
  } catch {
    return { kind: "unavailable" };
  }

  const prisma = createApplicationPrisma();
  try {
    const profile = await findAccessProfile(prisma, authUserId);
    if (!profile) return { kind: "profile_missing" };
    const context = resolveAccessContext(toAccessUser(profile), { type: "COUNCIL", councilId });
    if (!context) return { kind: "forbidden" };
    const canConsolidate = hasPermission(context, "council.reports.consolidate");
    const canApprove = hasPermission(context, "council.reports.approve");
    const canPublish = hasPermission(context, "council.reports.publish");
    if (!canConsolidate && !canApprove && !canPublish) return { kind: "forbidden" };

    const assessment = await prisma.assessment.findFirst({
      where: { id: assessmentId, councilId, council: { status: "ACTIVE" } },
      select: { id: true, title: true, periodLabel: true, status: true, council: { select: { id: true, name: true, timezone: true } } }
    });
    if (!assessment) return { kind: "not_found" };

    const runs = await prisma.reportRun.findMany({
      where: { assessmentId, definition: { is: { reportType: "COUNCIL_CONSOLIDATION" } } },
      orderBy: { startedAt: "desc" },
      take: 10,
      select: { id: true, status: true, startedAt: true, snapshot: { select: { populationCount: true, snapshotHash: true } } }
    });
    const chosenId = selectedRunId ?? runs[0]?.id;
    let selectedRun: SelectedCouncilReportRun | null = null;
    if (chosenId) {
      const run = await prisma.reportRun.findFirst({
        where: { id: chosenId, assessmentId, definition: { is: { reportType: "COUNCIL_CONSOLIDATION" } } },
        select: {
          id: true, status: true, requestedBy: true, startedAt: true, sourceManifest: true,
          publicationApprovals: { orderBy: { approvedAt: "desc" }, select: { id: true, decision: true, reason: true, approvedBy: true, approvedAt: true, sourceManifestHash: true } },
          narratives: { orderBy: { version: "desc" }, take: 1, select: { version: true, content: true, editedAt: true } },
          artifacts: { orderBy: { generatedAt: "desc" }, take: 20, select: { id: true, format: true, sha256: true, generatedAt: true, storageKey: true } },
          snapshot: {
            select: {
              id: true, snapshotHash: true, populationCount: true,
              aggregates: { orderBy: [{ measureCode: "asc" }], take: 5000, select: { groupingKey: true, measureCode: true, denominator: true, value: true } }
            }
          }
        }
      });
      if (!run?.snapshot) return { kind: "not_found" };
      const aggregates: CouncilReportAggregate[] = run.snapshot.aggregates.map((aggregate) => ({
        groupingKey: asRecord(aggregate.groupingKey) as CouncilReportAggregate["groupingKey"],
        measureCode: aggregate.measureCode,
        denominator: aggregate.denominator,
        value: aggregate.value?.toString() ?? null
      }));
      const gradeOptions = aggregates
        .filter((aggregate) => aggregate.groupingKey.scope === "GRADE" && aggregate.measureCode === "candidate_count")
        .map((aggregate) => ({
          id: String(aggregate.groupingKey.gradeId ?? ""),
          code: String(aggregate.groupingKey.gradeCode ?? ""),
          label: String(aggregate.groupingKey.gradeLabel ?? aggregate.groupingKey.gradeCode ?? "Grade"),
          candidateCount: Number(aggregate.value ?? 0)
        }))
        .filter((grade) => UUID_PATTERN.test(grade.id) && Number.isSafeInteger(grade.candidateCount) && grade.candidateCount >= 0)
        .sort((a, b) => a.code.localeCompare(b.code, "en", { numeric: true }));
      const selectedGrade = gradeOptions.find((grade) => grade.id === requestedGradeId) ?? gradeOptions[0] ?? null;
      const candidateRowsTotal = selectedGrade?.candidateCount ?? 0;
      const candidatePageCount = getReportCandidatePageCount(candidateRowsTotal);
      const candidatePage = Math.min(parseReportCandidatePage(requestedCandidatePage), candidatePageCount);
      const rankingRows = selectedGrade ? await prisma.snapshotCandidateResult.findMany({
        where: {
          publishedSnapshotId: run.snapshot.id,
          resultSnapshot: { path: ["gradeId"], equals: selectedGrade.id }
        },
        select: { resultSnapshot: true }
      }) : [];
      const parsedRows = rankingRows.map((row) => {
        const result = asRecord(row.resultSnapshot);
        const areas = Array.isArray(result.learningAreas) ? result.learningAreas.map((value) => {
          const area = asRecord(value);
          return {
            id: String(area.id ?? ""), code: String(area.code ?? ""), name: String(area.name ?? ""),
            required: area.required === true, markState: String(area.markState ?? "MISSING"),
            numericMark: typeof area.numericMark === "string" ? area.numericMark : null
          };
        }) : [];
        return { result, areas };
      });
      const analyticsTopPerformers = parsedRows.map(({ result }) => {
        const analytics = asRecord(result.analytics);
        return {
          candidateId: String(result.candidateId ?? ""),
          candidateNumber: typeof result.candidateNumber === "string" ? result.candidateNumber : null,
          learnerName: String(result.learnerName ?? "Unknown candidate"),
          schoolName: String(result.schoolName ?? "Unknown school"),
          genderCode: typeof result.genderCode === "string" ? result.genderCode : null,
          average: typeof analytics.average === "number" ? analytics.average : Number.NaN,
          rank: typeof analytics.rank === "number" ? analytics.rank : Number.NaN
        };
      }).filter((row) => row.candidateId.length > 0 && Number.isFinite(row.average) &&
        Number.isSafeInteger(row.rank) && row.rank > 0)
        .sort((a, b) => a.rank - b.rank || b.average - a.average ||
          a.learnerName.localeCompare(b.learnerName, "en", { sensitivity: "base" }));
      const rankingCandidates: LearningAreaRankingCandidate[] = parsedRows.map(({ result, areas }) => ({
        candidateId: String(result.candidateId ?? ""),
        candidateNumber: typeof result.candidateNumber === "string" ? result.candidateNumber : null,
        learnerName: String(result.learnerName ?? "Unknown candidate"),
        schoolName: String(result.schoolName ?? "Unknown school"),
        areas: areas.map((area) => ({
          id: area.id, code: area.code, name: area.name, markState: area.markState,
          numericMark: area.numericMark === null ? null : Number(area.numericMark)
        }))
      })).filter((candidate) => candidate.candidateId.length > 0);
      const allCandidates = parsedRows.map(({ result, areas }) => ({
        candidateNumber: typeof result.candidateNumber === "string" ? result.candidateNumber : null,
        learnerName: String(result.learnerName ?? "Unknown candidate"),
        schoolName: String(result.schoolName ?? "Unknown school"),
        gradeId: String(result.gradeId ?? selectedGrade?.id ?? ""),
        gradeLabel: String(result.gradeLabel ?? selectedGrade?.label ?? "Unknown grade"),
        total: typeof result.total === "string" ? result.total : null,
        partialRecordedTotal: typeof result.partialRecordedTotal === "string" ? result.partialRecordedTotal : null,
        average: calculateCandidateAverage(areas),
        analyticsAverage: (() => {
          const analytics = asRecord(result.analytics);
          return analytics.eligible === true && typeof analytics.average === "number" && Number.isFinite(analytics.average)
            ? analytics.average.toFixed(3) : null;
        })(),
        analyticsEligible: asRecord(result.analytics).eligible === true,
        analyticsRank: typeof asRecord(result.analytics).rank === "number" ? asRecord(result.analytics).rank as number : null,
        completenessState: String(result.completenessState ?? "INCOMPLETE"),
        rank: typeof result.rank === "number" ? result.rank : null,
        rankEligible: result.rankEligible === true,
        learningAreas: areas
      })).sort((a, b) =>
        (a.rank ?? Number.MAX_SAFE_INTEGER) - (b.rank ?? Number.MAX_SAFE_INTEGER) ||
        a.learnerName.localeCompare(b.learnerName, "en", { sensitivity: "base" })
      );
      const candidates = allCandidates.slice(
        (candidatePage - 1) * REPORT_CANDIDATE_PAGE_SIZE,
        candidatePage * REPORT_CANDIDATE_PAGE_SIZE
      );
      selectedRun = {
        id: run.id, status: run.status, requestedBy: run.requestedBy, startedAt: run.startedAt,
        sourceManifest: asRecord(run.sourceManifest),
        approvals: run.publicationApprovals,
        narrative: run.narratives[0] ?? null,
        artifacts: run.artifacts.map((artifact) => {
          const scope = artifact.storageKey.split("/")[3] ?? "";
          const gradeLabel = scope && !UUID_PATTERN.test(scope)
            ? scope.replace(/-/g, " ").replace(/\b\w/g, (character) => character.toUpperCase())
            : null;
          return { id: artifact.id, format: artifact.format, sha256: artifact.sha256, generatedAt: artifact.generatedAt, gradeLabel };
        }),
        canReviewSelectedRun: canApprove,
        snapshotHash: run.snapshot.snapshotHash,
        populationCount: run.snapshot.populationCount,
        candidates,
        learningAreaRankings: buildLearningAreaRankings(rankingCandidates),
        analyticsTopPerformers,
        analyticsAvailable: Array.isArray(asRecord(run.sourceManifest).analyticsProfiles),
        aggregates,
        gradeOptions,
        selectedGradeId: selectedGrade?.id ?? null,
        selectedGradeLabel: selectedGrade?.label ?? null,
        candidateRowsTotal,
        candidatePage,
        candidatePageCount,
        candidatePageSize: REPORT_CANDIDATE_PAGE_SIZE
      };
    }

    const allReportRuns = await prisma.reportRun.findMany({
      where: { assessmentId, definition: { is: { reportType: "COUNCIL_CONSOLIDATION" } } },
      select: { snapshot: { select: { id: true } } }
    });
    const snapshotIds = allReportRuns.flatMap((item) => item.snapshot ? [item.snapshot.id] : []);
    const publications = snapshotIds.length ? await prisma.publication.findMany({
      where: { publishedSnapshotId: { in: snapshotIds } },
      orderBy: { version: "desc" },
      select: {
        id: true, version: true, status: true, publishedBy: true, publishedAt: true,
        supersedesPublicationId: true,
        snapshot: { select: { reportRunId: true, snapshotHash: true } }
      }
    }) : [];

    const publicationEvents = publications.length ? await prisma.auditEvent.findMany({
      where: {
        resourceType: "PUBLICATION",
        resourceId: { in: publications.map((item) => item.id) },
        action: { in: ["COUNCIL_REPORT_PUBLISHED", "COUNCIL_REPORT_SUPERSEDED"] }
      },
      orderBy: { occurredAt: "desc" },
      select: { resourceId: true, reason: true, action: true }
    }) : [];
    const publicationReasons = new Map<string, string>();
    for (const event of publicationEvents) {
      if (event.resourceId && !publicationReasons.has(event.resourceId)) publicationReasons.set(event.resourceId, event.reason ?? "");
    }

    return {
      kind: "ready",
      canConsolidate, canApprove, canPublish,
      publications: publications.map((item) => ({
        id: item.id, version: item.version, status: item.status, publishedBy: item.publishedBy,
        publishedAt: item.publishedAt, supersedesPublicationId: item.supersedesPublicationId,
        reportRunId: item.snapshot.reportRunId, snapshotHash: item.snapshot.snapshotHash,
        reason: publicationReasons.get(item.id) || null
      })),
      council: assessment.council,
      assessment: { id: assessment.id, title: assessment.title, periodLabel: assessment.periodLabel, status: assessment.status },
      runs: runs.map((run) => ({
        id: run.id, status: run.status, startedAt: run.startedAt,
        populationCount: run.snapshot?.populationCount ?? null,
        snapshotHash: run.snapshot?.snapshotHash ?? null
      })),
      selectedRun
    };
  } catch (error) {
    const value = error && typeof error === "object" ? error as { name?: unknown; code?: unknown } : {};
    console.error("Council consolidation workspace query failed", {
      name: typeof value.name === "string" ? value.name : "UnknownError",
      code: typeof value.code === "string" ? value.code : undefined
    });
    return { kind: "unavailable" };
  } finally {
    await prisma.$disconnect().catch(() => undefined);
  }
}
