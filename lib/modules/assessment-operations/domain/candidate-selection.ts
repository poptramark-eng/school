const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export const MAX_CANDIDATE_SELECTION_BATCH_SIZE = 500;

export type CandidateSelection = {
  learnerId: string;
  assessmentGradeId: string;
  schoolStreamId: string | null;
};

export type CandidateSelectionInputError =
  | "invalid_candidate_batch"
  | "candidate_batch_too_large";

export type CandidateSelectionEligibilityError =
  | "grade_unavailable"
  | "learner_not_enrolled"
  | "stream_unavailable"
  | "already_selected";

/**
 * Validates the submitted batch shape before any persistence work begins.
 * The caller remains responsible for extracting values from FormData.
 */
export function validateCandidateSelectionBatchInput(
  schoolId: string,
  assessmentId: string,
  selections: readonly CandidateSelection[]
): CandidateSelectionInputError | null {
  if (!UUID_PATTERN.test(schoolId) || !UUID_PATTERN.test(assessmentId)) {
    return "invalid_candidate_batch";
  }
  if (selections.length > MAX_CANDIDATE_SELECTION_BATCH_SIZE) {
    return "candidate_batch_too_large";
  }
  const learnerIds = selections.map((item) => item.learnerId);
  if (
    selections.length === 0 ||
    new Set(learnerIds).size !== learnerIds.length ||
    selections.some((item) =>
      !UUID_PATTERN.test(item.learnerId) ||
      !UUID_PATTERN.test(item.assessmentGradeId) ||
      (item.schoolStreamId !== null && !UUID_PATTERN.test(item.schoolStreamId))
    )
  ) {
    return "invalid_candidate_batch";
  }
  return null;
}

/** Ensures every requested grade is both in the school's assessment scope and active. */
export function validateCandidateSelectionGradeEligibility(
  selections: readonly CandidateSelection[],
  permittedGradeIds: readonly string[],
  activeGradeIds: readonly string[]
): CandidateSelectionEligibilityError | null {
  const requested = new Set(selections.map((item) => item.assessmentGradeId));
  const permitted = new Set(permittedGradeIds);
  const active = new Set(activeGradeIds);
  return [...requested].every((id) => permitted.has(id) && active.has(id))
    ? null
    : "grade_unavailable";
}

/** Requires one current, active school enrolment for every distinct selected learner. */
export function validateCandidateSelectionEnrolmentEligibility(
  selections: readonly CandidateSelection[],
  activeEnrolledLearnerIds: readonly string[]
): CandidateSelectionEligibilityError | null {
  const requested = new Set(selections.map((item) => item.learnerId));
  const enrolled = new Set(activeEnrolledLearnerIds);
  return [...requested].every((id) => enrolled.has(id))
    ? null
    : "learner_not_enrolled";
}

/** A selected stream must be active and owned by the school; null means no stream. */
export function validateCandidateSelectionStreamEligibility(
  selections: readonly CandidateSelection[],
  activeStreamIds: readonly string[]
): CandidateSelectionEligibilityError | null {
  const requested = new Set(selections.flatMap((item) => item.schoolStreamId ? [item.schoolStreamId] : []));
  const active = new Set(activeStreamIds);
  return [...requested].every((id) => active.has(id))
    ? null
    : "stream_unavailable";
}

/** Prevents adding a learner who is already selected for this school participation. */
export function validateNoExistingCandidateSelection(
  selections: readonly CandidateSelection[],
  alreadySelectedLearnerIds: readonly string[]
): CandidateSelectionEligibilityError | null {
  const existing = new Set(alreadySelectedLearnerIds);
  return selections.some((item) => existing.has(item.learnerId))
    ? "already_selected"
    : null;
}
