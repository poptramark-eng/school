export type CouncilIdentityRow = {
  learnerId: string | null;
  identityKey?: string | null;
  participationId: string;
  rowReference: string;
};

export function candidateScopeKey(participationId: string, gradeId: string, normalizedIdentifier: string): string {
  return participationId + ":" + gradeId + ":" + normalizedIdentifier;
}

export function candidateGradeScopeKey(participationId: string, gradeId: string): string {
  return participationId + ":" + gradeId;
}

export function classifyDuplicateSourceRow(firstMarkSignature: string, nextMarkSignature: string):
  "DUPLICATE_SOURCE_ROW" | "CONFLICTING_DUPLICATE_ROW" {
  return firstMarkSignature === nextMarkSignature ? "DUPLICATE_SOURCE_ROW" : "CONFLICTING_DUPLICATE_ROW";
}

export function findCrossSchoolIdentityConflictRows(rows: CouncilIdentityRow[]): Set<string> {
  const schoolsByIdentity = new Map<string, Set<string>>();
  const identityFor = (row: CouncilIdentityRow) => row.identityKey?.trim() || row.learnerId;
  for (const row of rows) {
    const identity = identityFor(row);
    if (!identity) continue;
    const schools = schoolsByIdentity.get(identity) ?? new Set<string>();
    schools.add(row.participationId);
    schoolsByIdentity.set(identity, schools);
  }
  const conflicts = new Set<string>();
  for (const row of rows) {
    const identity = identityFor(row);
    if (identity && (schoolsByIdentity.get(identity)?.size ?? 0) > 1) conflicts.add(row.rowReference);
  }
  return conflicts;
}

export type CouncilSourceRowSignature = {
  candidateKey: string;
  markSignature: string;
  rowReference: string;
};

export function findDuplicateSourceRowConflicts(
  rows: CouncilSourceRowSignature[]
): Map<string, "DUPLICATE_SOURCE_ROW" | "CONFLICTING_DUPLICATE_ROW"> {
  const groups = new Map<string, CouncilSourceRowSignature[]>();
  for (const row of rows) {
    const group = groups.get(row.candidateKey) ?? [];
    group.push(row);
    groups.set(row.candidateKey, group);
  }
  const conflicts = new Map<string, "DUPLICATE_SOURCE_ROW" | "CONFLICTING_DUPLICATE_ROW">();
  for (const group of groups.values()) {
    if (group.length < 2) continue;
    const firstSignature = group[0].markSignature;
    const kind = group.every((row) => row.markSignature === firstSignature)
      ? "DUPLICATE_SOURCE_ROW"
      : "CONFLICTING_DUPLICATE_ROW";
    for (const row of group) conflicts.set(row.rowReference, kind);
  }
  return conflicts;
}

export function hasCompleteSheetClassification(
  visibleSheetIndexes: number[],
  includedSheetIndexes: number[],
  ignoredSheetIndexes: number[]
): boolean {
  const visible = new Set(visibleSheetIndexes);
  const included = new Set(includedSheetIndexes);
  const ignored = new Set(ignoredSheetIndexes);
  if (visible.size !== visibleSheetIndexes.length ||
      included.size !== includedSheetIndexes.length ||
      ignored.size !== ignoredSheetIndexes.length) return false;
  if ([...included].some((index) => !visible.has(index)) ||
      [...ignored].some((index) => !visible.has(index))) return false;
  if ([...included].some((index) => ignored.has(index))) return false;
  return included.size + ignored.size === visible.size &&
    [...visible].every((index) => included.has(index) || ignored.has(index));
}
