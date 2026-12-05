export const MAX_REPORT_NARRATIVE_CHARACTERS = 5000;

export type ReportNarrativeValidation =
  | { ok: true; content: string }
  | { ok: false; reason: "invalid_type" | "too_long" };

export function validateReportNarrative(value: unknown): ReportNarrativeValidation {
  if (typeof value !== "string") return { ok: false, reason: "invalid_type" };
  const content = value.replace(/\r\n?/g, "\n").trim();
  if (content.length > MAX_REPORT_NARRATIVE_CHARACTERS) return { ok: false, reason: "too_long" };
  return { ok: true, content };
}
