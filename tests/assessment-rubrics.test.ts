import assert from "node:assert/strict";
import test from "node:test";
import {
  buildCriterionScopedRubric,
  hasSameCriterionScope,
  createAssessmentRubricOverride,
  KJSEA_2026_NUMERIC_BANDS,
  resolveAssessmentRubric,
  validateNumericRubricBands,
  validateRubricDescriptors,
  isCurriculumSourceRightsApproved,
  type RubricDefinition
} from "../lib/modules/competency-rubrics/index.ts";

const curriculum: RubricDefinition = {
  id: "kicd-g8-math-v1",
  version: 1,
  provenance: "KICD_CURRICULUM",
  curriculumVersion: "2024-rationalised",
  gradeCode: "G8",
  learningAreaCode: "MAT",
  title: "Grade 8 Mathematics",
  sourceTitle: "KICD Grade 8 Mathematics Curriculum Design",
  sourceUrl: "https://kicd.ac.ke/cbc-materials/curriculum-designs/",
  sourcePage: "assessment rubric section",
  sourceChecksum: "a".repeat(64),
  effectiveFrom: "2024-01-01",
  effectiveTo: null,
  criteria: [{ code: "C1", title: "Problem solving", description: "Applies mathematical reasoning.", displayOrder: 1 }],
  performanceLevels: [{ code: "ME", label: "Meeting expectation", displayOrder: 1 }],
  descriptors: [{ criterionCode: "C1", performanceLevelCode: "ME", descriptor: "Demonstrates the expected competency." }],
  numericBands: []
};

test("keeps criterion-specific descriptors attached to each performance level", () => {
  const criteria = [
    { code: "C1", title: "Reasoning", description: "Reasoning", displayOrder: 1 },
    { code: "C2", title: "Communication", description: "Communication", displayOrder: 2 }
  ];
  const levels = [
    { code: "ME", label: "Meeting expectation", displayOrder: 1 },
    { code: "AE", label: "Approaching expectation", displayOrder: 2 }
  ];
  const descriptors = [
    { criterionCode: "C1", performanceLevelCode: "ME", descriptor: "Explains the method." },
    { criterionCode: "C1", performanceLevelCode: "AE", descriptor: "Explains part of the method." },
    { criterionCode: "C2", performanceLevelCode: "ME", descriptor: "Communicates clearly." },
    { criterionCode: "C2", performanceLevelCode: "AE", descriptor: "Communicates with support." }
  ];
  assert.deepEqual(validateRubricDescriptors(criteria, levels, descriptors, true), { valid: true, errors: [] });
  assert.equal(validateRubricDescriptors(criteria, levels, descriptors.slice(0, 3), true).valid, false);
  assert.equal(validateRubricDescriptors(criteria, levels, [...descriptors, descriptors[0]]).valid, false);
});

test("uses a curriculum rubric by default and does not invent a numeric conversion", () => {
  const resolved = resolveAssessmentRubric({ curriculumDefault: curriculum, assessmentOverride: null });
  assert.equal(resolved?.source, "CURRICULUM_DEFAULT");
  assert.equal(resolved?.isOfficial, true);
  assert.deepEqual(resolved?.rubric.numericBands, []);
});

test("returns no rubric when no verified curriculum default exists", () => {
  assert.equal(resolveAssessmentRubric({ curriculumDefault: null, assessmentOverride: null }), null);
});

test("assessment override takes precedence but remains labelled as council-defined", () => {
  const override = createAssessmentRubricOverride(curriculum, { title: "Council assessment rubric" }, {
    id: "override-1", version: 2, reason: "Align with this council's common assessment"
  });
  const resolved = resolveAssessmentRubric({ curriculumDefault: curriculum, assessmentOverride: override });
  assert.equal(resolved?.source, "ASSESSMENT_OVERRIDE");
  assert.equal(resolved?.isOfficial, false);
  assert.equal(resolved?.rubric.provenance, "COUNCIL_OVERRIDE");
  assert.equal(curriculum.title, "Grade 8 Mathematics");
  assert.equal(curriculum.provenance, "KICD_CURRICULUM");
});

test("override requires a reason and a valid new version", () => {
  assert.throws(() => createAssessmentRubricOverride(curriculum, {}, {
    id: "override-1", version: 2, reason: " "
  }), /reason is required/);
  assert.throws(() => createAssessmentRubricOverride(curriculum, {}, {
    id: "override-1", version: 0, reason: "A reason"
  }), /identifier and version/);
});

test("validates the KNEC KJSEA scale against a 0-100 assessment", () => {
  const result = validateNumericRubricBands([...KJSEA_2026_NUMERIC_BANDS], {
    scoreMin: 0, scoreMax: 100, requireFullCoverage: true
  });
  assert.deepEqual(result, { valid: true, errors: [] });
});

test("rejects overlaps, gaps and out-of-scale numeric bands", () => {
  const overlap = validateNumericRubricBands([
    { code: "A", label: "A", lowerBound: 0, upperBound: 60, displayOrder: 1 },
    { code: "B", label: "B", lowerBound: 50, upperBound: 100, displayOrder: 2 }
  ], { scoreMin: 0, scoreMax: 100, requireFullCoverage: true });
  assert.equal(overlap.valid, false);
  assert.ok(overlap.errors.some((error) => error.includes("overlap")));

  const gap = validateNumericRubricBands([
    { code: "A", label: "A", lowerBound: 0, upperBound: 40, displayOrder: 1 },
    { code: "B", label: "B", lowerBound: 42, upperBound: 100, displayOrder: 2 }
  ], { scoreMin: 0, scoreMax: 100, requireFullCoverage: true });
  assert.equal(gap.valid, false);
  assert.ok(gap.errors.some((error) => error.includes("gap")));

  const outside = validateNumericRubricBands([
    { code: "A", label: "A", lowerBound: -1, upperBound: 100, displayOrder: 1 }
  ], { scoreMin: 0, scoreMax: 100 });
  assert.equal(outside.valid, false);
});

test("scopes a curriculum rubric to selected criteria and their descriptors", () => {
  const criteria = [
    { code: "C1", title: "Interpretation", description: "Interprets evidence.", strand: "A", subStrand: "A1", displayOrder: 1 },
    { code: "C2", title: "Application", description: "Applies learning.", strand: "A", subStrand: "A2", displayOrder: 2 },
    { code: "C3", title: "Reflection", description: "Reflects on learning.", strand: "B", subStrand: "B1", displayOrder: 3 }
  ];
  const descriptors = [
    { criterionCode: "C1", performanceLevelCode: "ME", descriptor: "C1 descriptor" },
    { criterionCode: "C2", performanceLevelCode: "ME", descriptor: "C2 descriptor" },
    { criterionCode: "C3", performanceLevelCode: "ME", descriptor: "C3 descriptor" }
  ];
  const scoped = buildCriterionScopedRubric(criteria, descriptors, ["C1", "C3"]);
  assert.deepEqual(scoped?.criteria.map((item) => item.code), ["C1", "C3"]);
  assert.deepEqual(scoped?.descriptors.map((item) => item.criterionCode), ["C1", "C3"]);
  assert.deepEqual(scoped?.scope, {
    mode: "SELECTED_CRITERIA",
    criterionCodes: ["C1", "C3"],
    strandReferences: [
      { strand: "A", subStrand: "A1" },
      { strand: "B", subStrand: "B1" }
    ]
  });
});

test("rejects empty, duplicate, unknown and excessive criterion selections", () => {
  const criteria = [{ code: "C1", title: "Interpretation", description: "Interprets evidence.", displayOrder: 1 }];
  assert.equal(buildCriterionScopedRubric(criteria, [], []) , null);
  assert.equal(buildCriterionScopedRubric(criteria, [], ["C1", "C1"]), null);
  assert.equal(buildCriterionScopedRubric(criteria, [], ["UNKNOWN"]), null);
  assert.equal(buildCriterionScopedRubric(criteria, [], Array.from({ length: 41 }, (_, index) => `C${index}`)), null);
});

test("only treats an identical explicit criterion scope as an unchanged selection", () => {
  const scope = ["C1", "C3"];
  assert.equal(hasSameCriterionScope({ schemaVersion: 2, scope: { mode: "SELECTED_CRITERIA", criterionCodes: scope } }, scope), true);
  assert.equal(hasSameCriterionScope({ schemaVersion: 2, scope: { mode: "SELECTED_CRITERIA", criterionCodes: ["C1"] } }, scope), false);
  assert.equal(hasSameCriterionScope({ schemaVersion: 2, scope: { mode: "ALL_CRITERIA", criterionCodes: scope } }, scope), false);
  assert.equal(hasSameCriterionScope({ schemaVersion: 1, criteria: [] }, scope), false);
  assert.equal(hasSameCriterionScope(null, scope), false);
});


test("requires explicit permission or an open licence before curriculum descriptor reuse", () => {
  assert.equal(isCurriculumSourceRightsApproved("PERMISSION_GRANTED"), true);
  assert.equal(isCurriculumSourceRightsApproved("OPEN_LICENSE"), true);
  assert.equal(isCurriculumSourceRightsApproved("NOT_REVIEWED"), false);
  assert.equal(isCurriculumSourceRightsApproved("PERMISSION_REQUIRED"), false);
  assert.equal(isCurriculumSourceRightsApproved("RESTRICTED_REFERENCE_ONLY"), false);
  assert.equal(isCurriculumSourceRightsApproved(null), false);
  assert.equal(isCurriculumSourceRightsApproved(undefined), false);
});
