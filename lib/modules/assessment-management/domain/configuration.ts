export type AssessmentWindow = { startsAt: Date; closesAt: Date };

function partsInTimeZone(date: Date, timeZone: string) {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone, year: "numeric", month: "2-digit", day: "2-digit",
    hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23"
  }).formatToParts(date);
  return Object.fromEntries(parts.map((part) => [part.type, part.value]));
}

export function parseCouncilLocalDateTime(value: string, timeZone: string): Date | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/.exec(value);
  if (!match) return null;
  const [, year, month, day, hour, minute] = match;
  const target = Date.UTC(Number(year), Number(month) - 1, Number(day), Number(hour), Number(minute));
  const calendarCheck = new Date(target);
  if (calendarCheck.getUTCFullYear() !== Number(year) || calendarCheck.getUTCMonth() !== Number(month) - 1 || calendarCheck.getUTCDate() !== Number(day) || Number(hour) > 23 || Number(minute) > 59) return null;
  let candidate = target;
  try {
    for (let attempt = 0; attempt < 3; attempt += 1) {
      const parts = partsInTimeZone(new Date(candidate), timeZone);
      const represented = Date.UTC(Number(parts.year), Number(parts.month) - 1, Number(parts.day), Number(parts.hour), Number(parts.minute), Number(parts.second));
      const difference = target - represented;
      if (difference === 0) break;
      candidate += difference;
    }
    const verified = partsInTimeZone(new Date(candidate), timeZone);
    if (Number(verified.year) !== Number(year) || Number(verified.month) !== Number(month) || Number(verified.day) !== Number(day) || Number(verified.hour) !== Number(hour) || Number(verified.minute) !== Number(minute)) return null;
    return new Date(candidate);
  } catch {
    return null;
  }
}

export function parseAssessmentWindow(startsAt: unknown, closesAt: unknown, timeZone: string): AssessmentWindow | null {
  const start = parseCouncilLocalDateTime(String(startsAt ?? ""), timeZone);
  const close = parseCouncilLocalDateTime(String(closesAt ?? ""), timeZone);
  if (!start || !close || start.getTime() >= close.getTime()) return null;
  return { startsAt: start, closesAt: close };
}

export function normaliseLearningArea(nameValue: unknown): { name: string; code: string } | null {
  const name = String(nameValue ?? "").trim().replace(/\s+/g, " ");
  if (name.length < 2 || name.length > 100) return null;
  const code = name.normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toUpperCase().replace(/[^A-Z0-9]+/g, "_").replace(/^_+|_+$/g, "").slice(0, 40).replace(/_+$/g, "");
  if (!code) return null;
  return { name, code };
}

export type SchoolGradeSelection = { councilSchoolId: string; assessmentGradeId: string };

export function parseSchoolGradeSelections(values: unknown[], validSchoolIds: ReadonlySet<string>, validGradeIds: ReadonlySet<string>): SchoolGradeSelection[] | null {
  const selections = new Map<string, SchoolGradeSelection>();
  for (const raw of values) {
    const value = String(raw ?? "");
    const separator = value.indexOf(":");
    if (separator < 1 || separator !== value.lastIndexOf(":")) return null;
    const councilSchoolId = value.slice(0, separator);
    const assessmentGradeId = value.slice(separator + 1);
    if (!validSchoolIds.has(councilSchoolId) || !validGradeIds.has(assessmentGradeId)) return null;
    selections.set(councilSchoolId + ":" + assessmentGradeId, { councilSchoolId, assessmentGradeId });
  }
  return selections.size ? [...selections.values()] : null;
}

export function isAssessmentConfigurationComplete(input: {
  gradeIds: string[];
  gradeIdsWithAreas: ReadonlySet<string>;
  schoolIds: string[];
  schoolGradePairs: Array<{ councilSchoolId: string; assessmentGradeId: string }>;
  startsAt: Date | null;
  closesAt: Date | null;
}): boolean {
  if (!input.gradeIds.length || !input.schoolIds.length || !input.startsAt || !input.closesAt) return false;
  if (input.startsAt.getTime() >= input.closesAt.getTime()) return false;
  if (input.gradeIds.some((id) => !input.gradeIdsWithAreas.has(id))) return false;
  const schoolsWithGrades = new Set(input.schoolGradePairs.map((pair) => pair.councilSchoolId));
  const selectedGrades = new Set(input.schoolGradePairs.map((pair) => pair.assessmentGradeId));
  return input.schoolIds.every((id) => schoolsWithGrades.has(id)) && input.gradeIds.every((id) => selectedGrades.has(id));
}
export type AssessmentLearningAreaScoring = { maxMark: string; required: boolean };

export function parseAssessmentLearningAreaScoring(input: {
  maxMark: unknown;
  required: unknown;
}): AssessmentLearningAreaScoring | null {
  const rawMaxMark = String(input.maxMark ?? "").trim();
  if (!/^(?:0|[1-9][0-9]{0,4})(?:[.][0-9]{1,3})?$/.test(rawMaxMark)) return null;
  const numericMaxMark = Number(rawMaxMark);
  if (!Number.isFinite(numericMaxMark) || numericMaxMark <= 0 || numericMaxMark > 99_999.999) return null;
  if (typeof input.required !== "boolean") return null;
  return { maxMark: numericMaxMark.toFixed(3).replace(/0+$/, "").replace(/[.]$/, ""), required: input.required };
}

export type AssessmentConfigurationReopenBlocker =
  | "not_configured"
  | "submission_exists"
  | "pending_imports";

/**
 * Reopening is a recovery transition only before any school has started
 * submission or an import batch is still being processed.
 */
export function getAssessmentConfigurationReopenBlocker(input: {
  status: string;
  hasSubmission: boolean;
  hasPendingImport: boolean;
}): AssessmentConfigurationReopenBlocker | null {
  if (input.status !== "CONFIGURED") return "not_configured";
  if (input.hasSubmission) return "submission_exists";
  if (input.hasPendingImport) return "pending_imports";
  return null;
}


export type AssessmentSchoolGradeScopeBlocker =
  | "not_editable"
  | "no_school_grade"
  | "school_without_grade"
  | "grade_without_school"
  | "scope_in_use";

export type AssessmentSchoolGradeScopePlan = {
  added: SchoolGradeSelection[];
  removed: SchoolGradeSelection[];
};

/**
 * Plans a pre-opening school/grade scope correction without discarding a
 * school's last eligible grade or leaving an assessment grade uncovered.
 * Persistence adapters separately protect pairs with candidate/import data.
 */
export function planAssessmentSchoolGradeScopeChange(input: {
  status: string;
  gradeIds: readonly string[];
  currentPairs: readonly SchoolGradeSelection[];
  nextPairs: readonly SchoolGradeSelection[];
  protectedSchoolIds?: ReadonlySet<string>;
  protectedPairKeys?: ReadonlySet<string>;
}): { ok: true; plan: AssessmentSchoolGradeScopePlan } | { ok: false; blocker: AssessmentSchoolGradeScopeBlocker } {
  if (input.status !== "DRAFT" && input.status !== "CONFIGURED") {
    return { ok: false, blocker: "not_editable" };
  }

  const key = (pair: SchoolGradeSelection) => pair.councilSchoolId + ":" + pair.assessmentGradeId;
  const current = new Map(input.currentPairs.map((pair) => [key(pair), pair]));
  const next = new Map(input.nextPairs.map((pair) => [key(pair), pair]));
  if (!next.size) return { ok: false, blocker: "no_school_grade" };

  const nextSchools = new Set([...next.values()].map((pair) => pair.councilSchoolId));
  const nextGrades = new Set([...next.values()].map((pair) => pair.assessmentGradeId));
  const currentSchools = new Set([...current.values()].map((pair) => pair.councilSchoolId));

  if ([...currentSchools].some((schoolId) => !nextSchools.has(schoolId))) {
    return { ok: false, blocker: "school_without_grade" };
  }
  if (input.gradeIds.some((gradeId) => !nextGrades.has(gradeId))) {
    return { ok: false, blocker: "grade_without_school" };
  }

  const added = [...next].filter(([pairKey]) => !current.has(pairKey)).map(([, pair]) => pair);
  const removed = [...current].filter(([pairKey]) => !next.has(pairKey)).map(([, pair]) => pair);
  const protectedSchools = input.protectedSchoolIds ?? new Set<string>();
  const protectedPairs = input.protectedPairKeys ?? new Set<string>();
  if (
    [...added, ...removed].some((pair) => protectedSchools.has(pair.councilSchoolId)) ||
    removed.some((pair) => protectedPairs.has(key(pair)))
  ) {
    return { ok: false, blocker: "scope_in_use" };
  }

  return { ok: true, plan: { added, removed } };
}


export type AssessmentSchoolWithdrawalParticipant = {
  councilSchoolId: string;
  status: string;
  requiredSubmission: boolean;
  gradeIds: readonly string[];
  affiliationActive: boolean;
  schoolActive: boolean;
};

export type AssessmentSchoolWithdrawalBlocker =
  | "not_editable"
  | "participation_not_active"
  | "scope_in_use"
  | "last_school"
  | "grade_without_school";

export type AssessmentSchoolWithdrawalPlan = {
  remainingSchoolIds: string[];
};

/**
 * Plans a pre-opening withdrawal without deleting participation, grade,
 * candidate, submission or import history. The persistence adapter must
 * enforce the protected-record flags inside the same transaction.
 */
export function planAssessmentSchoolWithdrawal(input: {
  status: string;
  targetCouncilSchoolId: string;
  gradeIds: readonly string[];
  participants: readonly AssessmentSchoolWithdrawalParticipant[];
  hasCandidates: boolean;
  hasSubmission: boolean;
  hasImports: boolean;
}): { ok: true; plan: AssessmentSchoolWithdrawalPlan } | { ok: false; blocker: AssessmentSchoolWithdrawalBlocker } {
  if (input.status !== "DRAFT" && input.status !== "CONFIGURED") {
    return { ok: false, blocker: "not_editable" };
  }
  const target = input.participants.find((item) => item.councilSchoolId === input.targetCouncilSchoolId);
  if (!target || !["INVITED", "ACCEPTED", "ACTIVE"].includes(target.status)) {
    return { ok: false, blocker: "participation_not_active" };
  }
  if (input.hasCandidates || input.hasSubmission || input.hasImports) {
    return { ok: false, blocker: "scope_in_use" };
  }
  const remaining = input.participants.filter((item) =>
    item.councilSchoolId !== input.targetCouncilSchoolId &&
    ["INVITED", "ACCEPTED", "ACTIVE"].includes(item.status) &&
    item.requiredSubmission &&
    item.affiliationActive &&
    item.schoolActive
  );
  if (!remaining.length) return { ok: false, blocker: "last_school" };
  if (input.gradeIds.some((gradeId) => !remaining.some((item) => item.gradeIds.includes(gradeId)))) {
    return { ok: false, blocker: "grade_without_school" };
  }
  return { ok: true, plan: { remainingSchoolIds: remaining.map((item) => item.councilSchoolId) } };
}
