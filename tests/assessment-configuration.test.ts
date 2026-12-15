import assert from "node:assert/strict";
import test from "node:test";
import { getAssessmentOpenBlocker } from "../lib/assessments/lifecycle.ts";
import { getAssessmentConfigurationReopenBlocker, planAssessmentSchoolGradeScopeChange, planAssessmentSchoolWithdrawal } from "../lib/modules/assessment-management/index.ts";
import { isAssessmentConfigurationComplete, normaliseLearningArea, parseAssessmentLearningAreaScoring, parseAssessmentWindow, parseCouncilLocalDateTime, parseSchoolGradeSelections } from "../lib/assessments/configuration.ts";

test("parses council-local date times to UTC instants", () => {
  const value = parseCouncilLocalDateTime("2027-01-15T09:30", "Africa/Nairobi");
  assert.ok(value);
  assert.equal(value.toISOString(), "2027-01-15T06:30:00.000Z");
});

test("rejects invalid and non-existent council-local date times", () => {
  assert.equal(parseCouncilLocalDateTime("2027-02-30T09:30", "Africa/Nairobi"), null);
  assert.equal(parseCouncilLocalDateTime("2027-01-15T09:30", "Not/A_Timezone"), null);
});

test("requires a valid increasing assessment window", () => {
  assert.ok(parseAssessmentWindow("2027-01-15T09:00", "2027-01-16T16:00", "Africa/Nairobi"));
  assert.equal(parseAssessmentWindow("2027-01-16T16:00", "2027-01-15T09:00", "Africa/Nairobi"), null);
});

test("normalises manually entered learning-area names without inventing curriculum", () => {
  assert.deepEqual(normaliseLearningArea("  Integrated   Science "), { name: "Integrated Science", code: "INTEGRATED_SCIENCE" });
  assert.equal(normaliseLearningArea(" "), null);
});

test("validates school and assessment-grade pairs and removes duplicates", () => {
  const schools = new Set(["school-a", "school-b"]);
  const grades = new Set(["grade-1", "grade-2"]);
  assert.deepEqual(parseSchoolGradeSelections(["school-a:grade-1", "school-a:grade-1"], schools, grades), [{ councilSchoolId: "school-a", assessmentGradeId: "grade-1" }]);
  assert.equal(parseSchoolGradeSelections(["school-c:grade-1"], schools, grades), null);
});

test("configuration completeness requires every grade and selected school to be covered", () => {
  const base = { gradeIds: ["g1", "g2"], gradeIdsWithAreas: new Set(["g1", "g2"]), schoolIds: ["s1", "s2"], startsAt: new Date("2027-01-01T00:00:00Z"), closesAt: new Date("2027-01-02T00:00:00Z") };
  const pairs = [{ councilSchoolId: "s1", assessmentGradeId: "g1" }, { councilSchoolId: "s2", assessmentGradeId: "g2" }];
  assert.equal(isAssessmentConfigurationComplete({ ...base, schoolGradePairs: pairs }), true);
  assert.equal(isAssessmentConfigurationComplete({ ...base, gradeIdsWithAreas: new Set(["g1"]), schoolGradePairs: pairs }), false);
  assert.equal(isAssessmentConfigurationComplete({ ...base, schoolGradePairs: [{ councilSchoolId: "s1", assessmentGradeId: "g1" }] }), false);
});


const openInput = () => ({
  status: "CONFIGURED",
  startsAt: new Date("2027-01-15T06:30:00.000Z"),
  closesAt: new Date("2027-01-15T13:00:00.000Z"),
  now: new Date("2027-01-15T07:00:00.000Z"),
  gradeIds: ["g1", "g2"],
  gradeIdsWithAreas: new Set(["g1", "g2"]),
  participants: [
    { status: "ACCEPTED" as const, requiredSubmission: true, affiliationActive: true, schoolActive: true, gradeIds: ["g1"] },
    { status: "ACCEPTED" as const, requiredSubmission: true, affiliationActive: true, schoolActive: true, gradeIds: ["g2"] }
  ]
});

test("assessment opening requires accepted active school participation and complete grade coverage", () => {
  assert.equal(getAssessmentOpenBlocker(openInput()), null);
  assert.equal(getAssessmentOpenBlocker({ ...openInput(), participants: [{ ...openInput().participants[0], status: "INVITED" }] }), "schools_pending");
  assert.equal(getAssessmentOpenBlocker({ ...openInput(), participants: [{ ...openInput().participants[0], status: "DECLINED" }] }), "no_required_schools");
  assert.equal(getAssessmentOpenBlocker({ ...openInput(), participants: [{ ...openInput().participants[0], status: "DECLINED" }, { ...openInput().participants[1], gradeIds: ["g1", "g2"] }] }), null);
  assert.equal(getAssessmentOpenBlocker({ ...openInput(), participants: [{ ...openInput().participants[0], affiliationActive: false }] }), "inactive_affiliation");
  assert.equal(getAssessmentOpenBlocker({ ...openInput(), participants: [{ ...openInput().participants[0], gradeIds: [] }] }), "incomplete_grade_coverage");
});

test("assessment opening is restricted to its configured submission window", () => {
  assert.equal(getAssessmentOpenBlocker({ ...openInput(), status: "DRAFT" }), "not_configured");
  assert.equal(getAssessmentOpenBlocker({ ...openInput(), now: new Date("2027-01-15T06:00:00.000Z") }), "outside_window");
  assert.equal(getAssessmentOpenBlocker({ ...openInput(), now: new Date("2027-01-15T13:00:00.000Z") }), "outside_window");
});


test("optional invited schools do not block opening when required schools cover every grade", () => {
  const base = openInput();
  const participants = [
    ...base.participants,
    { status: "INVITED" as const, requiredSubmission: false, affiliationActive: true, schoolActive: true, gradeIds: ["g1", "g2"] }
  ];
  assert.equal(getAssessmentOpenBlocker({ ...base, participants }), null);
});

test("validates explicit maximum marks and required/optional learning-area settings", () => {
  assert.deepEqual(parseAssessmentLearningAreaScoring({ maxMark: "100", required: true }), { maxMark: "100", required: true });
  assert.deepEqual(parseAssessmentLearningAreaScoring({ maxMark: "0.125", required: false }), { maxMark: "0.125", required: false });
  assert.deepEqual(parseAssessmentLearningAreaScoring({ maxMark: "99.5", required: true }), { maxMark: "99.5", required: true });
  for (const maxMark of ["", "0", "-1", "100000", "1.1234", "abc", "  "]) {
    assert.equal(parseAssessmentLearningAreaScoring({ maxMark, required: true }), null);
  }
  assert.equal(parseAssessmentLearningAreaScoring({ maxMark: "100", required: "true" }), null);
});

test("configuration can be reopened only before submissions or pending imports exist", () => {
  const configured = { status: "CONFIGURED", hasSubmission: false, hasPendingImport: false };
  assert.equal(getAssessmentConfigurationReopenBlocker(configured), null);
  assert.equal(getAssessmentConfigurationReopenBlocker({ ...configured, status: "DRAFT" }), "not_configured");
  assert.equal(getAssessmentConfigurationReopenBlocker({ ...configured, status: "OPEN" }), "not_configured");
  assert.equal(getAssessmentConfigurationReopenBlocker({ ...configured, hasSubmission: true }), "submission_exists");
  assert.equal(getAssessmentConfigurationReopenBlocker({ ...configured, hasPendingImport: true }), "pending_imports");
  assert.equal(getAssessmentConfigurationReopenBlocker({ ...configured, hasSubmission: true, hasPendingImport: true }), "submission_exists");
});


test("school-grade scope correction preserves school and grade coverage", () => {
  const plan = planAssessmentSchoolGradeScopeChange({
    status: "DRAFT",
    gradeIds: ["g7", "g8"],
    currentPairs: [
      { councilSchoolId: "s1", assessmentGradeId: "g7" },
      { councilSchoolId: "s1", assessmentGradeId: "g8" },
      { councilSchoolId: "s2", assessmentGradeId: "g8" }
    ],
    nextPairs: [
      { councilSchoolId: "s1", assessmentGradeId: "g7" },
      { councilSchoolId: "s2", assessmentGradeId: "g8" }
    ]
  });
  assert.deepEqual(plan, {
    ok: true,
    plan: {
      added: [],
      removed: [{ councilSchoolId: "s1", assessmentGradeId: "g8" }]
    }
  });
});

test("school-grade scope correction blocks removing a school's final grade", () => {
  const result = planAssessmentSchoolGradeScopeChange({
    status: "DRAFT",
    gradeIds: ["g7"],
    currentPairs: [{ councilSchoolId: "s1", assessmentGradeId: "g7" }],
    nextPairs: []
  });
  assert.deepEqual(result, { ok: false, blocker: "no_school_grade" });
});

test("school-grade scope correction blocks leaving a participating school without a grade", () => {
  const result = planAssessmentSchoolGradeScopeChange({
    status: "CONFIGURED",
    gradeIds: ["g7", "g8"],
    currentPairs: [
      { councilSchoolId: "s1", assessmentGradeId: "g7" },
      { councilSchoolId: "s1", assessmentGradeId: "g8" },
      { councilSchoolId: "s2", assessmentGradeId: "g8" }
    ],
    nextPairs: [{ councilSchoolId: "s1", assessmentGradeId: "g7" }]
  });
  assert.deepEqual(result, { ok: false, blocker: "school_without_grade" });
});

test("school-grade scope correction blocks leaving an assessment grade uncovered", () => {
  const result = planAssessmentSchoolGradeScopeChange({
    status: "DRAFT",
    gradeIds: ["g7", "g8"],
    currentPairs: [
      { councilSchoolId: "s1", assessmentGradeId: "g7" },
      { councilSchoolId: "s1", assessmentGradeId: "g8" },
      { councilSchoolId: "s2", assessmentGradeId: "g8" }
    ],
    nextPairs: [
      { councilSchoolId: "s1", assessmentGradeId: "g7" },
      { councilSchoolId: "s2", assessmentGradeId: "g7" }
    ]
  });
  assert.deepEqual(result, { ok: false, blocker: "grade_without_school" });
});

test("school-grade scope correction blocks changes after opening or when protected data exists", () => {
  const currentPairs = [{ councilSchoolId: "s1", assessmentGradeId: "g7" }];
  const nextPairs = [
    { councilSchoolId: "s1", assessmentGradeId: "g7" },
    { councilSchoolId: "s2", assessmentGradeId: "g7" }
  ];
  assert.deepEqual(planAssessmentSchoolGradeScopeChange({
    status: "OPEN", gradeIds: ["g7"], currentPairs, nextPairs
  }), { ok: false, blocker: "not_editable" });
  assert.deepEqual(planAssessmentSchoolGradeScopeChange({
    status: "DRAFT", gradeIds: ["g7"], currentPairs, nextPairs,
    protectedSchoolIds: new Set(["s2"])
  }), { ok: false, blocker: "scope_in_use" });
  assert.deepEqual(planAssessmentSchoolGradeScopeChange({
    status: "DRAFT", gradeIds: ["g7"],
    currentPairs: [
      { councilSchoolId: "s1", assessmentGradeId: "g7" },
      { councilSchoolId: "s1", assessmentGradeId: "g8" }
    ],
    nextPairs: [
      { councilSchoolId: "s1", assessmentGradeId: "g7" },
      { councilSchoolId: "s2", assessmentGradeId: "g8" }
    ],
    protectedPairKeys: new Set(["s1:g8"])
  }), { ok: false, blocker: "scope_in_use" });
});


test("whole-school withdrawal preserves coverage and returns the remaining schools", () => {
  const participants = [
    { councilSchoolId: "s1", status: "ACCEPTED", requiredSubmission: true, gradeIds: ["g1", "g2"], affiliationActive: true, schoolActive: true },
    { councilSchoolId: "s2", status: "INVITED", requiredSubmission: true, gradeIds: ["g1"], affiliationActive: true, schoolActive: true },
    { councilSchoolId: "s3", status: "ACTIVE", requiredSubmission: true, gradeIds: ["g2"], affiliationActive: true, schoolActive: true }
  ];
  assert.deepEqual(planAssessmentSchoolWithdrawal({
    status: "CONFIGURED", targetCouncilSchoolId: "s1", gradeIds: ["g1", "g2"],
    participants, hasCandidates: false, hasSubmission: false, hasImports: false
  }), { ok: true, plan: { remainingSchoolIds: ["s2", "s3"] } });
});

test("whole-school withdrawal is blocked if it would leave an assessment grade uncovered", () => {
  assert.deepEqual(planAssessmentSchoolWithdrawal({
    status: "DRAFT", targetCouncilSchoolId: "s1", gradeIds: ["g1", "g2"],
    participants: [
      { councilSchoolId: "s1", status: "INVITED", requiredSubmission: true, gradeIds: ["g1", "g2"], affiliationActive: true, schoolActive: true },
      { councilSchoolId: "s2", status: "ACTIVE", requiredSubmission: true, gradeIds: ["g1"], affiliationActive: true, schoolActive: true }
    ],
    hasCandidates: false, hasSubmission: false, hasImports: false
  }), { ok: false, blocker: "grade_without_school" });
});

test("whole-school withdrawal blocks the last school, protected records and post-opening changes", () => {
  const participant = { councilSchoolId: "s1", status: "ACCEPTED", requiredSubmission: true, gradeIds: ["g1"], affiliationActive: true, schoolActive: true };
  const base = { targetCouncilSchoolId: "s1", gradeIds: ["g1"], participants: [participant] };
  assert.deepEqual(planAssessmentSchoolWithdrawal({ ...base, status: "DRAFT", hasCandidates: false, hasSubmission: false, hasImports: false }), { ok: false, blocker: "last_school" });
  assert.deepEqual(planAssessmentSchoolWithdrawal({ ...base, status: "DRAFT", hasCandidates: true, hasSubmission: false, hasImports: false }), { ok: false, blocker: "scope_in_use" });
  assert.deepEqual(planAssessmentSchoolWithdrawal({ ...base, status: "CONFIGURED", hasCandidates: false, hasSubmission: true, hasImports: false }), { ok: false, blocker: "scope_in_use" });
  assert.deepEqual(planAssessmentSchoolWithdrawal({ ...base, status: "OPEN", hasCandidates: false, hasSubmission: false, hasImports: false }), { ok: false, blocker: "not_editable" });
});

test("whole-school withdrawal does not count inactive affiliations or schools as replacement coverage", () => {
  assert.deepEqual(planAssessmentSchoolWithdrawal({
    status: "DRAFT", targetCouncilSchoolId: "s1", gradeIds: ["g1"],
    participants: [
      { councilSchoolId: "s1", status: "ACTIVE", requiredSubmission: true, gradeIds: ["g1"], affiliationActive: true, schoolActive: true },
      { councilSchoolId: "s2", status: "ACTIVE", requiredSubmission: true, gradeIds: ["g1"], affiliationActive: false, schoolActive: true },
      { councilSchoolId: "s3", status: "ACCEPTED", requiredSubmission: true, gradeIds: ["g1"], affiliationActive: true, schoolActive: false }
    ],
    hasCandidates: false, hasSubmission: false, hasImports: false
  }), { ok: false, blocker: "last_school" });
});


test("optional schools do not satisfy required assessment-grade coverage for withdrawal", () => {
  assert.deepEqual(planAssessmentSchoolWithdrawal({
    status: "DRAFT", targetCouncilSchoolId: "s1", gradeIds: ["g1"],
    participants: [
      { councilSchoolId: "s1", status: "ACCEPTED", requiredSubmission: true, gradeIds: ["g1"], affiliationActive: true, schoolActive: true },
      { councilSchoolId: "s2", status: "ACCEPTED", requiredSubmission: false, gradeIds: ["g1"], affiliationActive: true, schoolActive: true }
    ],
    hasCandidates: false, hasSubmission: false, hasImports: false
  }), { ok: false, blocker: "last_school" });
});
