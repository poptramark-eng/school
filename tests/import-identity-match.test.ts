import assert from "node:assert/strict";
import test from "node:test";
import { resolveWorkbookIdentity, type WorkbookIdentityCandidate } from "../lib/modules/intake-imports/index.ts";

const candidates: WorkbookIdentityCandidate[] = [
  { learnerId: "learner-1", normalizedIdentifier: "UPI001", displayName: "Amina Wanjiru" },
  { learnerId: "learner-2", normalizedIdentifier: "UPI002", displayName: "Brian Otieno" },
  { learnerId: "learner-3", normalizedIdentifier: "UPI003", displayName: "Amina Wanjiru" }
];

test("prefers an exact learner identifier over a conflicting name", () => {
  assert.deepEqual(resolveWorkbookIdentity({
    learnerIdentifier: " upi 002 ", learnerName: "Amina Wanjiru"
  }, candidates), { status: "MATCHED", learnerId: "learner-2", method: "IDENTIFIER" });
});

test("matches a unique exact normalized learner name when no identifier is supplied", () => {
  assert.deepEqual(resolveWorkbookIdentity({
    learnerIdentifier: "", learnerName: "  BRIAN   OTIENO "
  }, candidates), { status: "MATCHED", learnerId: "learner-2", method: "NAME" });
});

test("requires manual review when multiple learners share the same name", () => {
  assert.deepEqual(resolveWorkbookIdentity({
    learnerIdentifier: "", learnerName: "Amina Wanjiru"
  }, candidates), { status: "AMBIGUOUS_NAME", learnerId: null, method: null });
});

test("does not fall back to a name when a supplied identifier is unknown", () => {
  assert.deepEqual(resolveWorkbookIdentity({
    learnerIdentifier: "UNKNOWN-99", learnerName: "Brian Otieno"
  }, candidates), { status: "NOT_SELECTED", learnerId: null, method: null });
});

test("requires either a learner identifier or a learner name", () => {
  assert.deepEqual(resolveWorkbookIdentity({
    learnerIdentifier: "", learnerName: " "
  }, candidates), { status: "MISSING_IDENTIFIER", learnerId: null, method: null });
});
