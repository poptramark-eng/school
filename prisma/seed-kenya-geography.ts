import "dotenv/config";
import pg from "pg";
import {
  KENYA_COUNTIES,
  KENYA_REFERENCE_VERSION,
  KENYA_REGIONS,
  KENYA_SUBCOUNTIES
} from "../lib/geography/kenya-reference.ts";

const connectionString = process.env.DATABASE_URL;
if (!connectionString) {
  throw new Error("Set DATABASE_URL to the intended database before seeding Kenya geography reference data.");
}

const client = new pg.Client({
  connectionString,
  connectionTimeoutMillis: 8_000,
  query_timeout: 20_000
});

try {
  await client.connect();
  await client.query("BEGIN");
  try {
    for (const region of KENYA_REGIONS) {
      await client.query(
        `INSERT INTO public.geography_node (level, code, name, parent_id, source_version)
         VALUES ('REGION', $1, $2, NULL, $3)
         ON CONFLICT (level, code, source_version) DO NOTHING`,
        [region.code, region.name, KENYA_REFERENCE_VERSION]
      );
    }

    const regionResult = await client.query(
      "SELECT id, code, name FROM public.geography_node WHERE level = 'REGION' AND source_version = $1",
      [KENYA_REFERENCE_VERSION]
    );
    const regionIds = new Map(regionResult.rows.map((row) => [row.code, row.id]));

    for (const county of KENYA_COUNTIES) {
      const parentId = regionIds.get(county.regionCode);
      if (!parentId) throw new Error("Missing parent region for county " + county.code);
      await client.query(
        `INSERT INTO public.geography_node (level, code, name, parent_id, source_version)
         VALUES ('COUNTY', $1, $2, $3, $4)
         ON CONFLICT (level, code, source_version) DO NOTHING`,
        [county.code, county.name, parentId, KENYA_REFERENCE_VERSION]
      );
    }

    const countyResult = await client.query(
      "SELECT id, code, name, parent_id FROM public.geography_node WHERE level = 'COUNTY' AND source_version = $1",
      [KENYA_REFERENCE_VERSION]
    );
    const countyIds = new Map(countyResult.rows.map((row) => [row.code, row.id]));

    for (const subcounty of KENYA_SUBCOUNTIES) {
      const parentId = countyIds.get(subcounty.countyCode);
      if (!parentId) throw new Error("Missing parent county for sub-county " + subcounty.code);
      await client.query(
        `INSERT INTO public.geography_node (level, code, name, parent_id, source_version)
         VALUES ('SUBCOUNTY', $1, $2, $3, $4)
         ON CONFLICT (level, code, source_version) DO NOTHING`,
        [subcounty.code, subcounty.name, parentId, KENYA_REFERENCE_VERSION]
      );
    }

    const expected = [
      { level: "REGION", rows: KENYA_REGIONS.map((item) => ({ ...item, parentId: null })) },
      { level: "COUNTY", rows: KENYA_COUNTIES.map((item) => ({ ...item, parentId: regionIds.get(item.regionCode) })) },
      { level: "SUBCOUNTY", rows: KENYA_SUBCOUNTIES.map((item) => ({ ...item, parentId: countyIds.get(item.countyCode) })) }
    ];

    for (const group of expected) {
      const result = await client.query(
        "SELECT code, name, parent_id FROM public.geography_node WHERE level = $1 AND source_version = $2",
        [group.level, KENYA_REFERENCE_VERSION]
      );
      if (result.rows.length !== group.rows.length) {
        throw new Error(group.level + " reference count mismatch: expected " + group.rows.length + ", found " + result.rows.length);
      }
      const actualByCode = new Map(result.rows.map((row) => [row.code, row]));
      for (const item of group.rows) {
        const actual = actualByCode.get(item.code);
        if (!actual || actual.name !== item.name || actual.parent_id !== item.parentId) {
          throw new Error(group.level + " reference mismatch for code " + item.code + ". Existing rows were not overwritten.");
        }
      }
    }

    await client.query("COMMIT");
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  }

  process.stdout.write(
    "Kenya geography reference verified: " +
    KENYA_REGIONS.length + " regions, " +
    KENYA_COUNTIES.length + " counties, " +
    KENYA_SUBCOUNTIES.length + " sub-counties (" + KENYA_REFERENCE_VERSION + ").\n"
  );
} finally {
  await client.end().catch(() => undefined);
}
