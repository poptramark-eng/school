import assert from "node:assert/strict";
import test from "node:test";
import {
  KENYA_COUNTIES,
  KENYA_REFERENCE_VERSION,
  KENYA_REGIONS,
  KENYA_SUBCOUNTIES
} from "../lib/geography/kenya-reference.ts";

test("pins Kenya County Government geography to one complete reference edition", () => {
  assert.equal(KENYA_REFERENCE_VERSION, "KE-CGA-290-2026");
  assert.equal(KENYA_REGIONS.length, 8);
  assert.equal(KENYA_COUNTIES.length, 47);
  assert.equal(KENYA_SUBCOUNTIES.length, 290);
  assert.equal(new Set(KENYA_REGIONS.map((item) => item.code)).size, 8);
  assert.equal(new Set(KENYA_COUNTIES.map((item) => item.code)).size, 47);
  assert.equal(new Set(KENYA_SUBCOUNTIES.map((item) => item.code)).size, 290);
});

test("every county belongs to exactly one known national region", () => {
  const regions = new Set(KENYA_REGIONS.map((item) => item.code));
  for (const county of KENYA_COUNTIES) assert.ok(regions.has(county.regionCode));
  assert.equal(KENYA_COUNTIES.filter((item) => item.regionCode === "WST").length, 4);
  assert.equal(KENYA_COUNTIES.find((item) => item.code === "037")?.name, "Kakamega");
});

test("every County Government sub-county belongs to exactly one known county", () => {
  const counties = new Set(KENYA_COUNTIES.map((item) => item.code));
  for (const subcounty of KENYA_SUBCOUNTIES) assert.ok(counties.has(subcounty.countyCode));
  assert.deepEqual(KENYA_SUBCOUNTIES.find((item) => item.code === "KE037203"), {
    code: "KE037203", name: "Navakholo", countyCode: "037"
  });
  assert.equal(KENYA_SUBCOUNTIES.filter((item) => item.countyCode === "047").length, 17);
  assert.equal(new Set(KENYA_SUBCOUNTIES.map((item) => item.code)).size, 290);
});
