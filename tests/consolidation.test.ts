import assert from "node:assert/strict";
import test from "node:test";
import { buildConsolidationSnapshot, type ConsolidationCandidateInput } from "../lib/modules/reporting-publication/index.ts";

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


function geography(status: string, suffix = "1") {
  const regionId = "region-" + suffix;
  const countyId = "county-" + suffix;
  const subcountyId = "subcounty-" + suffix;
  const zoneId = "zone-" + suffix;
  const clusterId = "cluster-" + suffix;
  return {
    schemaVersion: 1,
    status,
    levels: {
      REGION: { nodeId: regionId, code: "R" + suffix, name: "Region " + suffix, parentNodeId: null },
      COUNTY: { nodeId: countyId, code: "C" + suffix, name: "County " + suffix, parentNodeId: regionId },
      SUBCOUNTY: { nodeId: subcountyId, code: "S" + suffix, name: "Subcounty " + suffix, parentNodeId: countyId },
      ZONE: { nodeId: zoneId, code: "Z" + suffix, name: "Zone " + suffix, parentNodeId: subcountyId },
      CLUSTER: { nodeId: clusterId, code: "CL" + suffix, name: "Cluster " + suffix, parentNodeId: zoneId }
    }
  };
}

test("groups only complete assessment-time snapshots into zone and cluster aggregates", () => {
  const result = buildConsolidationSnapshot({
    candidates: [
      candidate("a", "90", { geographySnapshot: geography("COMPLETE") }),
      candidate("b", "70", { geographySnapshot: geography("COMPLETE") }),
      candidate("c", "80", { geographySnapshot: geography("COMPLETE", "2") }),
      candidate("d", "60", { geographySnapshot: geography("INCOMPLETE") })
    ],
    requiredSchoolCount: 4,
    acceptedRequiredSchoolCount: 4
  });
  const zoneGroups = result.aggregates.filter((item) => item.groupingKey.scope === "ZONE_GRADE" && item.measureCode === "candidate_count");
  const clusterGroups = result.aggregates.filter((item) => item.groupingKey.scope === "CLUSTER_GRADE" && item.measureCode === "candidate_count");
  assert.equal(zoneGroups.length, 2);
  assert.equal(clusterGroups.length, 2);
  const firstZone = zoneGroups.find((item) => item.groupingKey.zoneId === "zone-1");
  assert.equal(firstZone?.value, "2");
  assert.equal(firstZone?.groupingKey.zoneName, "Zone 1");
  assert.equal(result.aggregates.find((item) => item.groupingKey.scope === "ZONE_GRADE" && item.groupingKey.zoneId === "zone-1" && item.measureCode === "total_mean")?.value, "80.000");
  const unclassified = result.aggregates.find((item) => item.groupingKey.scope === "GEOGRAPHY_UNCLASSIFIED_GRADE" && item.groupingKey.geographyStatus === "INCOMPLETE" && item.measureCode === "candidate_count");
  assert.equal(unclassified?.value, "1");
});

test("keeps unassigned, invalid and legacy candidates visible instead of inferring current geography", () => {
  const result = buildConsolidationSnapshot({
    candidates: [
      candidate("a", "90", { geographySnapshot: geography("UNASSIGNED") }),
      candidate("b", "70", { geographySnapshot: geography("INVALID") }),
      candidate("c", "80", { geographySnapshot: null }),
      candidate("d", "60", { geographySnapshot: { schemaVersion: 1, status: "COMPLETE", levels: {} } })
    ],
    requiredSchoolCount: 4,
    acceptedRequiredSchoolCount: 4
  });
  const groups = result.aggregates.filter((item) => item.groupingKey.scope === "GEOGRAPHY_UNCLASSIFIED_GRADE" && item.measureCode === "candidate_count");
  assert.deepEqual(groups.map((item) => item.groupingKey.geographyStatus).sort(), ["INVALID", "LEGACY_UNAVAILABLE", "UNASSIGNED"].sort());
  assert.equal(groups.find((item) => item.groupingKey.geographyStatus === "INVALID")?.value, "2");
  assert.equal(result.aggregates.some((item) => item.groupingKey.scope === "ZONE_GRADE" || item.groupingKey.scope === "CLUSTER_GRADE"), false);
});


test("keeps grades 1–9 as independent cohorts for ranks and learning-area analytics", () => {
  const result = buildConsolidationSnapshot({
    candidates: [
      candidate("g6-a", "90", { gradeId: "grade-6", gradeCode: "GRADE_6", gradeLabel: "Grade 6" }),
      candidate("g6-b", "70", { gradeId: "grade-6", gradeCode: "GRADE_6", gradeLabel: "Grade 6" }),
      candidate("g7-a", "95", { gradeId: "grade-7", gradeCode: "GRADE_7", gradeLabel: "Grade 7" }),
      candidate("g7-b", "60", { gradeId: "grade-7", gradeCode: "GRADE_7", gradeLabel: "Grade 7" })
    ],
    requiredSchoolCount: 1,
    acceptedRequiredSchoolCount: 1
  });
  assert.deepEqual(result.rows.map((row) => row.rankValues.rank), [1, 2, 1, 2]);
  const gradeCount = (gradeId: string) => result.aggregates.find((item) =>
    item.groupingKey.scope === "GRADE" && item.groupingKey.gradeId === gradeId && item.measureCode === "candidate_count")?.value;
  assert.equal(gradeCount("grade-6"), "2");
  assert.equal(gradeCount("grade-7"), "2");
  const mean = (gradeId: string) => result.aggregates.find((item) =>
    item.groupingKey.scope === "LEARNING_AREA" && item.groupingKey.gradeId === gradeId && item.measureCode === "learning_area_mean")?.value;
  assert.equal(mean("grade-6"), "80.000");
  assert.equal(mean("grade-7"), "77.500");
});


test("immutable result snapshots retain gender and school stream dimensions", () => {
  const result = buildConsolidationSnapshot({
    candidates: [{
      id: "candidate-1", learnerId: "learner-1", gradeId: "grade-1",
      gradeCode: "7", gradeLabel: "Grade 7", schoolId: "school-1",
      schoolName: "Test School", learnerName: "Test Learner", candidateNumber: "C-001",
      genderCode: "FEMALE", schoolStream: { id: "stream-1", code: "E", name: "East" },
      areas: [{ id: "area-1", code: "MAT", name: "Mathematics", required: true,
        maxMark: "100", markState: "RECORDED", numericMark: "80" }]
    }],
    requiredSchoolCount: 1,
    acceptedRequiredSchoolCount: 1
  });
  assert.equal(result.rows[0].resultSnapshot.genderCode, "FEMALE");
  assert.deepEqual(result.rows[0].resultSnapshot.schoolStream, { id: "stream-1", code: "E", name: "East" });
});


test("aggregates gender and stream performance independently within each grade", () => {
  const result = buildConsolidationSnapshot({
    candidates: [
      candidate("a", "90", { genderCode: "FEMALE", schoolStream: { id: "east", code: "E", name: "East" } }),
      candidate("b", "70", { genderCode: "MALE", schoolStream: { id: "west", code: "W", name: "West" } }),
      candidate("c", "80", { gradeId: "grade-7", gradeCode: "GRADE_7", gradeLabel: "Grade 7", genderCode: "FEMALE", schoolStream: { id: "east", code: "E", name: "East" } })
    ],
    requiredSchoolCount: 1, acceptedRequiredSchoolCount: 1
  });
  const gender = result.aggregates.find((item) => item.groupingKey.scope === "GENDER_GRADE" && item.groupingKey.gradeId === "grade-6" && item.groupingKey.genderCode === "FEMALE" && item.measureCode === "total_mean");
  const stream = result.aggregates.find((item) => item.groupingKey.scope === "STREAM_GRADE" && item.groupingKey.gradeId === "grade-6" && item.groupingKey.streamId === "east" && item.measureCode === "total_mean");
  const otherGrade = result.aggregates.find((item) => item.groupingKey.scope === "GENDER_GRADE" && item.groupingKey.gradeId === "grade-7" && item.groupingKey.genderCode === "FEMALE" && item.measureCode === "total_mean");
  assert.equal(gender?.value, "90.000");
  assert.equal(stream?.value, "90.000");
  assert.equal(otherGrade?.value, "80.000");
});
