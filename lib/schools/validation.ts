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

export type ManualResultInput = {
  markState: "RECORDED" | "MISSING" | "EXEMPT" | "NOT_ASSESSED";
  numericMark: string | null;
};

export function parseManualResultInput(input: {
  markState: unknown;
  numericMark: unknown;
  maxMark: string;
}): ManualResultInput | null {
  const markState = String(input.markState ?? "");
  const rawMark = String(input.numericMark ?? "").trim();

  if (markState === "RECORDED") {
    if (!rawMark || !/^\d+(?:\.\d{1,3})?$/.test(rawMark)) return null;
    const numericMark = Number(rawMark);
    const maxMark = Number(input.maxMark);
    if (!Number.isFinite(numericMark) || !Number.isFinite(maxMark)) return null;
    if (numericMark < 0 || numericMark > maxMark) return null;
    return { markState, numericMark: numericMark.toFixed(3).replace(/\.?(0+)$/, "") };
  }

  if (markState === "MISSING" || markState === "EXEMPT" || markState === "NOT_ASSESSED") {
    return { markState, numericMark: null };
  }

  return null;
}

export function getCandidateCompleteness(
  requiredStates: Array<"RECORDED" | "MISSING" | "EXEMPT" | "NOT_ASSESSED" | "INVALID">
): "NOT_STARTED" | "INCOMPLETE" | "COMPLETE" {
  if (requiredStates.length === 0 || requiredStates.every((state) => state === "MISSING")) return "NOT_STARTED";
  return requiredStates.every((state) => state === "RECORDED" || state === "EXEMPT" || state === "NOT_ASSESSED")
    ? "COMPLETE"
    : "INCOMPLETE";
}
