export type SchoolAnalyticsAreaInput = {
  id: string;
  code: string;
  name: string;
  maxMark: number;
  markState: string;
  numericMark: number | null;
};

export type SchoolAnalyticsCandidateInput = {
  total: number | null;
  completenessState: string;
  rankEligible: boolean;
  genderCode: string | null;
  genderCaptured: boolean;
  schoolStream: { id: string; code: string; name: string } | null;
  streamCaptured: boolean;
  areas: SchoolAnalyticsAreaInput[];
};

type PerformanceGroup = {
  label: string;
  candidateCount: number;
  completeCount: number;
  incompleteCount: number;
  meanTotal: number | null;
};

function mean(values: number[]): number | null {
  if (!values.length) return null;
  return Number((values.reduce((sum, value) => sum + value, 0) / values.length).toFixed(3));
}

function performanceGroups(
  candidates: SchoolAnalyticsCandidateInput[],
  keyFor: (candidate: SchoolAnalyticsCandidateInput) => string,
  labelFor: (key: string) => string
): PerformanceGroup[] {
  const groups = new Map<string, SchoolAnalyticsCandidateInput[]>();
  for (const candidate of candidates) {
    const key = keyFor(candidate);
    const group = groups.get(key) ?? [];
    group.push(candidate);
    groups.set(key, group);
  }
  return [...groups.entries()].map(([key, group]) => {
    const totals = group.flatMap((candidate) => candidate.total === null ? [] : [candidate.total]);
    const completeCount = group.filter((candidate) => candidate.completenessState === "COMPLETE").length;
    return {
      label: labelFor(key),
      candidateCount: group.length,
      completeCount,
      incompleteCount: group.length - completeCount,
      meanTotal: mean(totals)
    };
  }).sort((a, b) => a.label.localeCompare(b.label, "en", { numeric: true }));
}

export function buildSchoolGradeAnalytics(
  candidates: SchoolAnalyticsCandidateInput[],
  teacherView: boolean
) {
  const areaMap = new Map<string, {
    id: string; code: string; name: string; meanMark: number | null;
    recordedCount: number; exemptCount: number; notAssessedCount: number;
    missingCount: number; invalidCount: number; maxMark: number;
  }>();
  const areaValues = new Map<string, number[]>();
  for (const candidate of candidates) {
    for (const area of candidate.areas) {
      const current = areaMap.get(area.id) ?? {
        id: area.id, code: area.code, name: area.name, meanMark: null,
        recordedCount: 0, exemptCount: 0, notAssessedCount: 0,
        missingCount: 0, invalidCount: 0, maxMark: area.maxMark
      };
      if (area.markState === "RECORDED" && area.numericMark !== null) {
        current.recordedCount += 1;
        const values = areaValues.get(area.id) ?? [];
        values.push(area.numericMark);
        areaValues.set(area.id, values);
      } else if (area.markState === "EXEMPT") current.exemptCount += 1;
      else if (area.markState === "NOT_ASSESSED") current.notAssessedCount += 1;
      else if (area.markState === "INVALID" || (area.markState === "RECORDED" && area.numericMark === null)) current.invalidCount += 1;
      else current.missingCount += 1;
      areaMap.set(area.id, current);
    }
  }
  for (const [id, area] of areaMap) area.meanMark = mean(areaValues.get(id) ?? []);

  const allGenderCaptured = candidates.length > 0 && candidates.every((candidate) => candidate.genderCaptured);
  const allStreamsCaptured = candidates.length > 0 && candidates.every((candidate) => candidate.streamCaptured);
  const summary = teacherView ? null : {
    candidateCount: candidates.length,
    completeCount: candidates.filter((candidate) => candidate.completenessState === "COMPLETE").length,
    incompleteCount: candidates.filter((candidate) => candidate.completenessState !== "COMPLETE").length,
    rankEligibleCount: candidates.filter((candidate) => candidate.rankEligible).length,
    meanTotal: mean(candidates.flatMap((candidate) => candidate.total === null ? [] : [candidate.total]))
  };

  const genderGroups = !teacherView && allGenderCaptured
    ? performanceGroups(
      candidates,
      (candidate) => {
        const code = (candidate.genderCode ?? "").trim().toUpperCase();
        if (["M", "MALE"].includes(code)) return "MALE";
        if (["F", "FEMALE"].includes(code)) return "FEMALE";
        if (code === "OTHER") return "OTHER";
        return "NOT_RECORDED";
      },
      (key) => ({ MALE: "Male", FEMALE: "Female", OTHER: "Other", NOT_RECORDED: "Not recorded" })[key] ?? "Not recorded"
    )
    : [];

  const streamGroups = !teacherView && allStreamsCaptured
    ? performanceGroups(
      candidates,
      (candidate) => candidate.schoolStream?.id ?? "UNASSIGNED",
      (key) => {
        if (key === "UNASSIGNED") return "Not assigned";
        const stream = candidates.find((candidate) => candidate.schoolStream?.id === key)?.schoolStream;
        return stream ? `${stream.name} (${stream.code})` : "Unknown stream";
      }
    )
    : [];

  return {
    summary,
    areaStats: [...areaMap.values()].sort((a, b) => a.name.localeCompare(b.name, "en", { numeric: true })),
    genderAvailable: !teacherView && allGenderCaptured,
    streamAvailable: !teacherView && allStreamsCaptured,
    genderGroups,
    streamGroups
  };
}
