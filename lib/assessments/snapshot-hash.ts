export type SnapshotHashRow = {
  candidateId: string;
  total: string | null;
  completenessState: string;
  rankValues: unknown;
  resultSnapshot: unknown;
};

export type SnapshotHashAggregate = {
  groupingKey: Record<string, unknown>;
  measureCode: string;
  numerator: string | null;
  denominator: number | null;
  value: string | null;
};

function stableValue(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(stableValue);
  if (value && typeof value === "object") {
    return Object.fromEntries(Object.entries(value as Record<string, unknown>)
      .sort(([left], [right]) => left.localeCompare(right))
      .map(([key, child]) => [key, stableValue(child)]));
  }
  return value;
}

export function stableJson(value: unknown): string {
  return JSON.stringify(stableValue(value));
}

function decimal3(value: string | null): string | null {
  if (value === null) return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed.toFixed(3) : value;
}

export function canonicalSnapshotPayload(
  sourceManifest: Record<string, unknown>,
  rows: SnapshotHashRow[],
  aggregates: SnapshotHashAggregate[]
): Record<string, unknown> {
  return {
    sourceManifest,
    rows: rows.map((row) => ({ ...row, total: decimal3(row.total) }))
      .sort((left, right) => left.candidateId.localeCompare(right.candidateId)),
    aggregates: aggregates.map((row) => ({
      ...row, numerator: decimal3(row.numerator), value: decimal3(row.value)
    })).sort((left, right) =>
      stableJson(left.groupingKey).localeCompare(stableJson(right.groupingKey)) ||
      left.measureCode.localeCompare(right.measureCode)
    )
  };
}

export async function calculateSnapshotHash(
  sourceManifest: Record<string, unknown>,
  rows: SnapshotHashRow[],
  aggregates: SnapshotHashAggregate[]
): Promise<string> {
  const digest = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(stableJson(canonicalSnapshotPayload(sourceManifest, rows, aggregates)))
  );
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
}


export function isSupportedSnapshotHashVersion(value: unknown): value is 2 | 3 {
  return value === 2 || value === 3;
}
