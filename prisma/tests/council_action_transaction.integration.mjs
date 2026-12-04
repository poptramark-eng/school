import assert from "node:assert/strict";
import pg from "pg";
import { runAuthorizedCouncilImportTransaction } from "../../lib/imports/council-workbook-workflow.ts";

const { Pool } = pg;
const connectionString = process.env.DATABASE_URL;
if (!connectionString) throw new Error("DATABASE_URL is required for this disposable PostgreSQL integration test.");

const pool = new Pool({ connectionString, max: 2 });
const table = '"council_action_transaction_probe"';
const database = {
  async $transaction(operation) {
    const client = await pool.connect();
    await client.query("BEGIN ISOLATION LEVEL SERIALIZABLE");
    try {
      const transaction = {
        insertProbe: async (id) => client.query(`INSERT INTO ${table} (id) VALUES ($1)`, [id])
      };
      const result = await operation(transaction);
      await client.query("COMMIT");
      return result;
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    } finally {
      client.release();
    }
  }
};

try {
  await pool.query(`CREATE TABLE IF NOT EXISTS ${table} (id text PRIMARY KEY)`);
  await pool.query(`TRUNCATE TABLE ${table}`);

  const denied = await runAuthorizedCouncilImportTransaction(
    database,
    async () => null,
    async (tx) => {
      await tx.insertProbe("unauthorized");
      return "unexpected";
    },
    "forbidden",
    { isolationLevel: "Serializable" }
  );
  assert.equal(denied, "forbidden");
  const deniedRows = await pool.query(`SELECT count(*)::int AS count FROM ${table}`);
  assert.equal(Number(deniedRows.rows[0].count), 0, "a denied council member must not write any rows");
  console.log("PASS: council action authorization denial prevents database writes");

  await assert.rejects(() => runAuthorizedCouncilImportTransaction(
    database,
    async () => ({ actorId: "authorized-council-admin" }),
    async (tx) => {
      await tx.insertProbe("first-school-child");
      await tx.insertProbe("second-school-child");
      throw new Error("simulated later school child commit failure");
    },
    "forbidden",
    { isolationLevel: "Serializable" }
  ), /simulated later school child commit failure/);

  const afterRollback = await pool.query(`SELECT count(*)::int AS count FROM ${table}`);
  assert.equal(Number(afterRollback.rows[0].count), 0, "the action transaction must roll back all earlier child writes");
  console.log("PASS: failed council workbook action rolls back all child writes atomically");
} finally {
  await pool.query(`DROP TABLE IF EXISTS ${table}`).catch(() => undefined);
  await pool.end();
}
