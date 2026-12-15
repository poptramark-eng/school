import assert from "node:assert/strict";
import test from "node:test";
import { decideLearnerEnrolment } from "../lib/modules/learner-registry/index.ts";

const effectiveDate = new Date("2026-12-15T00:00:00.000Z");
const existing = (overrides = {}) => ({
  id: "enrolment-1",
  schoolId: "school-a",
  startsOn: new Date("2026-01-01T00:00:00.000Z"),
  status: "ACTIVE",
  ...overrides
});

test("creates an enrolment when no active or future enrolments exist", () => {
  assert.deepEqual(decideLearnerEnrolment({ existing: [], schoolId: "school-a", effectiveDate }), { kind: "CREATE" });
});

test("recognises an active enrolment at the same school on its effective date", () => {
  assert.deepEqual(decideLearnerEnrolment({ existing: [existing({ startsOn: effectiveDate })], schoolId: "school-a", effectiveDate }), {
    kind: "ALREADY_ENROLLED",
    enrolmentId: "enrolment-1"
  });
});

test("treats another school's current enrolment as a conflict", () => {
  assert.deepEqual(decideLearnerEnrolment({ existing: [existing({ schoolId: "school-b" })], schoolId: "school-a", effectiveDate }), { kind: "CONFLICT" });
});

test("treats a future same-school enrolment as a conflict rather than active today", () => {
  assert.deepEqual(decideLearnerEnrolment({ existing: [existing({ startsOn: new Date("2027-01-01T00:00:00.000Z") })], schoolId: "school-a", effectiveDate }), { kind: "CONFLICT" });
});

test("does not treat a non-active same-school enrolment as already enrolled", () => {
  assert.deepEqual(decideLearnerEnrolment({ existing: [existing({ status: "WITHDRAWN" })], schoolId: "school-a", effectiveDate }), { kind: "CONFLICT" });
});
