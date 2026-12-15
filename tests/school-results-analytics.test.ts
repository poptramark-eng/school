import assert from "node:assert/strict";
import test from "node:test";
import { buildSchoolGradeAnalytics } from "../lib/modules/reporting-publication/index.ts";

const area = (id: string, markState: string, numericMark: number | null) => ({
  id, code: id.toUpperCase(), name: id, maxMark: 100, markState, numericMark
});

test("school analysis aggregates only the supplied grade's school candidates", () => {
  const analytics = buildSchoolGradeAnalytics([
    {
      total: 150, completenessState: "COMPLETE", rankEligible: true,
      genderCode: "FEMALE", genderCaptured: true,
      schoolStream: { id: "east", code: "E", name: "East" }, streamCaptured: true,
      areas: [area("math", "RECORDED", 80), area("eng", "RECORDED", 70)]
    },
    {
      total: 130, completenessState: "COMPLETE", rankEligible: true,
      genderCode: "MALE", genderCaptured: true,
      schoolStream: { id: "west", code: "W", name: "West" }, streamCaptured: true,
      areas: [area("math", "RECORDED", 65), area("eng", "RECORDED", 65)]
    },
    {
      total: null, completenessState: "INCOMPLETE", rankEligible: false,
      genderCode: null, genderCaptured: true,
      schoolStream: null, streamCaptured: true,
      areas: [area("math", "MISSING", null), area("eng", "EXEMPT", null)]
    }
  ]);

  assert.deepEqual(analytics.summary, {
    candidateCount: 3, completeCount: 2, incompleteCount: 1, rankEligibleCount: 2, meanTotal: 140
  });
  assert.deepEqual(analytics.areaStats.map((item) => [item.id, item.meanMark, item.recordedCount, item.exemptCount, item.missingCount]), [
    ["eng", 67.5, 2, 1, 0],
    ["math", 72.5, 2, 0, 1]
  ]);
  assert.deepEqual(analytics.genderGroups.map((item) => [item.label, item.candidateCount, item.meanTotal]), [
    ["Female", 1, 150], ["Male", 1, 130], ["Not recorded", 1, null]
  ]);
  assert.deepEqual(analytics.streamGroups.map((item) => [item.label, item.candidateCount]), [
    ["East (E)", 1], ["Not assigned", 1], ["West (W)", 1]
  ]);
});

test("teacher analytics are limited to assigned learning-area marks", () => {
  const analytics = buildSchoolGradeAnalytics([{
    total: null, completenessState: "COMPLETE", rankEligible: true,
    genderCode: "FEMALE", genderCaptured: true,
    schoolStream: { id: "east", code: "E", name: "East" }, streamCaptured: true,
    areas: [area("math", "RECORDED", 88)]
  }]);

  assert.deepEqual(analytics.summary, { candidateCount: 1, completeCount: 1, incompleteCount: 0, rankEligibleCount: 1, meanTotal: null });
  assert.equal(analytics.genderAvailable, true);
  assert.equal(analytics.streamAvailable, true);
  assert.deepEqual(analytics.genderGroups.map((item) => [item.label, item.candidateCount]), [["Female", 1]]);
  assert.deepEqual(analytics.streamGroups.map((item) => [item.label, item.candidateCount]), [["East (E)", 1]]);
  assert.deepEqual(analytics.areaStats.map((item) => [item.name, item.meanMark, item.recordedCount]), [["math", 88, 1]]);
});

test("legacy snapshots do not invent gender or stream attributes that were not captured", () => {
  const analytics = buildSchoolGradeAnalytics([{
    total: 100, completenessState: "COMPLETE", rankEligible: true,
    genderCode: null, genderCaptured: false,
    schoolStream: null, streamCaptured: false,
    areas: [area("math", "RECORDED", 100)]
  }]);

  assert.equal(analytics.genderAvailable, false);
  assert.equal(analytics.streamAvailable, false);
  assert.deepEqual(analytics.genderGroups, []);
  assert.deepEqual(analytics.streamGroups, []);
});


test("learning-area rankings sort best to worst and give tied marks the same rank", async () => {
  const { buildLearningAreaRankings } = await import("../lib/modules/reporting-publication/index.ts");
  const rankings = buildLearningAreaRankings([
    { candidateId: "a", candidateNumber: "001", learnerName: "Amina", areas: [{ id: "math", code: "MAT", name: "Mathematics", markState: "RECORDED", numericMark: 95 }] },
    { candidateId: "b", candidateNumber: "002", learnerName: "Brian", areas: [{ id: "math", code: "MAT", name: "Mathematics", markState: "RECORDED", numericMark: 90 }] },
    { candidateId: "c", candidateNumber: "003", learnerName: "Caro", areas: [{ id: "math", code: "MAT", name: "Mathematics", markState: "RECORDED", numericMark: 90 }] },
    { candidateId: "d", candidateNumber: "004", learnerName: "Dina", areas: [{ id: "math", code: "MAT", name: "Mathematics", markState: "MISSING", numericMark: null }] }
  ]);
  assert.deepEqual(rankings[0].entries.map((entry) => [entry.learnerName, entry.score, entry.rank]), [["Amina",95,1],["Brian",90,2],["Caro",90,2]]);
});
