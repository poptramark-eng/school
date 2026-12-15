/**
 * Public API for Assessment Operations.
 *
 * Owns pure result-input validation and candidate completeness policy.
 * Candidate selection, persistence and submission orchestration are being
 * migrated incrementally from the legacy school application services.
 */
export {
  parseManualResultInput,
  getCandidateCompleteness
} from "./domain/result-validation.ts";
export type { ManualResultInput } from "./domain/result-validation.ts";
