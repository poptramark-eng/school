export const REPORT_CANDIDATE_PAGE_SIZE = 100;
const MAX_REPORT_CANDIDATE_PAGE = 100_000;

export function parseReportCandidatePage(value: unknown): number {
  const parsed = typeof value === "number" ? value : typeof value === "string" && value.trim() ? Number(value) : 1;
  if (!Number.isSafeInteger(parsed) || parsed < 1) return 1;
  return Math.min(parsed, MAX_REPORT_CANDIDATE_PAGE);
}

export function getReportCandidatePageCount(total: number): number {
  if (!Number.isSafeInteger(total) || total < 0) return 1;
  return Math.max(1, Math.ceil(total / REPORT_CANDIDATE_PAGE_SIZE));
}
