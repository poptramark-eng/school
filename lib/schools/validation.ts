/**
 * Learner identity validation is owned by the Learner Registry module.
 * This compatibility export remains while assessment result validation is
 * extracted into Assessment Operations.
 */
export {
  normalizeLearnerIdentifier,
  parseSchoolLearnerInput,
  learnerNamesMatch
} from "../modules/learner-registry/index.ts";
export type { SchoolLearnerInput } from "../modules/learner-registry/index.ts";

/**
 * @deprecated Transitional compatibility export. Result validation is owned
 * by Assessment Operations; callers should import its public module API.
 */
export {
  parseManualResultInput,
  getCandidateCompleteness
} from "../modules/assessment-operations/index.ts";
export type { ManualResultInput } from "../modules/assessment-operations/index.ts";
