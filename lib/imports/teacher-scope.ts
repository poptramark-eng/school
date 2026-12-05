export type TeachingAssignmentScope = {
  assessmentLearningAreaId: string;
  schoolStreamId: string | null;
  learningArea: { assessmentGradeId: string };
};

/**
 * A null stream assignment applies to every stream for that learning area.
 * A stream-specific assignment never grants access to another stream.
 */
export function isLearningAreaAssigned(
  assignments: readonly TeachingAssignmentScope[],
  areaId: string,
  gradeId: string,
  streamId: string | null
): boolean {
  return assignments.some((assignment) =>
    assignment.assessmentLearningAreaId === areaId &&
    assignment.learningArea.assessmentGradeId === gradeId &&
    (assignment.schoolStreamId === null || assignment.schoolStreamId === streamId)
  );
}
