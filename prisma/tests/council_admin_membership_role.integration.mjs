import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import pg from "pg";
import { hasPermission, resolveAccessContext } from "../../lib/authz/access.ts";

const connectionString = process.env.DATABASE_URL;
if (!connectionString) {
  throw new Error("DATABASE_URL is required. This test must run against the disposable CI PostgreSQL service.");
}

const pool = new pg.Pool({ connectionString, max: 1 });
const client = await pool.connect();
const authUserId = randomUUID();
const appUserId = randomUUID();
const councilId = randomUUID();
const membershipId = randomUUID();

async function loadAccessUser(client) {
  const { rows } = await client.query(
    `SELECT
       u.id AS app_user_id, u.status AS user_status,
       m.id AS membership_id, m.scope, m.council_id, m.school_id,
       m.status AS membership_status, m.starts_at, m.ends_at,
       c.status AS council_status,
       r.code AS role_code, p.code AS permission_code
     FROM public.app_user u
     JOIN public.membership m ON m.app_user_id = u.id
     LEFT JOIN public.council c ON c.id = m.council_id
     LEFT JOIN public.membership_role mr ON mr.membership_id = m.id
     LEFT JOIN public.role r ON r.id = mr.role_id
     LEFT JOIN public.role_permission rp ON rp.role_id = r.id
     LEFT JOIN public.permission p ON p.id = rp.permission_id
     WHERE u.auth_user_id = $1
     ORDER BY r.code, p.code`,
    [authUserId]
  );

  if (rows.length === 0) return null;
  const first = rows[0];
  const permissions = [...new Set(rows.map(row => row.permission_code).filter(Boolean))];
  const roles = first.role_code ? [{ permissions: permissions.map(code => ({ code })) }] : [];

  return {
    id: first.app_user_id,
    status: first.user_status,
    memberships: [{
      id: first.membership_id,
      scope: first.scope,
      councilId: first.council_id,
      schoolId: first.school_id,
      status: first.membership_status,
      startsAt: first.starts_at,
      endsAt: first.ends_at,
      council: first.council_id ? { status: first.council_status } : null,
      school: null,
      roles,
      overrides: []
    }]
  };
}

try {
  await client.query("BEGIN");
  try {
    const roleResult = await client.query(
      "SELECT id FROM public.role WHERE code = 'COUNCIL_ADMIN'"
    );
    assert.equal(roleResult.rowCount, 1, "COUNCIL_ADMIN must be seeded before provisioning");

    await client.query(
      `INSERT INTO public.app_user (id, auth_user_id, display_name, email_snapshot, status, updated_at)
       VALUES ($1, $2, 'Disposable Council Admin', 'council-admin@example.test', 'ACTIVE', now())`,
      [appUserId, authUserId]
    );
    await client.query(
      `INSERT INTO public.council (id, name, slug, timezone, status)
       VALUES ($1, 'Disposable E2E Council', $2, 'Africa/Nairobi', 'ACTIVE')`,
      [councilId, `e2e-${councilId}`]
    );
    await client.query(
      `INSERT INTO public.membership (id, app_user_id, scope, council_id, school_id, status)
       VALUES ($1, $2, 'COUNCIL', $3, NULL, 'ACTIVE')`,
      [membershipId, appUserId, councilId]
    );
    await client.query(
      `INSERT INTO public.membership_role (membership_id, role_id)
       VALUES ($1, $2)`,
      [membershipId, roleResult.rows[0].id]
    );
    await client.query("COMMIT");
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  }

  const provisioned = await loadAccessUser(client);
  assert.ok(provisioned, "the provisioned application profile and membership must be queryable");
  assert.equal(provisioned.memberships.length, 1);
  const context = resolveAccessContext(provisioned, { type: "COUNCIL", councilId });
  assert.ok(context, "an active council membership with its role must resolve");
  assert.equal(hasPermission(context, "council.workspace.read"), true);
  assert.equal(hasPermission(context, "council.assessments.workbooks.import"), true);
  assert.equal(hasPermission(context, "council.assessments.create"), true);
  assert.equal(hasPermission(context, "platform.workspace.read"), false);
  assert.equal(hasPermission(context, "platform.users.provision"), false);
  assert.equal(resolveAccessContext(provisioned, { type: "COUNCIL", councilId: randomUUID() }), null);
  assert.equal(resolveAccessContext(provisioned, { type: "PLATFORM" }), null);
  console.log("PASS: profile + active council membership + COUNCIL_ADMIN role link resolves exact council permissions only");

  await client.query("DELETE FROM public.membership_role WHERE membership_id = $1", [membershipId]);
  const withoutRole = await loadAccessUser(client);
  assert.ok(withoutRole);
  const noRoleContext = resolveAccessContext(withoutRole, { type: "COUNCIL", councilId });
  assert.ok(noRoleContext, "membership may exist without a role, but must grant no role permissions");
  assert.equal(hasPermission(noRoleContext, "council.workspace.read"), false);
  assert.equal(hasPermission(noRoleContext, "council.assessments.workbooks.import"), false);
  console.log("PASS: membership without membership_role grants no council capabilities");

  await client.query(
    "UPDATE public.membership SET status = 'INVITED' WHERE id = $1",
    [membershipId]
  );
  const invited = await loadAccessUser(client);
  assert.ok(invited);
  assert.equal(resolveAccessContext(invited, { type: "COUNCIL", councilId }), null);
  console.log("PASS: invited membership fails closed");
} finally {
  try {
    await client.query("BEGIN");
    await client.query("DELETE FROM public.membership_role WHERE membership_id = $1", [membershipId]);
    await client.query("DELETE FROM public.membership WHERE id = $1", [membershipId]);
    await client.query("DELETE FROM public.council WHERE id = $1", [councilId]);
    await client.query("DELETE FROM public.app_user WHERE id = $1 AND auth_user_id = $2", [appUserId, authUserId]);
    await client.query("COMMIT");
    const { rows: [remaining] } = await client.query(`
      SELECT
        (SELECT count(*)::int FROM public.app_user WHERE id = $1 AND auth_user_id = $2) AS profiles,
        (SELECT count(*)::int FROM public.membership WHERE id = $3) AS memberships,
        (SELECT count(*)::int FROM public.council WHERE id = $4) AS councils
    `, [appUserId, authUserId, membershipId, councilId]);
    assert.deepEqual(remaining, { profiles: 0, memberships: 0, councils: 0 }, "all disposable fixture rows must be removed");
    console.log("PASS: disposable profile, membership and council fixtures cleaned up");
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
    await pool.end();
  }
}
