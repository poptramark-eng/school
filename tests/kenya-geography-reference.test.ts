import assert from "node:assert/strict";
import test from "node:test";
import { KENYA_COUNTIES, KENYA_GEOGRAPHY_SOURCE_VERSION, KENYA_REGIONS, KENYA_SUBCOUNTIES } from "../lib/geography/kenya-reference.ts";

test("Kenya geography reference contains the expected administrative coverage", () => {
  assert.equal(KENYA_GEOGRAPHY_SOURCE_VERSION, "KE-ADMIN-REFERENCE-2026-12-v1");
  assert.equal(KENYA_REGIONS.length, 8);
  assert.equal(KENYA_COUNTIES.length, 47);
  assert.equal(KENYA_SUBCOUNTIES.length, 301);
  assert.equal(new Set(KENYA_REGIONS.map((item) => item.code)).size, 8);
  assert.equal(new Set(KENYA_COUNTIES.map((item) => item.code)).size, 47);
  assert.equal(new Set(KENYA_SUBCOUNTIES.map((item) => item.code)).size, 301);
});

test("every county maps to one former-province region and every sub-county maps to a county", () => {
  const regionCodes = new Set(KENYA_REGIONS.map((item) => item.code));
  const countyCodes = new Set(KENYA_COUNTIES.map((item) => item.code));
  for (const county of KENYA_COUNTIES) assert.ok(regionCodes.has(county.regionCode), county.name);
  for (const subcounty of KENYA_SUBCOUNTIES) assert.ok(countyCodes.has(subcounty.countyCode), subcounty.name);
  assert.ok(KENYA_SUBCOUNTIES.some((item) => item.name.toLowerCase() === "navakholo" && item.countyCode === "037"));
});
