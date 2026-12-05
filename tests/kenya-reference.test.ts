import assert from "node:assert/strict";
import test from "node:test";
import { KENYA_COUNTIES, KENYA_REFERENCE_VERSION, KENYA_REGIONS, KENYA_SUBCOUNTIES } from "../lib/geography/kenya-reference.ts";

test("pins the 2024 Kenya School Census geography reference", () => {
  assert.equal(KENYA_REFERENCE_VERSION, "KE-KNBS-SCHOOL-CENSUS-2024");
  assert.equal(KENYA_REGIONS.length, 8);
  assert.equal(KENYA_COUNTIES.length, 47);
  assert.equal(KENYA_SUBCOUNTIES.length, 381);
  assert.equal(new Set(KENYA_REGIONS.map((item) => item.code)).size, 8);
  assert.equal(new Set(KENYA_COUNTIES.map((item) => item.code)).size, 47);
  assert.equal(new Set(KENYA_SUBCOUNTIES.map((item) => item.code)).size, 381);
});

test("every county belongs to exactly one known national region", () => {
  const regions = new Set(KENYA_REGIONS.map((item) => item.code));
  for (const county of KENYA_COUNTIES) assert.ok(regions.has(county.regionCode));
  assert.equal(KENYA_COUNTIES.filter((item) => item.regionCode === "WST").length, 4);
  assert.equal(KENYA_COUNTIES.find((item) => item.code === "037")?.name, "Kakamega");
});

test("every school sub-county belongs to exactly one known county", () => {
  const counties = new Set(KENYA_COUNTIES.map((item) => item.code));
  for (const subcounty of KENYA_SUBCOUNTIES) assert.ok(counties.has(subcounty.countyCode));
  assert.deepEqual(KENYA_SUBCOUNTIES.find((item) => item.name === "Navakholo"), { code: "SC-037-13", name: "Navakholo", countyCode: "037" });
  assert.deepEqual(KENYA_SUBCOUNTIES.filter((item) => item.countyCode === "045").map((item) => item.name), [
    "Etago", "Gucha", "Gucha South", "Kenyenya", "Kisii Central", "Kisii South", "Kitutu Central", "Marani", "Masaba South", "Nyamache", "Sameta"
  ]);
  assert.equal(KENYA_SUBCOUNTIES.filter((item) => item.countyCode === "037").length, 13);
  assert.equal(KENYA_SUBCOUNTIES.filter((item) => item.countyCode === "047").length, 11);
  assert.equal(new Set(KENYA_SUBCOUNTIES.map((item) => item.countyCode)).size, 47);
  assert.equal(new Set(KENYA_SUBCOUNTIES.map((item) => item.countyCode + ":" + item.name.toLowerCase())).size, 381);
});
