/**
 * Public API for Competency & Rubric Governance.
 *
 * Owns rubric provenance types, criterion scoping, descriptor integrity,
 * numeric-band validation, resolution and explicit council override policy.
 * It does not fetch or ingest external curriculum source material. Callers must
 * enforce source-rights constraints before persisting or reproducing descriptors;
 * the existing override helper clones descriptor arrays as part of its policy.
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
export { isCurriculumSourceRightsApproved } from "./domain/source-rights.ts";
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
