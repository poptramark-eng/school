export type LearnerEnrolmentSnapshot = {
  id: string;
  schoolId: string;
  startsOn: Date;
  status: string;
};

export type LearnerEnrolmentDecision =
  | { kind: "CREATE" }
  | { kind: "ALREADY_ENROLLED"; enrolmentId: string }
  | { kind: "CONFLICT" };

/**
 * Decide whether an identity can be added to a school's active register.
 * The caller supplies the records selected under the existing transaction
 * and advisory lock; persistence and audit remain application concerns.
 */
export function decideLearnerEnrolment(input: {
  existing: LearnerEnrolmentSnapshot[];
  schoolId: string;
  effectiveDate: Date;
}): LearnerEnrolmentDecision {
  const sameSchool = input.existing.find((item) =>
    item.schoolId === input.schoolId &&
    item.status === "ACTIVE" &&
    item.startsOn <= input.effectiveDate
  );
  if (sameSchool) return { kind: "ALREADY_ENROLLED", enrolmentId: sameSchool.id };
  if (input.existing.length > 0) return { kind: "CONFLICT" };
  return { kind: "CREATE" };
}
