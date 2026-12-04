export type CouncilIdentityRow = {
  learnerId: string | null;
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
  const schoolsByLearner = new Map<string, Set<string>>();
  for (const row of rows) {
    if (!row.learnerId) continue;
    const schools = schoolsByLearner.get(row.learnerId) ?? new Set<string>();
    schools.add(row.participationId);
    schoolsByLearner.set(row.learnerId, schools);
  }
  const conflicts = new Set<string>();
  for (const row of rows) {
    if (row.learnerId && (schoolsByLearner.get(row.learnerId)?.size ?? 0) > 1) conflicts.add(row.rowReference);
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
  const firstByCandidate = new Map<string, { markSignature: string; rowReference: string }>();
  const conflicts = new Map<string, "DUPLICATE_SOURCE_ROW" | "CONFLICTING_DUPLICATE_ROW">();
  for (const row of rows) {
    const first = firstByCandidate.get(row.candidateKey);
    if (!first) {
      firstByCandidate.set(row.candidateKey, { markSignature: row.markSignature, rowReference: row.rowReference });
      continue;
    }
    const kind = classifyDuplicateSourceRow(first.markSignature, row.markSignature);
    conflicts.set(first.rowReference, kind);
    conflicts.set(row.rowReference, kind);
  }
  return conflicts;
}
