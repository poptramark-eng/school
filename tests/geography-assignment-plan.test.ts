import assert from "node:assert/strict";
import test from "node:test";
import { planGeographyAssignment } from "../lib/geography/assignment-plan.ts";

const date = (value: string) => new Date(value + "T00:00:00.000Z");
const base = { id: "assignment-1", geographyNodeId: "cluster-a", validFrom: date("2025-01-01"), validTo: null };

test("creates a first effective-dated assignment when no period overlaps", () => {
  assert.deepEqual(planGeographyAssignment({ existing: [], geographyNodeId: "cluster-a", validFrom: date("2026-01-01"), validTo: null }), { kind: "CREATE" });
});

test("treats an already covering assignment as unchanged", () => {
  assert.deepEqual(planGeographyAssignment({ existing: [base], geographyNodeId: "cluster-a", validFrom: date("2026-01-01"), validTo: null }), { kind: "UNCHANGED", assignmentId: "assignment-1" });
});

test("extends the current assignment when the same node needs a longer validity period", () => {
  const existing = { ...base, validTo: date("2026-06-01") };
  assert.deepEqual(planGeographyAssignment({ existing: [existing], geographyNodeId: "cluster-a", validFrom: date("2026-01-01"), validTo: null }), { kind: "EXTEND", assignmentId: "assignment-1", validTo: null });
});

test("closes a previous node exactly at the new assignment start", () => {
  assert.deepEqual(planGeographyAssignment({ existing: [base], geographyNodeId: "cluster-b", validFrom: date("2026-01-01"), validTo: null }), { kind: "REPLACE", assignmentId: "assignment-1", closeAt: date("2026-01-01") });
});

test("rejects backdated overlapping assignments", () => {
  const future = { ...base, validFrom: date("2026-05-01") };
  assert.deepEqual(planGeographyAssignment({ existing: [future], geographyNodeId: "cluster-b", validFrom: date("2026-01-01"), validTo: null }), { kind: "CONFLICT", reason: "BACKDATED_CHANGE" });
});

test("rejects multiple overlapping assignments", () => {
  const second = { ...base, id: "assignment-2", validFrom: date("2025-06-01") };
  assert.deepEqual(planGeographyAssignment({ existing: [base, second], geographyNodeId: "cluster-b", validFrom: date("2026-01-01"), validTo: null }), { kind: "CONFLICT", reason: "MULTIPLE_OVERLAPS" });
});

test("uses exclusive end dates so adjacent assignments do not overlap", () => {
  const previous = { ...base, validTo: date("2026-01-01") };
  assert.deepEqual(planGeographyAssignment({ existing: [previous], geographyNodeId: "cluster-b", validFrom: date("2026-01-01"), validTo: null }), { kind: "CREATE" });
});
