import assert from "node:assert/strict";
import test from "node:test";
import { isLearningAreaAssigned, type TeachingAssignmentScope } from "../lib/imports/teacher-scope.ts";

const assignments: TeachingAssignmentScope[] = [
  { assessmentLearningAreaId: "math", schoolStreamId: "stream-a", learningArea: { assessmentGradeId: "grade-6" } },
  { assessmentLearningAreaId: "english", schoolStreamId: null, learningArea: { assessmentGradeId: "grade-6" } }
];

test("allows a teacher's assigned learning area in the assigned stream", () => {
  assert.equal(isLearningAreaAssigned(assignments, "math", "grade-6", "stream-a"), true);
});

test("does not allow a stream-specific assignment in another stream", () => {
  assert.equal(isLearningAreaAssigned(assignments, "math", "grade-6", "stream-b"), false);
});

test("a null stream assignment applies to every stream", () => {
  assert.equal(isLearningAreaAssigned(assignments, "english", "grade-6", "stream-a"), true);
  assert.equal(isLearningAreaAssigned(assignments, "english", "grade-6", "stream-b"), true);
  assert.equal(isLearningAreaAssigned(assignments, "english", "grade-6", null), true);
});

test("an assignment never grants access to another grade or learning area", () => {
  assert.equal(isLearningAreaAssigned(assignments, "math", "grade-7", "stream-a"), false);
  assert.equal(isLearningAreaAssigned(assignments, "science", "grade-6", "stream-a"), false);
});
