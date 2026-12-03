export const ASSESSMENT_GRADE_OPTIONS = [
  { code: "GRADE_1", label: "Grade 1" },
  { code: "GRADE_2", label: "Grade 2" },
  { code: "GRADE_3", label: "Grade 3" },
  { code: "GRADE_4", label: "Grade 4" },
  { code: "GRADE_5", label: "Grade 5" },
  { code: "GRADE_6", label: "Grade 6" },
  { code: "GRADE_7", label: "Grade 7" },
  { code: "GRADE_8", label: "Grade 8" },
  { code: "GRADE_9", label: "Grade 9" }
] as const;

export type AssessmentGradeCode = typeof ASSESSMENT_GRADE_OPTIONS[number]["code"];
export type CreateAssessmentInput = { title: string; periodLabel: string; gradeCodes: AssessmentGradeCode[] };

export function slugifyAssessment(title: string, periodLabel: string): string {
  const normalise = (value: string) => value.normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
  const value = [normalise(title), normalise(periodLabel)].filter(Boolean).join("-").slice(0, 90).replace(/-+$/g, "");
  return value || "assessment";
}

export function parseCreateAssessmentInput(input: { title: unknown; periodLabel: unknown; gradeCodes: unknown[] }): CreateAssessmentInput | null {
  const title = String(input.title ?? "").trim().replace(/\s+/g, " ");
  const periodLabel = String(input.periodLabel ?? "").trim().replace(/\s+/g, " ");
  if (title.length < 3 || title.length > 120) return null;
  if (periodLabel.length < 2 || periodLabel.length > 80) return null;
  const allowed = new Set<string>(ASSESSMENT_GRADE_OPTIONS.map((grade) => grade.code));
  const gradeCodes = [...new Set(input.gradeCodes.map((value) => String(value)))];
  if (gradeCodes.length === 0 || gradeCodes.some((code) => !allowed.has(code))) return null;
  return { title, periodLabel, gradeCodes: gradeCodes as AssessmentGradeCode[] };
}