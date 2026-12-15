export type ConsolidationMarkState = "RECORDED" | "MISSING" | "EXEMPT" | "NOT_ASSESSED" | "INVALID";

export type ConsolidationAreaInput = {
  id: string;
  code: string;
  name: string;
  required: boolean;
  maxMark: string;
  markState: ConsolidationMarkState;
  numericMark: string | null;
};

export type ConsolidationCandidateInput = {
  id: string;
  learnerId: string;
  gradeId: string;
  gradeCode: string;
  gradeLabel: string;
  schoolId: string;
  schoolName: string;
  learnerName: string;
  candidateNumber: string | null;
  genderCode?: string | null;
  schoolStream?: { id: string; code: string; name: string } | null;
  geographySnapshot?: Record<string, unknown> | null;
  areas: ConsolidationAreaInput[];
};

export type ConsolidationSnapshotRow = {
  candidateId: string;
  total: string | null;
  completenessState: "COMPLETE" | "INCOMPLETE";
  rankValues: Record<string, unknown>;
  resultSnapshot: Record<string, unknown>;
};

export type ConsolidationAggregate = {
  groupingKey: Record<string, unknown>;
  measureCode: string;
  numerator: string | null;
  denominator: number | null;
  value: string | null;
};

export type ConsolidationSummary = {
  candidateCount: number;
  completeCandidateCount: number;
  incompleteCandidateCount: number;
  rankEligibleCount: number;
  requiredSchoolCount: number;
  acceptedRequiredSchoolCount: number;
  outstandingRequiredSchoolCount: number;
};

function toMilli(value: string | null): number {
  if (value === null) return 0;
  const parsed = Number(value);
  if (!Number.isFinite(parsed)) return 0;
  return Math.round(parsed * 1000);
}

function fromMilli(value: number): string {
  return (value / 1000).toFixed(3);
}

function mean(sum: number, count: number): string | null {
  return count > 0 ? fromMilli(sum / count) : null;
}

type GeographyReportNode = { nodeId: string; code: string; name: string; parentNodeId: string | null };
type ResolvedReportGeography =
  | { status: "COMPLETE"; levels: { REGION: GeographyReportNode; COUNTY: GeographyReportNode; SUBCOUNTY: GeographyReportNode; ZONE: GeographyReportNode; CLUSTER: GeographyReportNode } }
  | { status: "INCOMPLETE" | "UNASSIGNED" | "INVALID" | "LEGACY_UNAVAILABLE" };

function resolveReportGeography(value: Record<string, unknown> | null | undefined): ResolvedReportGeography {
  if (!value || typeof value !== "object") return { status: "LEGACY_UNAVAILABLE" };
  const status = value.status;
  if (status === "INCOMPLETE" || status === "UNASSIGNED" || status === "INVALID") return { status };
  if (status !== "COMPLETE" || value.schemaVersion !== 1) return { status: "INVALID" };
  const rawLevels = value.levels && typeof value.levels === "object" && !Array.isArray(value.levels)
    ? value.levels as Record<string, unknown> : {};
  const levels = {} as Record<"REGION" | "COUNTY" | "SUBCOUNTY" | "ZONE" | "CLUSTER", GeographyReportNode>;
  for (const level of ["REGION", "COUNTY", "SUBCOUNTY", "ZONE", "CLUSTER"] as const) {
    const raw = rawLevels[level];
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) return { status: "INVALID" };
    const node = raw as Record<string, unknown>;
    if (typeof node.nodeId !== "string" || !node.nodeId ||
        typeof node.code !== "string" || !node.code ||
        typeof node.name !== "string" || !node.name ||
        !(typeof node.parentNodeId === "string" || node.parentNodeId === null)) return { status: "INVALID" };
    levels[level] = { nodeId: node.nodeId, code: node.code, name: node.name, parentNodeId: node.parentNodeId };
  }
  if (levels.REGION.parentNodeId !== null ||
      levels.COUNTY.parentNodeId !== levels.REGION.nodeId ||
      levels.SUBCOUNTY.parentNodeId !== levels.COUNTY.nodeId ||
      levels.ZONE.parentNodeId !== levels.SUBCOUNTY.nodeId ||
      levels.CLUSTER.parentNodeId !== levels.ZONE.nodeId) return { status: "INVALID" };
  return { status: "COMPLETE", levels };
}

function addAggregate(
  aggregates: ConsolidationAggregate[],
  groupingKey: Record<string, unknown>,
  measureCode: string,
  numerator: number | null,
  denominator: number | null,
  value: string | null
) {
  aggregates.push({
    groupingKey,
    measureCode,
    numerator: numerator === null ? null : fromMilli(numerator),
    denominator,
    value
  });
}

export function buildConsolidationSnapshot(input: {
  candidates: ConsolidationCandidateInput[];
  requiredSchoolCount: number;
  acceptedRequiredSchoolCount: number;
}): { rows: ConsolidationSnapshotRow[]; aggregates: ConsolidationAggregate[]; summary: ConsolidationSummary } {
  const aggregates: ConsolidationAggregate[] = [];
  const prepared = input.candidates.map((candidate) => {
    const required = candidate.areas.filter((area) => area.required);
    const complete = required.length > 0 && required.every((area) =>
      area.markState === "RECORDED" || area.markState === "EXEMPT" || area.markState === "NOT_ASSESSED"
    );
    const rankEligible = required.length > 0 && required.every((area) => area.markState === "RECORDED");
    const totalMilli = candidate.areas.reduce((sum, area) =>
      area.required && area.markState === "RECORDED" ? sum + toMilli(area.numericMark) : sum, 0
    );
    return { candidate, complete, rankEligible, totalMilli };
  });

  const ranks = new Map<string, number>();
  const byGrade = new Map<string, typeof prepared>();
  for (const item of prepared.filter((candidate) => candidate.rankEligible)) {
    const group = byGrade.get(item.candidate.gradeId) ?? [];
    group.push(item);
    byGrade.set(item.candidate.gradeId, group);
  }
  for (const group of byGrade.values()) {
    group.sort((a, b) => b.totalMilli - a.totalMilli || a.candidate.id.localeCompare(b.candidate.id));
    let previous: number | null = null;
    let rank = 0;
    group.forEach((item, index) => {
      if (previous === null || item.totalMilli !== previous) rank = index + 1;
      ranks.set(item.candidate.id, rank);
      previous = item.totalMilli;
    });
  }

  const rows: ConsolidationSnapshotRow[] = prepared.map(({ candidate, complete, rankEligible, totalMilli }) => {
    const rank = ranks.get(candidate.id) ?? null;
    return {
      candidateId: candidate.id,
      total: complete ? fromMilli(totalMilli) : null,
      completenessState: complete ? "COMPLETE" : "INCOMPLETE",
      rankValues: {
        scope: "COUNCIL_GRADE",
        rank,
        eligible: rankEligible,
        eligibilityRule: "ALL_REQUIRED_LEARNING_AREAS_RECORDED"
      },
      resultSnapshot: {
        candidateId: candidate.id,
        candidateNumber: candidate.candidateNumber,
        learnerName: candidate.learnerName,
        genderCode: candidate.genderCode ?? null,
        schoolStream: candidate.schoolStream ?? null,
        schoolId: candidate.schoolId,
        schoolName: candidate.schoolName,
        geographySnapshot: candidate.geographySnapshot ?? null,
        gradeId: candidate.gradeId,
        gradeCode: candidate.gradeCode,
        gradeLabel: candidate.gradeLabel,
        total: complete ? fromMilli(totalMilli) : null,
        partialRecordedTotal: complete ? null : fromMilli(totalMilli),
        completenessState: complete ? "COMPLETE" : "INCOMPLETE",
        rank,
        rankEligible,
        learningAreas: candidate.areas.map((area) => ({
          id: area.id,
          code: area.code,
          name: area.name,
          required: area.required,
          maxMark: area.maxMark,
          markState: area.markState,
          numericMark: area.markState === "RECORDED" ? area.numericMark : null
        }))
      }
    };
  });

  const gradeGroups = new Map<string, typeof prepared>();
  for (const item of prepared) {
    const group = gradeGroups.get(item.candidate.gradeId) ?? [];
    group.push(item);
    gradeGroups.set(item.candidate.gradeId, group);
  }

  for (const group of gradeGroups.values()) {
    const first = group[0].candidate;
    const key = { scope: "GRADE", gradeId: first.gradeId, gradeCode: first.gradeCode, gradeLabel: first.gradeLabel };
    const complete = group.filter((item) => item.complete);
    const rankEligible = group.filter((item) => item.rankEligible);
    const totalSum = complete.reduce((sum, item) => sum + item.totalMilli, 0);
    addAggregate(aggregates, key, "candidate_count", null, null, String(group.length));
    addAggregate(aggregates, key, "complete_candidate_count", null, null, String(complete.length));
    addAggregate(aggregates, key, "incomplete_candidate_count", null, null, String(group.length - complete.length));
    addAggregate(aggregates, key, "rank_eligible_count", null, null, String(rankEligible.length));
    addAggregate(aggregates, key, "total_mean", totalSum, complete.length, mean(totalSum, complete.length));
  }

  const schoolGroups = new Map<string, typeof prepared>();
  for (const item of prepared) {
    const key = item.candidate.schoolId + ":" + item.candidate.gradeId;
    const group = schoolGroups.get(key) ?? [];
    group.push(item);
    schoolGroups.set(key, group);
  }
  for (const group of schoolGroups.values()) {
    const first = group[0].candidate;
    const key = { scope: "SCHOOL_GRADE", schoolId: first.schoolId, schoolName: first.schoolName, gradeId: first.gradeId, gradeCode: first.gradeCode, gradeLabel: first.gradeLabel };
    const complete = group.filter((item) => item.complete);
    const totalSum = complete.reduce((sum, item) => sum + item.totalMilli, 0);
    addAggregate(aggregates, key, "candidate_count", null, null, String(group.length));
    addAggregate(aggregates, key, "complete_candidate_count", null, null, String(complete.length));
    addAggregate(aggregates, key, "incomplete_candidate_count", null, null, String(group.length - complete.length));
    addAggregate(aggregates, key, "total_mean", totalSum, complete.length, mean(totalSum, complete.length));
  }

  const geographicGroups = new Map<string, {
    scope: "ZONE_GRADE" | "CLUSTER_GRADE";
    candidate: ConsolidationCandidateInput;
    levels: Extract<ResolvedReportGeography, { status: "COMPLETE" }>["levels"];
    items: typeof prepared;
  }>();
  const unclassifiedGroups = new Map<string, {
    candidate: ConsolidationCandidateInput;
    status: Extract<ResolvedReportGeography, { status: "INCOMPLETE" | "UNASSIGNED" | "INVALID" | "LEGACY_UNAVAILABLE" }>["status"];
    items: typeof prepared;
  }>();
  for (const item of prepared) {
    const geography = resolveReportGeography(item.candidate.geographySnapshot);
    if (geography.status !== "COMPLETE") {
      const key = item.candidate.gradeId + ":" + geography.status;
      const group = unclassifiedGroups.get(key) ?? { candidate: item.candidate, status: geography.status, items: [] };
      group.items.push(item);
      unclassifiedGroups.set(key, group);
      continue;
    }
    for (const scope of ["ZONE_GRADE", "CLUSTER_GRADE"] as const) {
      const node = geography.levels[scope === "ZONE_GRADE" ? "ZONE" : "CLUSTER"];
      const key = scope + ":" + node.nodeId + ":" + item.candidate.gradeId;
      const group = geographicGroups.get(key) ?? { scope, candidate: item.candidate, levels: geography.levels, items: [] };
      group.items.push(item);
      geographicGroups.set(key, group);
    }
  }

  for (const group of geographicGroups.values()) {
    const first = group.candidate;
    const { REGION, COUNTY, SUBCOUNTY, ZONE, CLUSTER } = group.levels;
    const geographicNode = group.scope === "ZONE_GRADE" ? ZONE : CLUSTER;
    const key = {
      scope: group.scope,
      geographyNodeId: geographicNode.nodeId,
      geographyCode: geographicNode.code,
      geographyName: geographicNode.name,
      regionId: REGION.nodeId, regionName: REGION.name,
      countyId: COUNTY.nodeId, countyName: COUNTY.name,
      subcountyId: SUBCOUNTY.nodeId, subcountyName: SUBCOUNTY.name,
      zoneId: ZONE.nodeId, zoneCode: ZONE.code, zoneName: ZONE.name,
      clusterId: CLUSTER.nodeId, clusterCode: CLUSTER.code, clusterName: CLUSTER.name,
      gradeId: first.gradeId, gradeCode: first.gradeCode, gradeLabel: first.gradeLabel
    };
    const complete = group.items.filter((item) => item.complete);
    const rankEligible = group.items.filter((item) => item.rankEligible);
    const totalSum = complete.reduce((sum, item) => sum + item.totalMilli, 0);
    addAggregate(aggregates, key, "candidate_count", null, null, String(group.items.length));
    addAggregate(aggregates, key, "complete_candidate_count", null, null, String(complete.length));
    addAggregate(aggregates, key, "incomplete_candidate_count", null, null, String(group.items.length - complete.length));
    addAggregate(aggregates, key, "rank_eligible_count", null, null, String(rankEligible.length));
    addAggregate(aggregates, key, "total_mean", totalSum, complete.length, mean(totalSum, complete.length));
  }

  for (const group of unclassifiedGroups.values()) {
    const first = group.candidate;
    const key = {
      scope: "GEOGRAPHY_UNCLASSIFIED_GRADE",
      geographyStatus: group.status,
      gradeId: first.gradeId, gradeCode: first.gradeCode, gradeLabel: first.gradeLabel
    };
    const complete = group.items.filter((item) => item.complete);
    addAggregate(aggregates, key, "candidate_count", null, null, String(group.items.length));
    addAggregate(aggregates, key, "complete_candidate_count", null, null, String(complete.length));
    addAggregate(aggregates, key, "incomplete_candidate_count", null, null, String(group.items.length - complete.length));
  }

  const areaGroups = new Map<string, Array<{ area: ConsolidationAreaInput; candidate: ConsolidationCandidateInput }>>();
  for (const item of prepared) {
    for (const area of item.candidate.areas) {
      const key = item.candidate.gradeId + ":" + area.id;
      const group = areaGroups.get(key) ?? [];
      group.push({ area, candidate: item.candidate });
      areaGroups.set(key, group);
    }
  }
  for (const group of areaGroups.values()) {
    const first = group[0];
    const key = { scope: "LEARNING_AREA", gradeId: first.candidate.gradeId, gradeCode: first.candidate.gradeCode, areaId: first.area.id, areaCode: first.area.code, areaName: first.area.name };
    const recorded = group.filter((item) => item.area.markState === "RECORDED");
    const sum = recorded.reduce((total, item) => total + toMilli(item.area.numericMark), 0);
    addAggregate(aggregates, key, "learning_area_mean", sum, recorded.length, mean(sum, recorded.length));
    addAggregate(aggregates, key, "recorded_count", null, null, String(recorded.length));
    addAggregate(aggregates, key, "exempt_count", null, null, String(group.filter((item) => item.area.markState === "EXEMPT").length));
    addAggregate(aggregates, key, "not_assessed_count", null, null, String(group.filter((item) => item.area.markState === "NOT_ASSESSED").length));
    addAggregate(aggregates, key, "missing_count", null, null, String(group.filter((item) => item.area.markState === "MISSING").length));
    addAggregate(aggregates, key, "invalid_count", null, null, String(group.filter((item) => item.area.markState === "INVALID").length));
  }

  // Whole-school gender and stream comparisons are stored per grade in the immutable report.
  const genderGroups = new Map<string, typeof prepared>();
  for (const item of prepared) {
    const code = (item.candidate.genderCode ?? "").trim().toUpperCase();
    const genderKey = code === "M" || code === "MALE" ? "MALE"
      : code === "F" || code === "FEMALE" ? "FEMALE"
      : code === "OTHER" ? "OTHER" : "NOT_RECORDED";
    const key = item.candidate.gradeId + ":" + genderKey;
    const group = genderGroups.get(key) ?? [];
    group.push(item);
    genderGroups.set(key, group);
  }
  for (const group of genderGroups.values()) {
    const first = group[0].candidate;
    const code = (first.genderCode ?? "").trim().toUpperCase();
    const genderKey = code === "M" || code === "MALE" ? "MALE"
      : code === "F" || code === "FEMALE" ? "FEMALE"
      : code === "OTHER" ? "OTHER" : "NOT_RECORDED";
    const genderLabel = ({ MALE: "Male", FEMALE: "Female", OTHER: "Other", NOT_RECORDED: "Not recorded" } as Record<string, string>)[genderKey];
    const key = { scope: "GENDER_GRADE", gradeId: first.gradeId, gradeCode: first.gradeCode, gradeLabel: first.gradeLabel, genderCode: genderKey, genderLabel };
    const complete = group.filter((item) => item.complete);
    const totalSum = complete.reduce((sum, item) => sum + item.totalMilli, 0);
    addAggregate(aggregates, key, "candidate_count", null, null, String(group.length));
    addAggregate(aggregates, key, "total_mean", totalSum, complete.length, mean(totalSum, complete.length));
  }

  const streamGroups = new Map<string, typeof prepared>();
  for (const item of prepared) {
    const stream = item.candidate.schoolStream;
    const streamKey = stream?.id ?? "UNASSIGNED";
    const key = item.candidate.gradeId + ":" + streamKey;
    const group = streamGroups.get(key) ?? [];
    group.push(item);
    streamGroups.set(key, group);
  }
  for (const group of streamGroups.values()) {
    const first = group[0].candidate;
    const stream = first.schoolStream;
    const key = {
      scope: "STREAM_GRADE", gradeId: first.gradeId, gradeCode: first.gradeCode, gradeLabel: first.gradeLabel,
      streamId: stream?.id ?? null, streamCode: stream?.code ?? null,
      streamName: stream?.name ?? "Not assigned"
    };
    const complete = group.filter((item) => item.complete);
    const totalSum = complete.reduce((sum, item) => sum + item.totalMilli, 0);
    addAggregate(aggregates, key, "candidate_count", null, null, String(group.length));
    addAggregate(aggregates, key, "total_mean", totalSum, complete.length, mean(totalSum, complete.length));
  }

  const completeCandidateCount = prepared.filter((item) => item.complete).length;
  const acceptedRequiredSchoolCount = Math.min(input.acceptedRequiredSchoolCount, input.requiredSchoolCount);
  return {
    rows,
    aggregates,
    summary: {
      candidateCount: prepared.length,
      completeCandidateCount,
      incompleteCandidateCount: prepared.length - completeCandidateCount,
      rankEligibleCount: prepared.filter((item) => item.rankEligible).length,
      requiredSchoolCount: input.requiredSchoolCount,
      acceptedRequiredSchoolCount,
      outstandingRequiredSchoolCount: input.requiredSchoolCount - acceptedRequiredSchoolCount
    }
  };
}
