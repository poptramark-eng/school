import assert from "node:assert/strict";
import test from "node:test";
import {
  MAX_CANDIDATE_SELECTION_BATCH_SIZE,
  validateCandidateSelectionBatchInput,
  validateCandidateSelectionGradeEligibility,
  validateCandidateSelectionEnrolmentEligibility,
  validateCandidateSelectionStreamEligibility,
  validateNoExistingCandidateSelection,
  type CandidateSelection
} from "../lib/modules/assessment-operations/index.ts";

const schoolId = "00000000-0000-4000-8000-000000000001";
const assessmentId = "00000000-0000-4000-8000-000000000002";
const learnerA = "00000000-0000-4000-8000-000000000003";
const learnerB = "00000000-0000-4000-8000-000000000004";
const gradeA = "00000000-0000-4000-8000-000000000005";
const gradeB = "00000000-0000-4000-8000-000000000006";
const streamA = "00000000-0000-4000-8000-000000000007";

const selections: CandidateSelection[] = [
  { learnerId: learnerA, assessmentGradeId: gradeA, schoolStreamId: streamA },
  { learnerId: learnerB, assessmentGradeId: gradeB, schoolStreamId: null }
];

test("candidate selection batch accepts valid unique learner, grade and optional stream choices", () => {
  assert.equal(validateCandidateSelectionBatchInput(schoolId, assessmentId, selections), null);
  assert.equal(MAX_CANDIDATE_SELECTION_BATCH_SIZE, 500);
});

test("candidate selection batch rejects invalid scope IDs, empty batches, duplicates and malformed selections", () => {
  assert.equal(validateCandidateSelectionBatchInput("invalid", assessmentId, selections), "invalid_candidate_batch");
  assert.equal(validateCandidateSelectionBatchInput(schoolId, assessmentId, []), "invalid_candidate_batch");
  assert.equal(validateCandidateSelectionBatchInput(schoolId, assessmentId, [selections[0], selections[0]]), "invalid_candidate_batch");
  assert.equal(validateCandidateSelectionBatchInput(schoolId, assessmentId, [
    { ...selections[0], assessmentGradeId: "not-a-uuid" }
  ]), "invalid_candidate_batch");
  assert.equal(validateCandidateSelectionBatchInput(schoolId, assessmentId, [
    { ...selections[0], schoolStreamId: "not-a-uuid" }
  ]), "invalid_candidate_batch");
});

test("candidate selection batch enforces the 500 learner limit", () => {
  const oversized = Array.from({ length: MAX_CANDIDATE_SELECTION_BATCH_SIZE + 1 }, (_, index) => ({
    learnerId: "00000000-0000-4000-8000-" + String(index + 100).padStart(12, "0"),
    assessmentGradeId: gradeA,
    schoolStreamId: null
  }));
  assert.equal(validateCandidateSelectionBatchInput(schoolId, assessmentId, oversized), "candidate_batch_too_large");
});

test("candidate grades must be permitted by the participation and remain active", () => {
  assert.equal(validateCandidateSelectionGradeEligibility(selections, [gradeA, gradeB], [gradeA, gradeB]), null);
  assert.equal(validateCandidateSelectionGradeEligibility(selections, [gradeA], [gradeA, gradeB]), "grade_unavailable");
  assert.equal(validateCandidateSelectionGradeEligibility(selections, [gradeA, gradeB], [gradeA]), "grade_unavailable");
});

test("every selected learner must have a current active enrolment at the school", () => {
  assert.equal(validateCandidateSelectionEnrolmentEligibility(selections, [learnerA, learnerB]), null);
  assert.equal(validateCandidateSelectionEnrolmentEligibility(selections, [learnerA]), "learner_not_enrolled");
});

test("selected streams must be active while an unstreamed candidate remains valid", () => {
  assert.equal(validateCandidateSelectionStreamEligibility(selections, [streamA]), null);
  assert.equal(validateCandidateSelectionStreamEligibility([selections[1]], []), null);
  assert.equal(validateCandidateSelectionStreamEligibility(selections, []), "stream_unavailable");
});

test("a learner already selected for the participation cannot be added again", () => {
  assert.equal(validateNoExistingCandidateSelection(selections, []), null);
  assert.equal(validateNoExistingCandidateSelection(selections, [learnerB]), "already_selected");
});
