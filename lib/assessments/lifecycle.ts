/**
 * @deprecated Transitional compatibility adapter. Assessment lifecycle
 * policies are owned by the Assessment Management module.
 */
export {
  getAssessmentOpenBlocker,
  getAssessmentCloseBlocker
} from "../modules/assessment-management/index.ts";
export type {
  OpenAssessmentParticipant,
  AssessmentOpenBlocker,
  AssessmentCloseBlocker
} from "../modules/assessment-management/index.ts";
