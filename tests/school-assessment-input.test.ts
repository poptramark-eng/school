import assert from "node:assert/strict";
import test from "node:test";
import {
  getCandidateCompleteness,
  normalizeLearnerIdentifier,
  parseManualResultInput,
  parseSchoolLearnerInput
} from "../lib/schools/validation.ts";

test("normalizes learner identifiers without changing the source value", () => {
  assert.equal(normalizeLearnerIdentifier("  ab 12  cd "), "AB12CD");
  assert.deepEqual(
    parseSchoolLearnerInput({ learnerIdentifier: " ab 12 ", displayName: "  Amina   Wanjiru " }),
    { learnerIdentifier: "ab 12", displayName: "Amina Wanjiru" }
  );
});

test("rejects empty and oversized learner identifiers and names", () => {
  assert.equal(parseSchoolLearnerInput({ learnerIdentifier: "  ", displayName: "Amina Wanjiru" }), null);
  assert.equal(parseSchoolLearnerInput({ learnerIdentifier: "A".repeat(65), displayName: "Amina Wanjiru" }), null);
  assert.equal(parseSchoolLearnerInput({ learnerIdentifier: "AB123", displayName: "A" }), null);
});

test("accepts zero and bounded decimal marks", () => {
  assert.deepEqual(parseManualResultInput({ markState: "RECORDED", numericMark: "0", maxMark: "100" }), {
    markState: "RECORDED", numericMark: "0"
  });
  assert.deepEqual(parseManualResultInput({ markState: "RECORDED", numericMark: "87.25", maxMark: "100" }), {
    markState: "RECORDED", numericMark: "87.25"
  });
});

test("keeps missing, exempt and not-assessed distinct from numeric zero", () => {
  for (const markState of ["MISSING", "EXEMPT", "NOT_ASSESSED"]) {
    assert.deepEqual(parseManualResultInput({ markState, numericMark: "", maxMark: "100" }), {
      markState, numericMark: null
    });
  }
  assert.deepEqual(parseManualResultInput({ markState: "MISSING", numericMark: "0", maxMark: "100" }), { markState: "MISSING", numericMark: null });
});

test("rejects malformed, negative, excessive precision and over-maximum marks", () => {
  for (const numericMark of ["-1", "101", "1.2345", "abc", ""]) {
    assert.equal(parseManualResultInput({ markState: "RECORDED", numericMark, maxMark: "100" }), null);
  }
});

test("calculates required-result completeness without converting missing marks to zero", () => {
  assert.equal(getCandidateCompleteness(["MISSING", "MISSING"]), "NOT_STARTED");
  assert.equal(getCandidateCompleteness(["RECORDED", "MISSING"]), "INCOMPLETE");
  assert.equal(getCandidateCompleteness(["RECORDED", "EXEMPT", "NOT_ASSESSED"]), "COMPLETE");
});
