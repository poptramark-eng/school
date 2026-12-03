import pg from "pg";
import assert from "node:assert/strict";

const { Pool } = pg;
const pool = new Pool({ connectionString: process.env.DATABASE_URL, max: 6 });
const ids = {
  school: "20000000-0000-0000-0000-000000000001",
  school2: "20000000-0000-0000-0000-000000000002",
  learner: "80000000-0000-0000-0000-000000000001",
  region: "11000000-0000-0000-0000-000000000001"
};

async function race(label, insertA, insertB) {
  const a = await pool.connect();
  const b = await pool.connect();
  let ready;
  const gate = new Promise(resolve => { ready = resolve; });
  try {
    await Promise.all([a.query("BEGIN"), b.query("BEGIN")]);
    const one = (async () => {
      await a.query(insertA);
      ready();
      await gate;
      await a.query("COMMIT");
    })();
    const two = (async () => {
      await gate;
      await b.query(insertB);
      await b.query("COMMIT");
    })();
    const outcomes = await Promise.allSettled([one, two]);
    await Promise.allSettled([a.query("ROLLBACK"), b.query("ROLLBACK")]);
    assert.equal(outcomes.filter(x => x.status === "fulfilled").length, 1, `${label}: exactly one concurrent overlapping write must commit; got ${JSON.stringify(outcomes)}`);
    console.log(`PASS: concurrent ${label} conflict rejected`);
  } finally {
    a.release(); b.release();
  }
}

try {
  await race("geography",
    `INSERT INTO school_geography(id,school_id,geography_node_id,level,valid_from,valid_to)
     VALUES ('14000000-0000-0000-0000-000000000001','${ids.school}','${ids.region}','REGION','2027-01-01','2027-12-01')`,
    `INSERT INTO school_geography(id,school_id,geography_node_id,level,valid_from,valid_to)
     VALUES ('14000000-0000-0000-0000-000000000002','${ids.school}','${ids.region}','REGION','2027-06-01','2028-01-01')`);
  await race("enrolment",
    `INSERT INTO school_enrolment(id,learner_id,school_id,starts_on,ends_on)
     VALUES ('15000000-0000-0000-0000-000000000001','${ids.learner}','${ids.school}','2027-01-01','2027-12-01')`,
    `INSERT INTO school_enrolment(id,learner_id,school_id,starts_on,ends_on)
     VALUES ('15000000-0000-0000-0000-000000000002','${ids.learner}','${ids.school2}','2027-06-01','2028-01-01')`);
} finally {
  await pool.end();
}
