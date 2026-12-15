/**
 * Public API for Assessment Management.
 *
 * Owns council assessment setup, time windows, grade/learning-area
 * configuration and the assessment opening/closing policy. Persistence and
 * authorization remain in the outer application adapters during migration.
 */
export {
  parseCouncilLocalDateTime,
  parseAssessmentWindow,
  normaliseLearningArea,
  parseSchoolGradeSelections,
  isAssessmentConfigurationComplete,
  getAssessmentConfigurationReopenBlocker,
  planAssessmentSchoolGradeScopeChange,
  planAssessmentSchoolWithdrawal,
  parseAssessmentLearningAreaScoring
} from "./domain/configuration.ts";
export type {
  AssessmentWindow,
  SchoolGradeSelection,
  AssessmentLearningAreaScoring,
  AssessmentConfigurationReopenBlocker,
  AssessmentSchoolGradeScopeBlocker,
  AssessmentSchoolGradeScopePlan,
  AssessmentSchoolWithdrawalParticipant,
  AssessmentSchoolWithdrawalBlocker,
  AssessmentSchoolWithdrawalPlan
} from "./domain/configuration.ts";

export {
  getAssessmentOpenBlocker,
  getAssessmentCloseBlocker
} from "./domain/lifecycle.ts";
export type {
  OpenAssessmentParticipant,
  AssessmentOpenBlocker,
  AssessmentCloseBlocker
} from "./domain/lifecycle.ts";

export {
  ASSESSMENT_GRADE_OPTIONS,
  slugifyAssessment,
  parseCreateAssessmentInput
} from "./domain/validation.ts";
export type {
  AssessmentGradeCode,
  CreateAssessmentInput
} from "./domain/validation.ts";
