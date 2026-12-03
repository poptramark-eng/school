export type OpenAssessmentParticipant = {
  status: "INVITED" | "ACCEPTED" | "DECLINED" | "ACTIVE" | "WITHDRAWN";
  requiredSubmission: boolean;
  affiliationActive: boolean;
  schoolActive: boolean;
  gradeIds: string[];
};

export type AssessmentOpenBlocker =
  | "not_configured"
  | "invalid_window"
  | "outside_window"
  | "no_required_schools"
  | "inactive_affiliation"
  | "schools_pending"
  | "missing_learning_areas"
  | "incomplete_grade_coverage";

export function getAssessmentOpenBlocker(input: {
  status: string;
  startsAt: Date | null;
  closesAt: Date | null;
  now: Date;
  gradeIds: string[];
  gradeIdsWithAreas: ReadonlySet<string>;
  participants: OpenAssessmentParticipant[];
}): AssessmentOpenBlocker | null {
  if (input.status !== "CONFIGURED") return "not_configured";
  if (!input.startsAt || !input.closesAt || input.startsAt.getTime() >= input.closesAt.getTime()) return "invalid_window";
  if (input.now.getTime() < input.startsAt.getTime() || input.now.getTime() >= input.closesAt.getTime()) return "outside_window";
  if (!input.gradeIds.length || input.gradeIds.some((id) => !input.gradeIdsWithAreas.has(id))) return "missing_learning_areas";

  const required = input.participants.filter((participant) => participant.requiredSubmission && participant.status !== "WITHDRAWN" && participant.status !== "DECLINED");
  if (!required.length) return "no_required_schools";
  if (required.some((participant) => !participant.affiliationActive || !participant.schoolActive)) return "inactive_affiliation";
  if (required.some((participant) => participant.status !== "ACCEPTED" && participant.status !== "ACTIVE")) return "schools_pending";

  const coveredGrades = new Set<string>();
  for (const participant of required) {
    if (!participant.gradeIds.length) return "incomplete_grade_coverage";
    for (const gradeId of participant.gradeIds) coveredGrades.add(gradeId);
  }
  if (input.gradeIds.some((gradeId) => !coveredGrades.has(gradeId))) return "incomplete_grade_coverage";
  return null;
}


export type AssessmentCloseBlocker = "not_open" | "missing_close_time" | "before_close";

export function getAssessmentCloseBlocker(input: {
  status: string;
  closesAt: Date | null;
  now: Date;
}): AssessmentCloseBlocker | null {
  if (input.status !== "OPEN") return "not_open";
  if (!input.closesAt) return "missing_close_time";
  if (input.now.getTime() < input.closesAt.getTime()) return "before_close";
  return null;
}
