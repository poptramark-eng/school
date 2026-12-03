import { createSupabaseServerClient } from "@/lib/supabase/server";
import { createApplicationPrisma } from "@/lib/db/prisma";
import { hasPermission, resolveAccessContext } from "@/lib/authz/access";
import { findAccessProfile, toAccessUser } from "@/lib/authz/repository";

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export type CouncilReportCandidate = {
  candidateNumber: string | null;
  learnerName: string;
  schoolName: string;
  gradeLabel: string;
  total: string | null;
  partialRecordedTotal: string | null;
  completenessState: string;
  rank: number | null;
  rankEligible: boolean;
  learningAreas: Array<{ code: string; name: string; markState: string; numericMark: string | null }>;
};

export type CouncilReportAggregate = {
  groupingKey: { scope?: string; gradeId?: string; gradeCode?: string; gradeLabel?: string; schoolId?: string; schoolName?: string; areaId?: string; areaCode?: string; areaName?: string };
  measureCode: string;
  denominator: number | null;
  value: string | null;
};

export type SelectedCouncilReportRun = {
  id: string; status: string; startedAt: Date | null; sourceManifest: Record<string, unknown>;
  snapshotHash: string; populationCount: number;
  candidates: CouncilReportCandidate[];
  aggregates: CouncilReportAggregate[];
  candidateRowsTotal: number;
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
    };

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : {};
}

export async function getCouncilConsolidationWorkspace(
  councilId: string,
  assessmentId: string,
  selectedRunId?: string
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
    if (!context || !hasPermission(context, "council.reports.consolidate")) return { kind: "forbidden" };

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
          id: true, status: true, startedAt: true, sourceManifest: true,
          snapshot: {
            select: {
              snapshotHash: true, populationCount: true,
              candidateRows: { orderBy: { assessmentCandidateId: "asc" }, take: 1000, select: { resultSnapshot: true } },
              aggregates: { orderBy: [{ measureCode: "asc" }], take: 1000, select: { groupingKey: true, measureCode: true, denominator: true, value: true } }
            }
          }
        }
      });
      if (!run?.snapshot) return { kind: "not_found" };
      const candidates = run.snapshot.candidateRows.map((row) => {
        const result = asRecord(row.resultSnapshot);
        const areas = Array.isArray(result.learningAreas) ? result.learningAreas.map((value) => {
          const area = asRecord(value);
          return {
            code: String(area.code ?? ""), name: String(area.name ?? ""),
            markState: String(area.markState ?? "MISSING"),
            numericMark: typeof area.numericMark === "string" ? area.numericMark : null
          };
        }) : [];
        return {
          candidateNumber: typeof result.candidateNumber === "string" ? result.candidateNumber : null,
          learnerName: String(result.learnerName ?? "Unknown candidate"),
          schoolName: String(result.schoolName ?? "Unknown school"),
          gradeLabel: String(result.gradeLabel ?? "Unknown grade"),
          total: typeof result.total === "string" ? result.total : null,
          partialRecordedTotal: typeof result.partialRecordedTotal === "string" ? result.partialRecordedTotal : null,
          completenessState: String(result.completenessState ?? "INCOMPLETE"),
          rank: typeof result.rank === "number" ? result.rank : null,
          rankEligible: result.rankEligible === true,
          learningAreas: areas
        };
      });
      selectedRun = {
        id: run.id, status: run.status, startedAt: run.startedAt,
        sourceManifest: asRecord(run.sourceManifest),
        snapshotHash: run.snapshot.snapshotHash,
        populationCount: run.snapshot.populationCount,
        candidates,
        candidateRowsTotal: run.snapshot.populationCount,
        aggregates: run.snapshot.aggregates.map((aggregate) => ({
          groupingKey: asRecord(aggregate.groupingKey) as CouncilReportAggregate["groupingKey"],
          measureCode: aggregate.measureCode,
          denominator: aggregate.denominator,
          value: aggregate.value?.toString() ?? null
        }))
      };
    }

    return {
      kind: "ready",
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
