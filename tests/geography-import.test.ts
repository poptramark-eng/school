import assert from "node:assert/strict";
import test from "node:test";
import { getGeographyCsvPreview, parseGeographyCsv } from "../lib/geography/import.ts";

const header = "school_code,school_name,source_version,valid_from,valid_to,region_code,region_name,county_code,county_name,subcounty_code,subcounty_name,zone_code,zone_name,cluster_code,cluster_name";
const row = (school: string, cluster = "CL1") => `${school},Example School,KE-2026,2026-01-01,,R1,Region One,C1,County One,S1,Subcounty One,Z1,Zone One,${cluster},Cluster One`;

test("parses a quoted geography CSV and builds a compact preview", () => {
  const parsed = parseGeographyCsv(header + "\r\n" + row(" sch 001 ") + "\r\n" + row("SCH002"));
  assert.deepEqual(parsed.issues, []);
  assert.equal(parsed.rows.length, 2);
  assert.equal(parsed.rows[0].schoolCode, "SCH001");
  assert.equal(parsed.rows[0].levels.CLUSTER.code, "CL1");
  assert.deepEqual(getGeographyCsvPreview(parsed.rows), {
    schoolCount: 2,
    rowCount: 2,
    sourceVersion: "KE-2026",
    nodeCounts: { REGION: 1, COUNTY: 1, SUBCOUNTY: 1, ZONE: 1, CLUSTER: 1 }
  });
});

test("supports quoted commas and escaped quotes in school names", () => {
  const parsed = parseGeographyCsv(header + "\n" + '"SCH001","School, ""A""",KE-2026,2026-01-01,,R1,Region One,C1,County One,S1,Subcounty One,Z1,Zone One,CL1,Cluster One');
  assert.deepEqual(parsed.issues, []);
  assert.equal(parsed.rows[0].schoolName, 'School, "A"');
});

test("requires the complete five-level hierarchy and unique headers", () => {
  const parsed = parseGeographyCsv("school_code,school_code,valid_from\nSCH001,SCH001,2026-01-01");
  assert.ok(parsed.issues.some((issue) => issue.code === "DUPLICATE_HEADER"));
  assert.ok(parsed.issues.some((issue) => issue.code === "MISSING_HEADER"));
});

test("rejects duplicate school rows, invalid dates and mixed source versions", () => {
  const parsed = parseGeographyCsv(header + "\n" + row("SCH001") + "\n" + row("SCH001").replace("KE-2026", "KE-2027").replace("2026-01-01", "2026-02-30"));
  assert.ok(parsed.issues.some((issue) => issue.code === "DUPLICATE_SCHOOL"));
  assert.ok(parsed.issues.some((issue) => issue.code === "VALID_FROM"));
  assert.ok(parsed.issues.some((issue) => issue.code === "MIXED_SOURCE_VERSION"));
});

test("rejects invalid end dates and empty geography levels", () => {
  const invalid = row("SCH001").replace("2026-01-01,", "2026-01-01,2026-01-01").replace("Z1,Zone One", ",");
  const parsed = parseGeographyCsv(header + "\n" + invalid);
  assert.ok(parsed.issues.some((issue) => issue.code === "DATE_RANGE"));
  assert.ok(parsed.issues.some((issue) => issue.code === "GEOGRAPHY_CODE"));
  assert.ok(parsed.issues.some((issue) => issue.code === "GEOGRAPHY_NAME"));
});

test("rejects malformed CSV quoting and oversized inputs", () => {
  assert.ok(parseGeographyCsv(header + '\n"SCH001,broken').issues.some((issue) => issue.code === "INVALID_CSV"));
  assert.ok(parseGeographyCsv("x".repeat(2 * 1024 * 1024 + 1)).issues.some((issue) => issue.code === "FILE_TOO_LARGE"));
});
