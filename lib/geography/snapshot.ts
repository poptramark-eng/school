export const GEOGRAPHY_LEVELS = ["REGION", "COUNTY", "SUBCOUNTY", "ZONE", "CLUSTER"] as const;

export type GeographyLevel = (typeof GEOGRAPHY_LEVELS)[number];
export type GeographySnapshotStatus = "COMPLETE" | "INCOMPLETE" | "UNASSIGNED" | "INVALID";

export type GeographySnapshotInput = {
  assignmentId: string;
  nodeId: string;
  level: GeographyLevel;
  code: string;
  name: string;
  sourceVersion: string;
  parentNodeId: string | null;
  validFrom: Date;
  validTo: Date | null;
};

export type GeographySnapshotNode = {
  assignmentId: string;
  nodeId: string;
  level: GeographyLevel;
  code: string;
  name: string;
  sourceVersion: string;
  parentNodeId: string | null;
  validFrom: string;
  validTo: string | null;
};

export type GeographySnapshotV1 = {
  schemaVersion: 1;
  effectiveAt: string;
  capturedAt: string;
  status: GeographySnapshotStatus;
  missingLevels: GeographyLevel[];
  issues: string[];
  levels: Record<GeographyLevel, GeographySnapshotNode | null>;
};

function isEffectiveAt(assignment: GeographySnapshotInput, effectiveAt: Date): boolean {
  return assignment.validFrom.getTime() <= effectiveAt.getTime() &&
    (assignment.validTo === null || assignment.validTo.getTime() > effectiveAt.getTime());
}

function toSnapshotNode(assignment: GeographySnapshotInput): GeographySnapshotNode {
  return {
    assignmentId: assignment.assignmentId,
    nodeId: assignment.nodeId,
    level: assignment.level,
    code: assignment.code,
    name: assignment.name,
    sourceVersion: assignment.sourceVersion,
    parentNodeId: assignment.parentNodeId,
    validFrom: assignment.validFrom.toISOString(),
    validTo: assignment.validTo?.toISOString() ?? null
  };
}

export function buildSchoolGeographySnapshot(input: {
  effectiveAt: Date;
  capturedAt: Date;
  assignments: GeographySnapshotInput[];
}): GeographySnapshotV1 {
  const effectiveAt = input.effectiveAt.toISOString();
  const capturedAt = input.capturedAt.toISOString();
  const activeAssignments = input.assignments.filter((assignment) => isEffectiveAt(assignment, input.effectiveAt));
  const byLevel = new Map<GeographyLevel, GeographySnapshotInput[]>(
    GEOGRAPHY_LEVELS.map((level) => [level, []])
  );

  for (const assignment of activeAssignments) {
    byLevel.get(assignment.level)?.push(assignment);
  }

  const missingLevels = GEOGRAPHY_LEVELS.filter((level) => byLevel.get(level)?.length === 0);
  const issues: string[] = [];
  const levels = Object.fromEntries(GEOGRAPHY_LEVELS.map((level) => {
    const assignments = byLevel.get(level) ?? [];
    if (assignments.length > 1) issues.push("MULTIPLE_ASSIGNMENTS_" + level);
    const selected = assignments.length === 1 ? assignments[0] : null;
    return [level, selected ? toSnapshotNode(selected) : null];
  })) as Record<GeographyLevel, GeographySnapshotNode | null>;

  if (levels.REGION && levels.REGION.parentNodeId !== null) {
    issues.push("UNEXPECTED_PARENT_REGION");
  }

  for (let index = 1; index < GEOGRAPHY_LEVELS.length; index += 1) {
    const parentLevel = GEOGRAPHY_LEVELS[index - 1];
    const childLevel = GEOGRAPHY_LEVELS[index];
    const parent = levels[parentLevel];
    const child = levels[childLevel];
    if (parent && child && child.parentNodeId !== parent.nodeId) {
      issues.push("PARENT_CHAIN_MISMATCH_" + childLevel);
    }
  }

  const status: GeographySnapshotStatus = issues.length > 0
    ? "INVALID"
    : activeAssignments.length === 0
      ? "UNASSIGNED"
      : missingLevels.length > 0
        ? "INCOMPLETE"
        : "COMPLETE";

  return {
    schemaVersion: 1,
    effectiveAt,
    capturedAt,
    status,
    missingLevels,
    issues,
    levels
  };
}
