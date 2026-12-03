import assert from "node:assert/strict";
import test from "node:test";
import { buildSchoolGeographySnapshot } from "../lib/geography/snapshot.ts";

const effectiveAt = new Date("2026-12-04T08:00:00.000Z");
const capturedAt = new Date("2026-12-04T08:00:01.000Z");

function assignments() {
  return [
    { assignmentId: "a-region", nodeId: "region", level: "REGION" as const, code: "R1", name: "Region One", sourceVersion: "2026.1", parentNodeId: null, validFrom: new Date("2026-01-01T00:00:00Z"), validTo: null },
    { assignmentId: "a-county", nodeId: "county", level: "COUNTY" as const, code: "C1", name: "County One", sourceVersion: "2026.1", parentNodeId: "region", validFrom: new Date("2026-01-01T00:00:00Z"), validTo: null },
    { assignmentId: "a-subcounty", nodeId: "subcounty", level: "SUBCOUNTY" as const, code: "S1", name: "Subcounty One", sourceVersion: "2026.1", parentNodeId: "county", validFrom: new Date("2026-01-01T00:00:00Z"), validTo: null },
    { assignmentId: "a-zone", nodeId: "zone", level: "ZONE" as const, code: "Z1", name: "Zone One", sourceVersion: "2026.1", parentNodeId: "subcounty", validFrom: new Date("2026-01-01T00:00:00Z"), validTo: null },
    { assignmentId: "a-cluster", nodeId: "cluster", level: "CLUSTER" as const, code: "CL1", name: "Cluster One", sourceVersion: "2026.1", parentNodeId: "zone", validFrom: new Date("2026-01-01T00:00:00Z"), validTo: null }
  ];
}

test("builds a complete five-level snapshot with source assignment provenance", () => {
  const result = buildSchoolGeographySnapshot({ effectiveAt, capturedAt, assignments: assignments() });
  assert.equal(result.status, "COMPLETE");
  assert.deepEqual(result.missingLevels, []);
  assert.deepEqual(result.issues, []);
  assert.equal(result.levels.REGION?.nodeId, "region");
  assert.equal(result.levels.CLUSTER?.assignmentId, "a-cluster");
  assert.equal(result.effectiveAt, effectiveAt.toISOString());
  assert.equal(result.capturedAt, capturedAt.toISOString());
  assert.equal(result.schemaVersion, 1);
});

test("records no assignments as UNASSIGNED with all levels missing", () => {
  const result = buildSchoolGeographySnapshot({ effectiveAt, capturedAt, assignments: [] });
  assert.equal(result.status, "UNASSIGNED");
  assert.deepEqual(result.missingLevels, ["REGION", "COUNTY", "SUBCOUNTY", "ZONE", "CLUSTER"]);
});

test("records partial assignments as INCOMPLETE without inferring ancestors", () => {
  const partial = assignments().filter((item) => item.level === "REGION" || item.level === "CLUSTER");
  const result = buildSchoolGeographySnapshot({ effectiveAt, capturedAt, assignments: partial });
  assert.equal(result.status, "INCOMPLETE");
  assert.deepEqual(result.missingLevels, ["COUNTY", "SUBCOUNTY", "ZONE"]);
  assert.equal(result.levels.COUNTY, null);
  assert.equal(result.levels.CLUSTER?.nodeId, "cluster");
});

test("marks an inconsistent parent chain INVALID", () => {
  const input = assignments().map((item) => item.level === "COUNTY" ? { ...item, parentNodeId: "another-region" } : item);
  const result = buildSchoolGeographySnapshot({ effectiveAt, capturedAt, assignments: input });
  assert.equal(result.status, "INVALID");
  assert.deepEqual(result.issues, ["PARENT_CHAIN_MISMATCH_COUNTY"]);
});

test("marks duplicate effective assignments at one level INVALID", () => {
  const input = [...assignments(), { ...assignments()[0], assignmentId: "a-region-duplicate", nodeId: "region-duplicate" }];
  const result = buildSchoolGeographySnapshot({ effectiveAt, capturedAt, assignments: input });
  assert.equal(result.status, "INVALID");
  assert.deepEqual(result.issues, ["MULTIPLE_ASSIGNMENTS_REGION"]);
});

test("does not treat validTo equal to effectiveAt as an active assignment", () => {
  const input = assignments().map((item) => item.level === "CLUSTER" ? { ...item, validTo: effectiveAt } : item);
  const result = buildSchoolGeographySnapshot({ effectiveAt, capturedAt, assignments: input });
  assert.equal(result.status, "INCOMPLETE");
  assert.equal(result.levels.CLUSTER, null);
  assert.deepEqual(result.missingLevels, ["CLUSTER"]);
});

test("rejects invalid snapshot timestamps", () => {
  assert.throws(() => buildSchoolGeographySnapshot({ effectiveAt: new Date("invalid"), capturedAt, assignments: [] }), RangeError);
});
