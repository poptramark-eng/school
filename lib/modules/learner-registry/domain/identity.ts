export type SchoolLearnerInput = {
  learnerIdentifier: string;
  displayName: string;
  genderCode: "MALE" | "FEMALE" | "OTHER" | null;
};

export function normalizeLearnerIdentifier(value: string): string {
  return value.trim().replace(/\s+/g, "").toUpperCase();
}

export function parseSchoolLearnerInput(input: {
  learnerIdentifier: unknown;
  displayName: unknown;
  genderCode?: unknown;
}): SchoolLearnerInput | null {
  const learnerIdentifier = String(input.learnerIdentifier ?? "").trim().replace(/\s+/g, " ");
  const displayName = String(input.displayName ?? "").trim().replace(/\s+/g, " ");
  const normalizedIdentifier = normalizeLearnerIdentifier(learnerIdentifier);
  const rawGenderCode = String(input.genderCode ?? "").trim().toUpperCase();
  if (rawGenderCode && !["MALE", "FEMALE", "OTHER"].includes(rawGenderCode)) return null;
  const genderCode = rawGenderCode ? rawGenderCode as "MALE" | "FEMALE" | "OTHER" : null;

  if (!normalizedIdentifier || normalizedIdentifier.length > 64) return null;
  if (displayName.length < 2 || displayName.length > 160) return null;

  return { learnerIdentifier, displayName, genderCode };
}

/** Compare identity display names using the same normalisation as enrolment. */
export function learnerNamesMatch(existingName: string, suppliedName: string): boolean {
  return existingName.trim().replace(/\s+/g, " ").toLocaleLowerCase("en") ===
    suppliedName.trim().replace(/\s+/g, " ").toLocaleLowerCase("en");
}
