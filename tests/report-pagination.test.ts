import assert from "node:assert/strict";
import test from "node:test";
import {
  getReportCandidatePageCount,
  parseReportCandidatePage,
  REPORT_CANDIDATE_PAGE_SIZE
} from "../lib/assessments/report-pagination.ts";

test("candidate result pages use a bounded page size", () => {
  assert.equal(REPORT_CANDIDATE_PAGE_SIZE, 100);
  assert.equal(getReportCandidatePageCount(0), 1);
  assert.equal(getReportCandidatePageCount(100), 1);
  assert.equal(getReportCandidatePageCount(101), 2);
  assert.equal(getReportCandidatePageCount(1_402), 15);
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
