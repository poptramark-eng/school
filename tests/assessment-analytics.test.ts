import assert from "node:assert/strict";
import test from "node:test";
import { buildAssessmentAnalytics, type AnalyticsCandidate, type AnalyticsRules } from "../lib/modules/reporting-publication/index.ts";
const rules: AnalyticsRules = {
  scaleMin: 1, scaleMax: 8,
  gradeBands: [
    { code: "EE1", label: "EE1", min: 8, max: 8 }, { code: "EE2", label: "EE2", min: 7, max: 7 },
    { code: "ME1", label: "ME1", min: 6, max: 6 }, { code: "ME2", label: "ME2", min: 5, max: 5 },
    { code: "AE1", label: "AE1", min: 4, max: 4 }, { code: "AE2", label: "AE2", min: 3, max: 3 },
    { code: "BE1", label: "BE1", min: 2, max: 2 }, { code: "BE2", label: "BE2", min: 1, max: 1 }
  ],
  performanceBands: [
    { code: "HIGH", label: "High", min: 6, max: null },
    { code: "UPPER_MID", label: "Upper-Mid", min: 4.5, max: 6, maxExclusive: true },
    { code: "LOWER_MID", label: "Lower-Mid", min: 3, max: 4.5, maxExclusive: true },
    { code: "LOW", label: "Low", min: 1, max: 3, maxExclusive: true }
  ], supportThreshold: 3, cohortBenchmark: 4.5, topN: 2
};
function candidate(id: string, gender: string, scores: number[]): AnalyticsCandidate {
  return { candidateId: id, candidateNumber: id, learnerName: id.toUpperCase(), schoolName: "Test School",
    gradeId: "g8", gradeLabel: "Grade 8", genderCode: gender,
    areas: scores.map((score, index) => ({ id: `a${index}`, code: `A${index}`, name: `Area ${index}`,
      required: true, markState: "RECORDED", numericMark: score })) };
}
test("calculates cohort, subject, gender, distribution, ranking and intervention measures", () => {
  const result = buildAssessmentAnalytics([
    candidate("a", "F", [8, 7]), candidate("b", "M", [6, 6]),
    candidate("c", "F", [4, 5]), candidate("d", "M", [2, 3])
  ], rules);
  assert.equal(result.summary.candidateCount, 4);
  assert.equal(result.summary.eligibleCandidateCount, 4);
  assert.equal(result.summary.meanAverage, 5.125);
  assert.equal(result.summary.medianAverage, 5.25);
  assert.equal(result.summary.populationStandardDeviation, Math.sqrt(3.421875));
  assert.equal(result.summary.atOrAboveBenchmarkCount, 3);
  assert.equal(result.summary.belowSupportThresholdCount, 1);
  assert.equal(result.areaStats.find((area) => area.id === "a0")?.mean, 5);
  assert.deepEqual(result.overallTopPerformers.map((row) => [row.candidateId, row.rank]), [["a", 1], ["b", 2]]);
  assert.equal(result.performanceBands.reduce((sum, band) => sum + band.candidateCount, 0), 4);
});
test("excludes incomplete candidates from cohort averages and rankings; missing is not zero", () => {
  const incomplete = candidate("b", "M", [8, 0]);
  incomplete.areas[1] = { ...incomplete.areas[1], markState: "MISSING", numericMark: null };
  const result = buildAssessmentAnalytics([candidate("a", "F", [6, 6]), incomplete], rules);
  assert.equal(result.summary.eligibleCandidateCount, 1);
  assert.equal(result.summary.incompleteForAverageCount, 1);
  assert.equal(result.candidateAverages[1].average, null);
  assert.equal(result.overallTopPerformers.length, 1);
  assert.equal(result.areaStats.find((area) => area.id === "a1")?.recordedCount, 1);
});
test("counts out-of-scale marks as invalid rather than including them", () => {
  const result = buildAssessmentAnalytics([candidate("a", "F", [9, 6])], rules);
  assert.equal(result.summary.eligibleCandidateCount, 0);
  assert.equal(result.areaStats.find((area) => area.id === "a0")?.invalidCount, 1);
});
test("retains ties at the Top N cutoff", () => {
  const result = buildAssessmentAnalytics([
    candidate("a", "F", [8, 8]), candidate("b", "M", [7, 7]),
    candidate("c", "F", [7, 7]), candidate("d", "M", [6, 6])
  ], rules);
  assert.deepEqual(result.overallTopPerformers.map((row) => [row.candidateId, row.rank]), [["a", 1], ["b", 2], ["c", 2]]);
  assert.deepEqual(result.candidateAverages.map((row) => [row.candidateId, row.rank]), [["a", 1], ["b", 2], ["c", 2], ["d", 4]]);
});

test("returns empty rankings when no candidates are eligible", () => {
  const incomplete = candidate("a", "F", [8, 7]);
  incomplete.areas[0] = { ...incomplete.areas[0], markState: "MISSING", numericMark: null };
  const result = buildAssessmentAnalytics([incomplete], rules);
  assert.equal(result.summary.eligibleCandidateCount, 0);
  assert.deepEqual(result.overallTopPerformers, []);
  assert.deepEqual(result.genderTopPerformers.map((group) => group.entries), [[], []]);
});

test("uses each learning area's configured maximum and refuses incomparable candidate averages", () => {
  const mixed = candidate("a", "F", [80, 7]);
  mixed.areas[0] = { ...mixed.areas[0], maxMark: 100 };
  mixed.areas[1] = { ...mixed.areas[1], maxMark: 8 };
  const result = buildAssessmentAnalytics([mixed], { ...rules, scaleMax: 100, cohortBenchmark: null, supportThreshold: null });
  assert.equal(result.summary.eligibleCandidateCount, 0);
  assert.equal(result.summary.meanAverage, null);
  assert.equal(result.areaStats.find((area) => area.id === "a0")?.recordedCount, 1);
  assert.equal(result.areaStats.find((area) => area.id === "a1")?.recordedCount, 1);
});

test("allows analytics without inventing a benchmark or support threshold", () => {
  const result = buildAssessmentAnalytics([candidate("a", "F", [80, 60])], {
    ...rules, scaleMin: 0, scaleMax: 100, gradeBands: [], performanceBands: [],
    cohortBenchmark: null, supportThreshold: null
  });
  assert.equal(result.summary.eligibleCandidateCount, 1);
  assert.equal(result.summary.atOrAboveBenchmarkCount, null);
  assert.equal(result.summary.belowSupportThresholdCount, null);
  assert.deepEqual(result.supportList, []);
});

test("rejects overlapping grade or performance bands", () => {
  assert.throws(() => buildAssessmentAnalytics([candidate("a", "F", [8, 7])], {
    ...rules,
    performanceBands: [
      { code: "A", label: "A", min: 1, max: 5 },
      { code: "B", label: "B", min: 4, max: 8 }
    ]
  }), /must not overlap/);
});

test("keeps adjacent half-open bands mutually exclusive at their boundary", () => {
  const result = buildAssessmentAnalytics([candidate("a", "F", [6, 6])], {
    ...rules,
    performanceBands: [
      { code: "LOW", label: "Low", min: 1, max: 6, maxExclusive: true },
      { code: "HIGH", label: "High", min: 6, max: 8 }
    ]
  });
  assert.equal(result.performanceBands.find((band) => band.code === "LOW")?.candidateCount, 0);
  assert.equal(result.performanceBands.find((band) => band.code === "HIGH")?.candidateCount, 1);
});
