import assert from "node:assert/strict";
import test from "node:test";
import { getAssessmentCloseBlocker } from "../lib/assessments/lifecycle.ts";

const closesAt = new Date("2026-12-03T18:00:00.000Z");

test("allows closing an open assessment at its scheduled closing instant", () => {
  assert.equal(getAssessmentCloseBlocker({ status: "OPEN", closesAt, now: closesAt }), null);
});

test("allows closing an open assessment after its scheduled closing time", () => {
  assert.equal(getAssessmentCloseBlocker({ status: "OPEN", closesAt, now: new Date("2026-12-03T18:00:01.000Z") }), null);
});

test("keeps an assessment open before its scheduled closing time", () => {
  assert.equal(getAssessmentCloseBlocker({ status: "OPEN", closesAt, now: new Date("2026-12-03T17:59:59.999Z") }), "before_close");
});

test("does not close assessments outside the OPEN state", () => {
  for (const status of ["DRAFT", "CONFIGURED", "CLOSED_TO_SUBMISSIONS", "PUBLISHED", "ARCHIVED"]) {
    assert.equal(getAssessmentCloseBlocker({ status, closesAt, now: new Date("2026-12-04T00:00:00.000Z") }), "not_open", status);
  }
});

test("fails closed when an open assessment has no closing time", () => {
  assert.equal(getAssessmentCloseBlocker({ status: "OPEN", closesAt: null, now: new Date("2026-12-04T00:00:00.000Z") }), "missing_close_time");
});
