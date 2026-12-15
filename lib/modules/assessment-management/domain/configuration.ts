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
