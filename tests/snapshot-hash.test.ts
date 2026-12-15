import assert from "node:assert/strict";
import test from "node:test";
import { calculateSnapshotHash, canonicalSnapshotPayload, isSupportedSnapshotHashVersion } from "../lib/modules/reporting-publication/index.ts";

const manifest = { assessmentId: "assessment-1", snapshotHashVersion: 2 };
const rows = [
  { candidateId: "b", total: "90.000", completenessState: "COMPLETE", rankValues: { rank: 2 }, resultSnapshot: { learner: "B" } },
  { candidateId: "a", total: "95.000", completenessState: "COMPLETE", rankValues: { rank: 1 }, resultSnapshot: { learner: "A" } }
];
const aggregates = [
  { groupingKey: { scope: "GRADE", gradeId: "g1" }, measureCode: "total_mean", numerator: "185.000", denominator: 2, value: "92.500" },
  { groupingKey: { scope: "GRADE", gradeId: "g1" }, measureCode: "candidate_count", numerator: null, denominator: null, value: "2" }
];

test("canonical snapshot payload is independent of database row order", () => {
  const first = canonicalSnapshotPayload(manifest, rows, aggregates);
  const second = canonicalSnapshotPayload(manifest, [...rows].reverse(), [...aggregates].reverse());
  assert.deepEqual(first, second);
});

test("snapshot hash changes when candidate data changes", async () => {
  const original = await calculateSnapshotHash(manifest, rows, aggregates);
  const changed = await calculateSnapshotHash(manifest, [
    { ...rows[0], total: "89.000" }, rows[1]
  ], aggregates);
  assert.notEqual(original, changed);
});

test("snapshot hash is stable across row order", async () => {
  const first = await calculateSnapshotHash(manifest, rows, aggregates);
  const second = await calculateSnapshotHash(manifest, [...rows].reverse(), [...aggregates].reverse());
  assert.equal(first, second);
});


test("publication accepts legacy and current immutable snapshot hash versions", () => {
  assert.equal(isSupportedSnapshotHashVersion(2), true);
  assert.equal(isSupportedSnapshotHashVersion(3), true);
  assert.equal(isSupportedSnapshotHashVersion(1), false);
  assert.equal(isSupportedSnapshotHashVersion(4), false);
  assert.equal(isSupportedSnapshotHashVersion(null), false);
});
