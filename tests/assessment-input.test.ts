import assert from "node:assert/strict";
import test from "node:test";
import { parseCreateAssessmentInput, slugifyAssessment } from "../lib/assessments/validation.ts";

test("accepts valid assessment details and selected grades", () => {
  const parsed = parseCreateAssessmentInput({ title: "Term 1 Assessment", periodLabel: "2027 Term 1", gradeCodes: ["GRADE_1", "GRADE_9"] });
  assert.deepEqual(parsed, { title: "Term 1 Assessment", periodLabel: "2027 Term 1", gradeCodes: ["GRADE_1", "GRADE_9"] });
});

test("requires at least one valid grade and rejects unknown grade codes", () => {
  assert.equal(parseCreateAssessmentInput({ title: "Assessment", periodLabel: "Term 1", gradeCodes: [] }), null);
  assert.equal(parseCreateAssessmentInput({ title: "Assessment", periodLabel: "Term 1", gradeCodes: ["GRADE_10"] }), null);
});

test("normalises whitespace and deduplicates grade selections", () => {
  const parsed = parseCreateAssessmentInput({ title: "  Term   Assessment ", periodLabel: " Term 1 ", gradeCodes: ["GRADE_1", "GRADE_1"] });
  assert.deepEqual(parsed?.gradeCodes, ["GRADE_1"]);
  assert.equal(parsed?.title, "Term Assessment");
});

test("generates deterministic URL-safe assessment slugs", () => {
  assert.equal(slugifyAssessment("Term 1 Assessment", "2027 Term 1"), "term-1-assessment-2027-term-1");
});