export type AnalyticsMarkState = "RECORDED" | "MISSING" | "EXEMPT" | "NOT_ASSESSED" | "INVALID";
export type AnalyticsArea = { id: string; code: string; name: string; required: boolean; markState: AnalyticsMarkState; numericMark: number | null; maxMark?: number };
export type AnalyticsCandidate = { candidateId: string; candidateNumber: string | null; learnerName: string; schoolName: string; gradeId: string; gradeLabel: string; genderCode: string | null; areas: AnalyticsArea[] };
export type AnalyticsBand = { code: string; label: string; min: number; max: number | null; maxExclusive?: boolean };
export type AnalyticsRules = {
  scaleMin: number; scaleMax: number; gradeBands: AnalyticsBand[]; performanceBands: AnalyticsBand[];
  supportThreshold: number | null; cohortBenchmark: number | null; topN: number;
};
const mean = (values: number[]) => values.length ? values.reduce((sum, value) => sum + value, 0) / values.length : null;
const median = (values: number[]) => {
  if (!values.length) return null;
  const sorted = [...values].sort((a, b) => a - b), middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
};
const populationSd = (values: number[]) => {
  if (!values.length) return null;
  const average = mean(values)!;
  return Math.sqrt(values.reduce((sum, value) => sum + (value - average) ** 2, 0) / values.length);
};
const genderOf = (value: string | null) => {
  const code = (value ?? "").trim().toUpperCase();
  if (code === "M" || code === "MALE") return "MALE";
  if (code === "F" || code === "FEMALE") return "FEMALE";
  return code === "OTHER" ? "OTHER" : "NOT_RECORDED";
};
const matches = (value: number, band: AnalyticsBand) =>
  value >= band.min && (band.max === null || (band.maxExclusive ? value < band.max : value <= band.max));
function validateRules(rules: AnalyticsRules) {
  if (!Number.isFinite(rules.scaleMin) || !Number.isFinite(rules.scaleMax) || rules.scaleMax <= rules.scaleMin)
    throw new Error("A valid assessment score scale is required.");
  if ((rules.supportThreshold !== null && !Number.isFinite(rules.supportThreshold)) ||
      (rules.cohortBenchmark !== null && !Number.isFinite(rules.cohortBenchmark)) ||
      !Number.isInteger(rules.topN) || rules.topN < 1) throw new Error("Invalid analytical thresholds or Top N value.");
  for (const bands of [rules.gradeBands, rules.performanceBands]) {
    const ordered = [...bands].sort((a, b) => a.min - b.min);
    for (let index = 0; index < ordered.length; index++) {
      const band = ordered[index];
      if (!Number.isFinite(band.min) || band.min < rules.scaleMin || band.min > rules.scaleMax ||
          (band.max !== null && (!Number.isFinite(band.max) || band.max < band.min || band.max > rules.scaleMax)))
        throw new Error("Invalid analytical band boundary.");
      const next = ordered[index + 1];
      if (next && (band.max === null || next.min < band.max ||
          (next.min === band.max && !band.maxExclusive)))
        throw new Error("Analytical bands must not overlap.");
    }
  }
}
function topEntries(rows: CandidateRow[], topN: number) {
  const sorted = rows.filter((row) => row.average !== null)
    .sort((a, b) => b.average! - a.average! || a.learnerName.localeCompare(b.learnerName, "en", { sensitivity: "base" }));
  let rank = 0, previous: number | null = null;
  const ranked = sorted.map((row, index) => {
    if (previous === null || row.average !== previous) rank = index + 1;
    previous = row.average;
    return { ...row, rank };
  });
  const cutoff = ranked[Math.min(topN, ranked.length) - 1]?.average;
  return ranked.filter((row) => cutoff !== undefined && cutoff !== null && row.average! >= cutoff);
}
type CandidateRow = {
  candidateId: string; candidateNumber: string | null; learnerName: string; schoolName: string;
  gradeId: string; gradeLabel: string; gender: string; average: number | null; total: number | null; rank: number | null;
  requiredAreaCount: number; recordedRequiredAreaCount: number;
};
export function buildAssessmentAnalytics(candidates: AnalyticsCandidate[], rules: AnalyticsRules) {
  validateRules(rules);
  const rows: CandidateRow[] = candidates.map((candidate) => {
    const required = candidate.areas.filter((area) => area.required);
    const recorded = required.filter((area) => area.markState === "RECORDED" && area.numericMark !== null &&
      Number.isFinite(area.numericMark) && area.numericMark >= rules.scaleMin && area.numericMark <= (area.maxMark ?? rules.scaleMax));
    // Candidate averages compare like-for-like only when every required area shares a score scale.
    const comparableScale = new Set(required.map((area) => area.maxMark ?? rules.scaleMax)).size === 1;
    // Cohort averages/ranks require every required area to have a valid recorded mark.
    const eligible = required.length > 0 && comparableScale && recorded.length === required.length;
    const total = eligible ? recorded.reduce((sum, area) => sum + area.numericMark!, 0) : null;
    return { candidateId: candidate.candidateId, candidateNumber: candidate.candidateNumber,
      learnerName: candidate.learnerName, schoolName: candidate.schoolName, gradeId: candidate.gradeId,
      gradeLabel: candidate.gradeLabel, gender: genderOf(candidate.genderCode),
      average: eligible ? total! / required.length : null, total, rank: null,
      requiredAreaCount: required.length, recordedRequiredAreaCount: recorded.length };
  });
  const sortedEligible = rows.filter((row) => row.average !== null)
    .sort((a, b) => b.average! - a.average! || a.learnerName.localeCompare(b.learnerName, "en", { sensitivity: "base" }));
  let analyticalRank = 0;
  let previousAverage: number | null = null;
  const rankByCandidate = new Map<string, number>();
  sortedEligible.forEach((row, index) => {
    if (previousAverage === null || row.average !== previousAverage) analyticalRank = index + 1;
    rankByCandidate.set(row.candidateId, analyticalRank);
    previousAverage = row.average;
  });
  const rankedRows = rows.map((row) => ({ ...row, rank: row.average === null ? null : rankByCandidate.get(row.candidateId) ?? null }));
  const eligible = rankedRows.filter((row) => row.average !== null), averages = eligible.map((row) => row.average!);
  const rowsWithRanks = rankedRows;
  const areaGroups = new Map<string, { area: AnalyticsArea; candidates: Array<{ candidate: AnalyticsCandidate; area: AnalyticsArea }> }>();
  for (const candidate of candidates) for (const area of candidate.areas) {
    const group = areaGroups.get(area.id) ?? { area, candidates: [] };
    group.candidates.push({ candidate, area }); areaGroups.set(area.id, group);
  }
  const areaStats = [...areaGroups.values()].map(({ area, candidates: entries }) => {
    const recorded = entries.filter(({ area: item }) => item.markState === "RECORDED" && item.numericMark !== null &&
      Number.isFinite(item.numericMark) && item.numericMark >= rules.scaleMin && item.numericMark <= (item.maxMark ?? rules.scaleMax));
    const values = recorded.map(({ area: item }) => item.numericMark!);
    const countAtBenchmark = rules.cohortBenchmark === null ? null : values.filter((value) => value >= rules.cohortBenchmark!).length;
    const byGender = ["MALE", "FEMALE", "OTHER", "NOT_RECORDED"].map((gender) => {
      const genderValues = recorded.filter(({ candidate }) => genderOf(candidate.genderCode) === gender)
        .map(({ area: item }) => item.numericMark!);
      const count = rules.cohortBenchmark === null ? null : genderValues.filter((value) => value >= rules.cohortBenchmark!).length;
      return { gender, candidateCount: genderValues.length, mean: mean(genderValues), benchmarkCount: count,
        benchmarkPercentage: rules.cohortBenchmark !== null && genderValues.length ? count! / genderValues.length * 100 : null };
    });
    const gradeDistribution = rules.gradeBands.map((band) => {
      const count = values.filter((value) => matches(value, band)).length;
      return { code: band.code, label: band.label, count, percentage: values.length ? count / values.length * 100 : null };
    });
    const topperScore = values.length ? Math.max(...values) : null;
    const toppers = topperScore === null ? [] : recorded.filter(({ area: item }) => item.numericMark === topperScore)
      .map(({ candidate }) => ({ candidateId: candidate.candidateId, candidateNumber: candidate.candidateNumber,
        learnerName: candidate.learnerName, schoolName: candidate.schoolName, score: topperScore }));
    return { id: area.id, code: area.code, name: area.name, mean: mean(values), recordedCount: values.length,
      exemptCount: entries.filter(({ area: item }) => item.markState === "EXEMPT").length,
      notAssessedCount: entries.filter(({ area: item }) => item.markState === "NOT_ASSESSED").length,
      missingCount: entries.filter(({ area: item }) => item.markState === "MISSING").length,
      invalidCount: entries.filter(({ area: item }) => item.markState === "INVALID" ||
        (item.markState === "RECORDED" && (item.numericMark === null || !Number.isFinite(item.numericMark) ||
          item.numericMark < rules.scaleMin || item.numericMark > (item.maxMark ?? rules.scaleMax)))).length,
      benchmarkCount: countAtBenchmark, benchmarkPercentage: rules.cohortBenchmark !== null && values.length ? countAtBenchmark! / values.length * 100 : null,
      byGender, gradeDistribution, topperScore, toppers };
  }).sort((a, b) => a.name.localeCompare(b.name, "en", { numeric: true }));
  const genderSummary = ["MALE", "FEMALE", "OTHER", "NOT_RECORDED"].map((gender) => {
    const group = eligible.filter((row) => row.gender === gender), values = group.map((row) => row.average!);
    return { gender, candidateCount: rowsWithRanks.filter((row) => row.gender === gender).length,
      eligibleCount: group.length, meanAverage: mean(values),
      performanceBands: rules.performanceBands.map((band) => {
        const count = values.filter((value) => matches(value, band)).length;
        return { code: band.code, label: band.label, count, percentage: values.length ? count / values.length * 100 : null };
      }) };
  });
  const performanceBands = rules.performanceBands.map((band) => {
    const group = eligible.filter((row) => matches(row.average!, band));
    return { code: band.code, label: band.label, min: band.min, max: band.max, candidateCount: group.length,
      percentage: eligible.length ? group.length / eligible.length * 100 : null,
      byGender: ["MALE", "FEMALE", "OTHER", "NOT_RECORDED"].map((gender) =>
        ({ gender, candidateCount: group.filter((row) => row.gender === gender).length })) };
  });
  const areaMeans = areaStats.filter((area) => area.mean !== null);
  const strongest = [...areaMeans].sort((a, b) => b.mean! - a.mean!)[0] ?? null;
  const weakest = [...areaMeans].sort((a, b) => a.mean! - b.mean!)[0] ?? null;
  const supportList = rules.supportThreshold === null ? [] : eligible.filter((row) => row.average! < rules.supportThreshold!).sort((a, b) => a.average! - b.average!);
  return {
    summary: { candidateCount: candidates.length, eligibleCandidateCount: eligible.length,
      incompleteForAverageCount: candidates.length - eligible.length, meanAverage: mean(averages),
      medianAverage: median(averages), populationStandardDeviation: populationSd(averages),
      highestAverage: averages.length ? Math.max(...averages) : null, lowestAverage: averages.length ? Math.min(...averages) : null,
      atOrAboveBenchmarkCount: rules.cohortBenchmark === null ? null : averages.filter((value) => value >= rules.cohortBenchmark!).length,
      belowSupportThresholdCount: rules.supportThreshold === null ? null : supportList.length,
      strongestArea: strongest ? { id: strongest.id, name: strongest.name, mean: strongest.mean } : null,
      weakestArea: weakest ? { id: weakest.id, name: weakest.name, mean: weakest.mean } : null },
    areaStats, genderSummary, performanceBands, overallTopPerformers: topEntries(rowsWithRanks, rules.topN),
    genderTopPerformers: ["MALE", "FEMALE"].map((gender) => ({ gender, entries: topEntries(rowsWithRanks.filter((row) => row.gender === gender), rules.topN) })),
    supportList, candidateAverages: rowsWithRanks
  };
}
