import assert from "node:assert/strict";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../../generated/prisma/client.ts";
import { runAuthorizedCouncilImportTransaction } from "../../lib/imports/council-workbook-workflow.ts";

const connectionString = process.env.DATABASE_URL;
if (!connectionString) throw new Error("DATABASE_URL is required for this disposable PostgreSQL integration test.");

const prisma = new PrismaClient({
  adapter: new PrismaPg({ connectionString })
});
const table = '"council_action_transaction_probe"';

try {
  await prisma.$executeRawUnsafe(`CREATE TABLE IF NOT EXISTS ${table} (id text PRIMARY KEY)`);
  await prisma.$executeRawUnsafe(`TRUNCATE TABLE ${table}`);

  const denied = await runAuthorizedCouncilImportTransaction(
    prisma,
    async () => null,
    async (tx) => {
      await tx.$executeRaw`INSERT INTO council_action_transaction_probe (id) VALUES ('unauthorized')`;
      return "unexpected";
    },
    "forbidden",
    { isolationLevel: "Serializable" }
  );
  assert.equal(denied, "forbidden");
  const deniedRows = await prisma.$queryRaw`SELECT count(*)::int AS count FROM council_action_transaction_probe`;
  assert.equal(Number(deniedRows[0].count), 0, "a denied council member must not write any rows");
  console.log("PASS: council action authorization denial prevents database writes");

  await assert.rejects(() => runAuthorizedCouncilImportTransaction(
    prisma,
    async () => ({ actorId: "authorized-council-admin" }),
    async (tx) => {
      await tx.$executeRaw`INSERT INTO council_action_transaction_probe (id) VALUES ('first-school-child')`;
      await tx.$executeRaw`INSERT INTO council_action_transaction_probe (id) VALUES ('second-school-child')`;
      throw new Error("simulated later school child commit failure");
    },
    "forbidden",
    { isolationLevel: "Serializable" }
  ), /simulated later school child commit failure/);

  const afterRollback = await prisma.$queryRaw`SELECT count(*)::int AS count FROM council_action_transaction_probe`;
  assert.equal(Number(afterRollback[0].count), 0, "the action transaction must roll back all earlier child writes");
  console.log("PASS: failed council workbook action rolls back all child writes atomically");
} finally {
  await prisma.$executeRawUnsafe(`DROP TABLE IF EXISTS ${table}`).catch(() => undefined);
  await prisma.$disconnect();
}
