/**
 * @deprecated Transitional compatibility adapter. Assessment creation
 * validation and grade options are owned by Assessment Management.
 */
export {
  ASSESSMENT_GRADE_OPTIONS,
  slugifyAssessment,
  parseCreateAssessmentInput
} from "../modules/assessment-management/index.ts";
export type {
  AssessmentGradeCode,
  CreateAssessmentInput
} from "../modules/assessment-management/index.ts";
