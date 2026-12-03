export type SubmissionCandidateReadiness = {
  completenessState: string;
  requiredMarkStates: string[];
};

export type SubmissionBlocker =
  | "NO_CANDIDATES"
  | "CANDIDATE_RESULTS_MISSING"
  | "INCOMPLETE_RESULTS";

const COMPLETE_MARK_STATES = new Set(["RECORDED", "EXEMPT", "NOT_ASSESSED"]);

export function getSubmissionBlocker(
  candidateCount: number,
  candidateResults: SubmissionCandidateReadiness[]
): SubmissionBlocker | null {
  if (candidateCount < 1) return "NO_CANDIDATES";
  if (candidateResults.length !== candidateCount) return "CANDIDATE_RESULTS_MISSING";

  for (const candidate of candidateResults) {
    if (
      candidate.completenessState !== "COMPLETE" ||
      candidate.requiredMarkStates.length === 0 ||
      candidate.requiredMarkStates.some((state) => !COMPLETE_MARK_STATES.has(state))
    ) {
      return "INCOMPLETE_RESULTS";
    }
  }

  return null;
}
