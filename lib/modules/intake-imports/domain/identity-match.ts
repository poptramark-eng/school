import { normalizeLearnerIdentifier } from "../../learner-registry/index.ts";

export type WorkbookIdentityCandidate = {
  learnerId: string;
  normalizedIdentifier: string;
  displayName: string;
};

export type WorkbookIdentityMatch = {
  status: "MATCHED" | "MISSING_IDENTIFIER" | "NOT_SELECTED" | "AMBIGUOUS_NAME";
  learnerId: string | null;
  method: "IDENTIFIER" | "NAME" | null;
};

function normalizeName(value: string): string {
  return value.trim().replace(/\s+/g, " ").toLocaleLowerCase("en");
}

/**
 * Prefer a real learner identifier. Without one, match an exact normalized
 * name only when exactly one candidate exists in the authorized school/grade
 * candidate set. Duplicate names are always sent to manual review.
 */
export function resolveWorkbookIdentity(
  input: { learnerIdentifier: string; learnerName: string },
  candidates: WorkbookIdentityCandidate[]
): WorkbookIdentityMatch {
  const identifier = normalizeLearnerIdentifier(input.learnerIdentifier);
  if (identifier) {
    const match = candidates.find((candidate) => candidate.normalizedIdentifier === identifier);
    return match
      ? { status: "MATCHED", learnerId: match.learnerId, method: "IDENTIFIER" }
      : { status: "NOT_SELECTED", learnerId: null, method: null };
  }

  const name = normalizeName(input.learnerName);
  if (!name) return { status: "MISSING_IDENTIFIER", learnerId: null, method: null };

  const matches = candidates.filter((candidate) => normalizeName(candidate.displayName) === name);
  if (matches.length > 1) return { status: "AMBIGUOUS_NAME", learnerId: null, method: null };
  if (matches.length === 0) return { status: "NOT_SELECTED", learnerId: null, method: null };

  return { status: "MATCHED", learnerId: matches[0].learnerId, method: "NAME" };
}
