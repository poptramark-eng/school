import { normalizeLearnerIdentifier } from "../schools/validation";

export type WorkbookIdentityCandidate = {
  learnerId: string;
  normalizedIdentifier: string;
  displayName: string;
  genderCode: string | null;
};

export type WorkbookIdentityMatch = {
  status: "MATCHED" | "MISSING_IDENTIFIER" | "NOT_SELECTED" | "AMBIGUOUS_NAME";
  learnerId: string | null;
  method: "IDENTIFIER" | "NAME" | "NAME_AND_GENDER" | null;
};

function normalizeName(value: string): string {
  return value.trim().replace(/\\s+/g, " ").toLocaleLowerCase("en");
}

export function normalizeGenderCode(value: string | null | undefined): string | null {
  const normalized = (value ?? "").trim().replace(/[\\s._-]+/g, "").toUpperCase();
  if (!normalized) return null;
  if (["B", "BOY", "MALE", "M"].includes(normalized)) return "M";
  if (["G", "GIRL", "FEMALE", "F"].includes(normalized)) return "F";
  return normalized;
}

/**
 * Prefer a real learner identifier. If the source has none, only auto-match
 * an exact normalized name (and gender when supplied) when that match is unique
 * inside the already-authorized school and grade candidate set.
 */
export function resolveWorkbookIdentity(
  input: { learnerIdentifier: string; learnerName: string; genderCode: string },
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

  const gender = normalizeGenderCode(input.genderCode);
  const matches = candidates.filter((candidate) =>
    normalizeName(candidate.displayName) === name &&
    (!gender || normalizeGenderCode(candidate.genderCode) === gender)
  );
  if (matches.length > 1) return { status: "AMBIGUOUS_NAME", learnerId: null, method: null };
  if (matches.length === 0) return { status: "NOT_SELECTED", learnerId: null, method: null };

  return {
    status: "MATCHED",
    learnerId: matches[0].learnerId,
    method: gender ? "NAME_AND_GENDER" : "NAME"
  };
}
