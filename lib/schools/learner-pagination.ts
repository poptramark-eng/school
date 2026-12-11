export const SCHOOL_LEARNER_PAGE_SIZE = 50;
const MAX_SCHOOL_LEARNER_PAGE = 100_000;

export function parseSchoolLearnerPage(value: unknown): number {
  const parsed = typeof value === "number" ? value : typeof value === "string" && value.trim() ? Number(value) : 1;
  if (!Number.isSafeInteger(parsed) || parsed < 1) return 1;
  return Math.min(parsed, MAX_SCHOOL_LEARNER_PAGE);
}

export function getSchoolLearnerPageCount(total: number): number {
  if (!Number.isSafeInteger(total) || total < 0) return 1;
  return Math.max(1, Math.ceil(total / SCHOOL_LEARNER_PAGE_SIZE));
}
