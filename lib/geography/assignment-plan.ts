export type GeographyAssignmentRecord = {
  id: string;
  geographyNodeId: string;
  validFrom: Date;
  validTo: Date | null;
};

export type GeographyAssignmentPlan =
  | { kind: "CREATE" }
  | { kind: "UNCHANGED"; assignmentId: string }
  | { kind: "EXTEND"; assignmentId: string; validTo: Date | null }
  | { kind: "REPLACE"; assignmentId: string; closeAt: Date }
  | { kind: "CONFLICT"; reason: "MULTIPLE_OVERLAPS" | "BACKDATED_CHANGE" };

function overlaps(start: Date, end: Date | null, otherStart: Date, otherEnd: Date | null): boolean {
  const infinity = new Date("9999-12-31T23:59:59.999Z");
  return start < (otherEnd ?? infinity) && otherStart < (end ?? infinity);
}

export function planGeographyAssignment(input: {
  existing: GeographyAssignmentRecord[];
  geographyNodeId: string;
  validFrom: Date;
  validTo: Date | null;
}): GeographyAssignmentPlan {
  const overlapping = input.existing.filter((item) =>
    overlaps(input.validFrom, input.validTo, item.validFrom, item.validTo)
  );
  if (overlapping.length > 1) return { kind: "CONFLICT", reason: "MULTIPLE_OVERLAPS" };
  const current = overlapping[0];
  if (!current) return { kind: "CREATE" };

  if (current.geographyNodeId === input.geographyNodeId) {
    if (current.validFrom > input.validFrom) return { kind: "CONFLICT", reason: "BACKDATED_CHANGE" };
    const alreadyCovers = current.validTo === null ||
      (input.validTo !== null && current.validTo >= input.validTo);
    if (alreadyCovers) return { kind: "UNCHANGED", assignmentId: current.id };
    return { kind: "EXTEND", assignmentId: current.id, validTo: input.validTo };
  }

  if (current.validFrom >= input.validFrom) return { kind: "CONFLICT", reason: "BACKDATED_CHANGE" };
  return { kind: "REPLACE", assignmentId: current.id, closeAt: input.validFrom };
}
