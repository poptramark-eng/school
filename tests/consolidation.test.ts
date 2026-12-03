import assert from "node:assert/strict";
import test from "node:test";
import { buildConsolidationSnapshot, type ConsolidationCandidateInput } from "../lib/assessments/consolidation.ts";

const area = (id: string, markState: "RECORDED" | "MISSING" | "EXEMPT" | "NOT_ASSESSED" | "INVALID", numericMark: string | null, required = true) => ({
  id, code: id, name: id, required, maxMark: "100.000", markState, numericMark
});
const candidate = (id: string, total: string, overrides: Partial<ConsolidationCandidateInput> = {}): ConsolidationCandidateInput => ({
  id, learnerId: "learner-" + id, gradeId: "grade-6", gradeCode: "GRADE_6", gradeLabel: "Grade 6",
  schoolId: "school-1", schoolName: "School One", learnerName: "Learner " + id,
  candidateNumber: null, areas: [area("math", "RECORDED", total)], ...overrides
});

test("builds complete totals and standard competition ranks within grade", () => {
  const result = buildConsolidationSnapshot({
    candidates: [candidate("a", "90"), candidate("b", "90"), candidate("c", "80")],
    requiredSchoolCount: 1, acceptedRequiredSchoolCount: 1
  });
  assert.deepEqual(result.rows.map((row) => row.rankValues.rank), [1, 1, 3]);
  assert.equal(result.rows[0].total, "90.000");
  assert.equal(result.summary.completeCandidateCount, 3);
});

test("keeps zero as a recorded mark and includes it in the mean denominator", () => {
  const result = buildConsolidationSnapshot({
    candidates: [candidate("a", "0"), candidate("b", "20")],
    requiredSchoolCount: 1, acceptedRequiredSchoolCount: 1
  });
  const mean = result.aggregates.find((item) => item.measureCode === "learning_area_mean");
  assert.equal(mean?.numerator, "20.000");
  assert.equal(mean?.denominator, 2);
  assert.equal(mean?.value, "10.000");
});

test("excludes incomplete candidates from complete totals and ranks", () => {
  const result = buildConsolidationSnapshot({
    candidates: [
      candidate("a", "90"),
      candidate("b", "70", { areas: [area("math", "MISSING", null)] })
    ],
    requiredSchoolCount: 1, acceptedRequiredSchoolCount: 1
  });
  assert.equal(result.rows[1].total, null);
  assert.equal(result.rows[1].rankValues.rank, null);
  assert.equal(result.rows[1].resultSnapshot.partialRecordedTotal, "0.000");
  assert.equal(result.summary.incompleteCandidateCount, 1);
});

test("treats exempt and not-assessed as complete states but not rank-eligible", () => {
  const result = buildConsolidationSnapshot({
    candidates: [
      candidate("a", "80"),
      candidate("b", "70", { areas: [area("math", "EXEMPT", null)] }),
      candidate("c", "60", { areas: [area("math", "NOT_ASSESSED", null)] })
    ],
    requiredSchoolCount: 1, acceptedRequiredSchoolCount: 1
  });
  assert.equal(result.summary.completeCandidateCount, 3);
  assert.equal(result.summary.rankEligibleCount, 1);
  assert.equal(result.rows[1].completenessState, "COMPLETE");
  assert.equal(result.rows[1].rankValues.rank, null);
});

test("reports learning-area mark states separately rather than coercing to zero", () => {
  const result = buildConsolidationSnapshot({
    candidates: [
      candidate("a", "0"),
      candidate("b", "0", { areas: [area("math", "EXEMPT", null)] }),
      candidate("c", "0", { areas: [area("math", "NOT_ASSESSED", null)] }),
      candidate("d", "0", { areas: [area("math", "MISSING", null)] }),
      candidate("e", "0", { areas: [area("math", "INVALID", null)] })
    ],
    requiredSchoolCount: 1, acceptedRequiredSchoolCount: 1
  });
  const get = (code: string) => result.aggregates.find((item) => item.measureCode === code)?.value;
  assert.equal(get("recorded_count"), "1");
  assert.equal(get("exempt_count"), "1");
  assert.equal(get("not_assessed_count"), "1");
  assert.equal(get("missing_count"), "1");
  assert.equal(get("invalid_count"), "1");
});

test("labels missing required school coverage in the summary", () => {
  const result = buildConsolidationSnapshot({
    candidates: [candidate("a", "75")],
    requiredSchoolCount: 3, acceptedRequiredSchoolCount: 1
  });
  assert.equal(result.summary.outstandingRequiredSchoolCount, 2);
});

test("excludes optional learning areas from comparable required-area totals", () => {
  const result = buildConsolidationSnapshot({
    candidates: [
      candidate("a", "80", { areas: [area("core", "RECORDED", "80"), area("optional", "RECORDED", "20", false)] }),
      candidate("b", "80", { areas: [area("core", "RECORDED", "80"), area("optional", "MISSING", null, false)] })
    ],
    requiredSchoolCount: 1, acceptedRequiredSchoolCount: 1
  });
  assert.equal(result.rows[0].total, "80.000");
  assert.equal(result.rows[1].total, "80.000");
  assert.deepEqual(result.rows.map((row) => row.rankValues.rank), [1, 1]);
});

test("preserves the assessment-time geography snapshot in each candidate result snapshot", () => {
  const geographySnapshot = {
    schemaVersion: 1,
    status: "COMPLETE",
    levels: {
      REGION: { nodeId: "region-1", name: "Region One" },
      COUNTY: { nodeId: "county-1", name: "County One" },
      SUBCOUNTY: { nodeId: "subcounty-1", name: "Subcounty One" },
      ZONE: { nodeId: "zone-1", name: "Zone One" },
      CLUSTER: { nodeId: "cluster-1", name: "Cluster One" }
    }
  };
  const result = buildConsolidationSnapshot({
    candidates: [candidate("a", "90", { geographySnapshot })],
    requiredSchoolCount: 1,
    acceptedRequiredSchoolCount: 1
  });
  assert.deepEqual(result.rows[0].resultSnapshot.geographySnapshot, geographySnapshot);
});
