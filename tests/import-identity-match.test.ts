import assert from "node:assert/strict";
import test from "node:test";
import { normalizeGenderCode, resolveWorkbookIdentity, type WorkbookIdentityCandidate } from "../lib/imports/identity-match.ts";

const candidates: WorkbookIdentityCandidate[] = [
  { learnerId: "learner-1", normalizedIdentifier: "UPI001", displayName: "Amina Wanjiru", genderCode: "G" },
  { learnerId: "learner-2", normalizedIdentifier: "UPI002", displayName: "Brian Otieno", genderCode: "B" },
  { learnerId: "learner-3", normalizedIdentifier: "UPI003", displayName: "Amina Wanjiru", genderCode: "B" }
];

test("prefers an exact learner identifier over name-based matching", () => {
  assert.deepEqual(resolveWorkbookIdentity({
    learnerIdentifier: " upi 002 ", learnerName: "Amina Wanjiru", genderCode: "G"
  }, candidates), { status: "MATCHED", learnerId: "learner-2", method: "IDENTIFIER" });
});

test("matches a unique exact name and gender when the source has no permanent identifier", () => {
  assert.deepEqual(resolveWorkbookIdentity({
    learnerIdentifier: "", learnerName: "  AMINA   WANJIRU ", genderCode: "G"
  }, candidates), { status: "MATCHED", learnerId: "learner-1", method: "NAME_AND_GENDER" });
});

test("matches a unique exact name when no gender column is supplied", () => {
  assert.deepEqual(resolveWorkbookIdentity({
    learnerIdentifier: "", learnerName: "Brian Otieno", genderCode: ""
  }, candidates), { status: "MATCHED", learnerId: "learner-2", method: "NAME" });
});

test("requires manual review when multiple learners share the same name and gender", () => {
  const ambiguousCandidates = [...candidates, {
    learnerId: "learner-4", normalizedIdentifier: "UPI004", displayName: "Amina Wanjiru", genderCode: "G"
  }];
  assert.deepEqual(resolveWorkbookIdentity({
    learnerIdentifier: "", learnerName: "Amina Wanjiru", genderCode: "G"
  }, ambiguousCandidates), { status: "AMBIGUOUS_NAME", learnerId: null, method: null });
});

test("does not guess when the supplied gender conflicts with the only name match", () => {
  assert.deepEqual(resolveWorkbookIdentity({
    learnerIdentifier: "", learnerName: "Brian Otieno", genderCode: "G"
  }, candidates), { status: "NOT_SELECTED", learnerId: null, method: null });
});

test("does not fall back to a name when a supplied identifier is unknown", () => {
  assert.deepEqual(resolveWorkbookIdentity({
    learnerIdentifier: "UNKNOWN-99", learnerName: "Brian Otieno", genderCode: "B"
  }, candidates), { status: "NOT_SELECTED", learnerId: null, method: null });
});

test("requires either a learner identifier or a learner name", () => {
  assert.deepEqual(resolveWorkbookIdentity({
    learnerIdentifier: "", learnerName: " ", genderCode: ""
  }, candidates), { status: "MISSING_IDENTIFIER", learnerId: null, method: null });
});

test("normalizes common gender labels used in school workbooks", () => {
  assert.equal(normalizeGenderCode("B"), "M");
  assert.equal(normalizeGenderCode("Boy"), "M");
  assert.equal(normalizeGenderCode("G"), "F");
  assert.equal(normalizeGenderCode("Female"), "F");
});
