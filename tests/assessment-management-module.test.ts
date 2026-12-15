import assert from "node:assert/strict";
import test from "node:test";
import {
  ASSESSMENT_GRADE_OPTIONS,
  getAssessmentCloseBlocker,
  getAssessmentOpenBlocker,
  isAssessmentConfigurationComplete,
  normaliseLearningArea,
  parseAssessmentLearningAreaScoring,
  parseAssessmentWindow,
  parseCouncilLocalDateTime,
  parseCreateAssessmentInput,
  parseSchoolGradeSelections,
  slugifyAssessment
} from "../lib/modules/assessment-management/index.ts";

test("Assessment Management public API exposes assessment setup and lifecycle policy", () => {
  assert.equal(ASSESSMENT_GRADE_OPTIONS.length, 9);
  assert.equal(typeof parseCouncilLocalDateTime, "function");
  assert.equal(typeof parseAssessmentWindow, "function");
  assert.equal(typeof getAssessmentOpenBlocker, "function");
  assert.equal(typeof getAssessmentCloseBlocker, "function");
  assert.equal(typeof parseCreateAssessmentInput, "function");
});

test("assessment configuration policies preserve council-local time and scoring validation", () => {
  assert.equal(parseCouncilLocalDateTime("2027-01-15T09:30", "Africa/Nairobi")?.toISOString(), "2027-01-15T06:30:00.000Z");
  assert.equal(parseCouncilLocalDateTime("2027-02-30T09:30", "Africa/Nairobi"), null);
  assert.deepEqual(parseAssessmentWindow("2027-01-15T09:00", "2027-01-16T16:00", "Africa/Nairobi") !== null, true);
  assert.equal(normaliseLearningArea("  Integrated   Science ")?.code, "INTEGRATED_SCIENCE");
  assert.equal(parseAssessmentLearningAreaScoring({ maxMark: "100", required: true })?.maxMark, "100");
  assert.equal(parseAssessmentLearningAreaScoring({ maxMark: "100", required: "true" }), null);
});

test("school-grade selections and configuration completeness preserve coverage rules", () => {
  const schools = new Set(["s1", "s2"]);
  const grades = new Set(["g1", "g2"]);
  assert.deepEqual(parseSchoolGradeSelections(["s1:g1", "s1:g1"], schools, grades), [{ councilSchoolId: "s1", assessmentGradeId: "g1" }]);
  assert.equal(parseSchoolGradeSelections(["s3:g1"], schools, grades), null);
  const input = {
    gradeIds: ["g1", "g2"],
    gradeIdsWithAreas: new Set(["g1", "g2"]),
    schoolIds: ["s1", "s2"],
    schoolGradePairs: [{ councilSchoolId: "s1", assessmentGradeId: "g1" }, { councilSchoolId: "s2", assessmentGradeId: "g2" }],
    startsAt: new Date("2027-01-01T00:00:00Z"),
    closesAt: new Date("2027-01-02T00:00:00Z")
  };
  assert.equal(isAssessmentConfigurationComplete(input), true);
  assert.equal(isAssessmentConfigurationComplete({ ...input, gradeIdsWithAreas: new Set(["g1"]) }), false);
});

test("assessment creation validation and slug generation remain deterministic", () => {
  const parsed = parseCreateAssessmentInput({ title: " Term   1 ", periodLabel: "2027 Term 1", gradeCodes: ["GRADE_1", "GRADE_9", "GRADE_1"] });
  assert.deepEqual(parsed, { title: "Term 1", periodLabel: "2027 Term 1", gradeCodes: ["GRADE_1", "GRADE_9"] });
  assert.equal(parseCreateAssessmentInput({ title: "x", periodLabel: "T1", gradeCodes: ["GRADE_10"] }), null);
  assert.equal(slugifyAssessment("Term 1 Assessment", "2027 Term 1"), "term-1-assessment-2027-term-1");
});

test("assessment lifecycle policies preserve required school and close-time rules", () => {
  const start = new Date("2027-01-15T06:30:00.000Z");
  const close = new Date("2027-01-15T13:00:00.000Z");
  const participant = { status: "ACCEPTED" as const, requiredSubmission: true, affiliationActive: true, schoolActive: true, gradeIds: ["g1"] };
  assert.equal(getAssessmentOpenBlocker({
    status: "CONFIGURED", startsAt: start, closesAt: close, now: new Date("2027-01-15T07:00:00.000Z"),
    gradeIds: ["g1"], gradeIdsWithAreas: new Set(["g1"]), participants: [participant]
  }), null);
  assert.equal(getAssessmentOpenBlocker({
    status: "CONFIGURED", startsAt: start, closesAt: close, now: new Date("2027-01-15T07:00:00.000Z"),
    gradeIds: ["g1"], gradeIdsWithAreas: new Set(["g1"]), participants: [{ ...participant, status: "INVITED" }]
  }), "schools_pending");
  assert.equal(getAssessmentCloseBlocker({ status: "OPEN", closesAt: close, now: close }), null);
  assert.equal(getAssessmentCloseBlocker({ status: "OPEN", closesAt: close, now: new Date(close.getTime() - 1) }), "before_close");
});
