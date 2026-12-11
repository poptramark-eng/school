import assert from "node:assert/strict";
import test from "node:test";
import {
  getSchoolLearnerPageCount,
  parseSchoolLearnerPage,
  SCHOOL_LEARNER_PAGE_SIZE
} from "../lib/schools/learner-pagination.ts";

test("learner register uses a bounded page size and correct page counts", () => {
  assert.equal(SCHOOL_LEARNER_PAGE_SIZE, 50);
  assert.equal(getSchoolLearnerPageCount(0), 1);
  assert.equal(getSchoolLearnerPageCount(50), 1);
  assert.equal(getSchoolLearnerPageCount(51), 2);
  assert.equal(getSchoolLearnerPageCount(270), 6);
  assert.equal(getSchoolLearnerPageCount(2_501), 51);
});

test("learner register page query values are validated and bounded", () => {
  assert.equal(parseSchoolLearnerPage(undefined), 1);
  assert.equal(parseSchoolLearnerPage("2"), 2);
  assert.equal(parseSchoolLearnerPage("0"), 1);
  assert.equal(parseSchoolLearnerPage("-1"), 1);
  assert.equal(parseSchoolLearnerPage("1.5"), 1);
  assert.equal(parseSchoolLearnerPage("invalid"), 1);
  assert.equal(parseSchoolLearnerPage("999999999"), 100_000);
});
