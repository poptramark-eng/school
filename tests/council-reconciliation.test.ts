import assert from "node:assert/strict";
import test from "node:test";
import {
  candidateGradeScopeKey,
  candidateScopeKey,
  classifyDuplicateSourceRow,
  findCrossSchoolIdentityConflictRows,
  findDuplicateSourceRowConflicts,
  hasCompleteSheetClassification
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

test("all source rows in an identical duplicate group require explicit review", () => {
  const conflicts = findDuplicateSourceRowConflicts([
    { candidateKey: "school-a:grade-1:L001", markSignature: "RECORDED:72", rowReference: "0:4" },
    { candidateKey: "school-a:grade-1:L001", markSignature: "RECORDED:72", rowReference: "1:4" }
  ]);
  assert.equal(conflicts.size, 2);
  assert.equal(conflicts.get("0:4"), "DUPLICATE_SOURCE_ROW");
  assert.equal(conflicts.get("1:4"), "DUPLICATE_SOURCE_ROW");
});

test("all source rows in a conflicting-mark group require explicit review", () => {
  const conflicts = findDuplicateSourceRowConflicts([
    { candidateKey: "school-a:grade-1:L001", markSignature: "RECORDED:72", rowReference: "0:4" },
    { candidateKey: "school-a:grade-1:L001", markSignature: "RECORDED:68", rowReference: "1:4" },
    { candidateKey: "school-a:grade-1:L001", markSignature: "RECORDED:68", rowReference: "2:4" }
  ]);
  assert.equal(conflicts.size, 3);
  assert.equal(conflicts.get("0:4"), "CONFLICTING_DUPLICATE_ROW");
  assert.equal(conflicts.get("1:4"), "CONFLICTING_DUPLICATE_ROW");
  assert.equal(conflicts.get("2:4"), "CONFLICTING_DUPLICATE_ROW");
});

test("one conflicting mark makes every row in the duplicate group conflicting", () => {
  const conflicts = findDuplicateSourceRowConflicts([
    { candidateKey: "school-a:grade-1:L002", markSignature: "RECORDED:72", rowReference: "0:8" },
    { candidateKey: "school-a:grade-1:L002", markSignature: "RECORDED:68", rowReference: "1:8" },
    { candidateKey: "school-a:grade-1:L002", markSignature: "RECORDED:72", rowReference: "2:8" }
  ]);
  assert.equal(conflicts.get("0:8"), "CONFLICTING_DUPLICATE_ROW");
  assert.equal(conflicts.get("1:8"), "CONFLICTING_DUPLICATE_ROW");
  assert.equal(conflicts.get("2:8"), "CONFLICTING_DUPLICATE_ROW");
});

test("every visible worksheet must be explicitly included or ignored", () => {
  assert.equal(hasCompleteSheetClassification([0, 1, 2], [0, 2], [1]), true);
  assert.equal(hasCompleteSheetClassification([0, 1, 2], [0], [1]), false);
  assert.equal(hasCompleteSheetClassification([0, 1], [0, 1], [1]), false);
  assert.equal(hasCompleteSheetClassification([0, 1], [0, 2], [1]), false);
  assert.equal(hasCompleteSheetClassification([0, 0], [0], []), false);
});

test("same normalized candidate identifier across distinct school learner records is a conflict", () => {
  const conflicts = findCrossSchoolIdentityConflictRows([
    { learnerId: "learner-school-a", identityKey: "L001", participationId: "school-a", rowReference: "0:4" },
    { learnerId: "learner-school-b", identityKey: "L001", participationId: "school-b", rowReference: "5:8" }
  ]);
  assert.deepEqual([...conflicts].sort(), ["0:4", "5:8"]);
});
