import assert from "node:assert/strict";
import test from "node:test";
import {
  calculateCandidateAverage,
  getReportCandidatePageCount,
  parseReportCandidatePage,
  REPORT_CANDIDATE_PAGE_SIZE
} from "../lib/modules/reporting-publication/index.ts";

test("candidate result pages use a bounded page size", () => {
  assert.equal(REPORT_CANDIDATE_PAGE_SIZE, 25);
  assert.equal(getReportCandidatePageCount(0), 1);
  assert.equal(getReportCandidatePageCount(25), 1);
  assert.equal(getReportCandidatePageCount(26), 2);
  assert.equal(getReportCandidatePageCount(30), 2);
  assert.equal(getReportCandidatePageCount(1_402), 57);
});

test("candidate page query values are validated and bounded", () => {
  assert.equal(parseReportCandidatePage(undefined), 1);
  assert.equal(parseReportCandidatePage("2"), 2);
  assert.equal(parseReportCandidatePage("0"), 1);
  assert.equal(parseReportCandidatePage("-1"), 1);
  assert.equal(parseReportCandidatePage("1.5"), 1);
  assert.equal(parseReportCandidatePage("invalid"), 1);
  assert.equal(parseReportCandidatePage("999999999"), 100_000);
});

test("calculates a learner average from recorded required learning areas only", () => {
  assert.equal(calculateCandidateAverage([
    { required: true, markState: "RECORDED", numericMark: "90.000" },
    { required: true, markState: "RECORDED", numericMark: "60.000" },
    { required: true, markState: "EXEMPT", numericMark: null },
    { required: false, markState: "RECORDED", numericMark: "100.000" }
  ]), "75.000");
  assert.equal(calculateCandidateAverage([
    { required: true, markState: "MISSING", numericMark: null }
  ]), null);
});
