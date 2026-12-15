/**
 * Public API for Competency & Rubric Governance.
 *
 * Owns rubric provenance types, criterion scoping, descriptor integrity,
 * numeric-band validation, resolution and explicit council override policy.
 * It does not ingest or distribute curriculum descriptor content.
 */
export {
  buildCriterionScopedRubric,
  hasSameCriterionScope,
  validateRubricDescriptors,
  validateNumericRubricBands,
  resolveAssessmentRubric,
  createAssessmentRubricOverride,
  KJSEA_2026_NUMERIC_BANDS
} from "./domain/rubrics.ts";
export type {
  RubricProvenance,
  RubricCriterion,
  RubricPerformanceLevel,
  RubricDescriptor,
  RubricDescriptorValidationResult,
  RubricNumericBand,
  RubricDefinition,
  CriterionScopedRubric,
  AssessmentRubricSelection,
  ResolvedRubric,
  NumericBandValidationOptions,
  NumericBandValidationResult
} from "./domain/rubrics.ts";
