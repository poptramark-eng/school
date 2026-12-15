import assert from "node:assert/strict";
import test from "node:test";
import {
  getCandidateCompleteness,
  parseManualResultInput
} from "../lib/modules/assessment-operations/index.ts";

test("parses recorded marks within the configured maximum", () => {
  assert.deepEqual(parseManualResultInput({ markState: "RECORDED", numericMark: "0", maxMark: "100" }), {
    markState: "RECORDED",
    numericMark: "0"
  });
  assert.deepEqual(parseManualResultInput({ markState: "RECORDED", numericMark: "87.125", maxMark: "100" }), {
    markState: "RECORDED",
    numericMark: "87.125"
  });
  assert.deepEqual(parseManualResultInput({ markState: "RECORDED", numericMark: "87.500", maxMark: "100" }), {
    markState: "RECORDED",
    numericMark: "87.5"
  });
});

test("rejects malformed, negative, over-maximum and over-precision recorded marks", () => {
  for (const numericMark of ["", " ", "-1", "100.001", "1.2345", "1e2", "NaN", "Infinity"]) {
    assert.equal(parseManualResultInput({ markState: "RECORDED", numericMark, maxMark: "100" }), null, numericMark);
  }
  assert.equal(parseManualResultInput({ markState: "RECORDED", numericMark: "10", maxMark: "not-a-number" }), null);
});

test("non-recorded mark states clear the numeric mark", () => {
  for (const markState of ["MISSING", "EXEMPT", "NOT_ASSESSED"] as const) {
    assert.deepEqual(parseManualResultInput({ markState, numericMark: "88", maxMark: "100" }), {
      markState,
      numericMark: null
    });
  }
  assert.equal(parseManualResultInput({ markState: "INVALID", numericMark: "", maxMark: "100" }), null);
});

test("candidate completeness distinguishes not-started, incomplete and complete", () => {
  assert.equal(getCandidateCompleteness([]), "NOT_STARTED");
  assert.equal(getCandidateCompleteness(["MISSING", "MISSING"]), "NOT_STARTED");
  assert.equal(getCandidateCompleteness(["RECORDED", "MISSING"]), "INCOMPLETE");
  assert.equal(getCandidateCompleteness(["INVALID"]), "INCOMPLETE");
  assert.equal(getCandidateCompleteness(["RECORDED", "RECORDED"]), "COMPLETE");
  assert.equal(getCandidateCompleteness(["RECORDED", "EXEMPT", "NOT_ASSESSED"]), "COMPLETE");
});
