export const REPORT_CANDIDATE_PAGE_SIZE = 25;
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

export function calculateCandidateAverage(
  areas: ReadonlyArray<{ required: boolean; markState: string; numericMark: string | null }>
): string | null {
  const recordedMarks = areas
    .filter((area) => area.required && area.markState === "RECORDED" && area.numericMark !== null)
    .map((area) => Number(area.numericMark))
    .filter(Number.isFinite);
  if (!recordedMarks.length) return null;
  const totalMilli = recordedMarks.reduce((sum, mark) => sum + Math.round(mark * 1000), 0);
  return (Math.round(totalMilli / recordedMarks.length) / 1000).toFixed(3);
}
