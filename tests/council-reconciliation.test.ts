import assert from "node:assert/strict";
import test from "node:test";
import {
  candidateGradeScopeKey,
  candidateScopeKey,
  classifyDuplicateSourceRow,
  findCrossSchoolIdentityConflictRows
} from "../lib/imports/council-reconciliation.ts";

test("candidate matching keys are scoped by school participation and grade", () => {
  assert.notEqual(candidateScopeKey("school-a", "grade-1", "ABC"), candidateScopeKey("school-b", "grade-1", "ABC"));
  assert.notEqual(candidateScopeKey("school-a", "grade-1", "ABC"), candidateScopeKey("school-a", "grade-2", "ABC"));
  assert.equal(candidateGradeScopeKey("school-a", "grade-1"), "school-a:grade-1");
});

test("identical candidate mark signatures are flagged as duplicate source rows", () => {
  assert.equal(classifyDuplicateSourceRow("RECORDED:72|MISSING:", "RECORDED:72|MISSING:"), "DUPLICATE_SOURCE_ROW");
});

test("different marks for one candidate are flagged as conflicting source rows", () => {
  assert.equal(classifyDuplicateSourceRow("RECORDED:72", "RECORDED:68"), "CONFLICTING_DUPLICATE_ROW");
});

test("the same learner across different schools is a conflict", () => {
  const conflicts = findCrossSchoolIdentityConflictRows([
    { learnerId: "learner-1", participationId: "school-a", rowReference: "0:4" },
    { learnerId: "learner-1", participationId: "school-b", rowReference: "5:8" },
    { learnerId: "learner-2", participationId: "school-a", rowReference: "0:5" }
  ]);
  assert.deepEqual([...conflicts].sort(), ["0:4", "5:8"]);
});

test("repeated learner rows inside one school do not become cross-school conflicts", () => {
  const conflicts = findCrossSchoolIdentityConflictRows([
    { learnerId: "learner-1", participationId: "school-a", rowReference: "0:4" },
    { learnerId: "learner-1", participationId: "school-a", rowReference: "1:7" }
  ]);
  assert.equal(conflicts.size, 0);
});
