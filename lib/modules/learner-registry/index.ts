/**
 * Public API for the Learner Registry domain.
 *
 * Owns stable learner identity validation and learner-register pagination.
 * School/council assessment participation remains owned by assessment modules.
 */
export {
  normalizeLearnerIdentifier,
  parseSchoolLearnerInput,
  learnerNamesMatch
} from "./domain/identity.ts";
export type { SchoolLearnerInput } from "./domain/identity.ts";

export {
  SCHOOL_LEARNER_PAGE_SIZE,
  parseSchoolLearnerPage,
  getSchoolLearnerPageCount
} from "./domain/pagination.ts";

export {
  decideLearnerEnrolment
} from "./domain/enrolment.ts";
export type {
  LearnerEnrolmentSnapshot,
  LearnerEnrolmentDecision
} from "./domain/enrolment.ts";

export {
  LEARNER_REGISTER_IMPORT_MAX_ROWS,
  previewLearnerRegisterImport
} from "./domain/register-import.ts";
export type {
  LearnerRegisterImportRowInput,
  ExistingLearnerIdentity,
  LearnerRegisterImportRowStatus,
  LearnerRegisterImportPreviewRow,
  LearnerRegisterImportPreview
} from "./domain/register-import.ts";
