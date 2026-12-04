import "dotenv/config";
import pg from "pg";

const connectionString = process.env.DATABASE_URL;
const authUserId = process.env.PLATFORM_ADMIN_AUTH_USER_ID?.trim() ?? "";
const displayName = process.env.PLATFORM_ADMIN_NAME?.trim() ?? "";
const email = process.env.PLATFORM_ADMIN_EMAIL?.trim().toLowerCase() ?? "";
const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

if (!connectionString) throw new Error("DATABASE_URL is required.");
if (!uuidPattern.test(authUserId)) throw new Error("PLATFORM_ADMIN_AUTH_USER_ID must be the UUID of an existing Supabase Auth user.");
if (displayName.length < 2 || displayName.length > 120) throw new Error("PLATFORM_ADMIN_NAME must contain 2 to 120 characters.");
if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new Error("PLATFORM_ADMIN_EMAIL must be a valid email address.");

const client = new pg.Client({
  connectionString,
  connectionTimeoutMillis: 8_000,
  query_timeout: 12_000
});

try {
  await client.connect();
  await client.query("BEGIN");

  try {
    // Serialize this one-time operation so concurrent runs cannot both claim the initial admin slot.
    await client.query("SELECT pg_advisory_xact_lock(91273401)");

    const roleResult = await client.query(
      "SELECT id FROM public.role WHERE code = 'PLATFORM_ADMIN' LIMIT 1"
    );
    const role = roleResult.rows[0];
    if (!role) throw new Error("Run npm run db:seed:access before bootstrapping the platform administrator.");

    const existingProfileResult = await client.query(
      "SELECT id, status FROM public.app_user WHERE auth_user_id = $1 FOR UPDATE",
      [authUserId]
    );
    const existingProfile = existingProfileResult.rows[0] ?? null;
    if (existingProfile && existingProfile.status !== "ACTIVE") {
      throw new Error("The existing application profile is not active. Resolve its status through an authorised process first.");
    }

    let profileId = existingProfile?.id;
    if (!profileId) {
      const created = await client.query(
        `INSERT INTO public.app_user (auth_user_id, display_name, email_snapshot, status, updated_at)
         VALUES ($1, $2, $3, 'ACTIVE', CURRENT_TIMESTAMP)
         RETURNING id`,
        [authUserId, displayName, email]
      );
      profileId = created.rows[0].id;
    }

    const otherPlatformAdmin = await client.query(
      `SELECT m.id
       FROM public.membership m
       JOIN public.membership_role mr ON mr.membership_id = m.id
       JOIN public.role r ON r.id = mr.role_id
       WHERE m.scope = 'PLATFORM'
         AND m.status = 'ACTIVE'
         AND m.app_user_id <> $1
         AND m.council_id IS NULL
         AND m.school_id IS NULL
         AND r.code = 'PLATFORM_ADMIN'
       LIMIT 1`,
      [profileId]
    );
    if (otherPlatformAdmin.rowCount) {
      throw new Error("An active platform administrator already exists. Use the platform workspace to provision further council administrators.");
    }

    const membershipResult = await client.query(
      `SELECT id, status
       FROM public.membership
       WHERE app_user_id = $1
         AND scope = 'PLATFORM'
         AND council_id IS NULL
         AND school_id IS NULL
       ORDER BY id
       LIMIT 1
       FOR UPDATE`,
      [profileId]
    );
    let membershipId = membershipResult.rows[0]?.id;
    let changed = !existingProfile;

    if (!membershipId) {
      const created = await client.query(
        `INSERT INTO public.membership (app_user_id, scope, status)
         VALUES ($1, 'PLATFORM', 'ACTIVE')
         RETURNING id`,
        [profileId]
      );
      membershipId = created.rows[0].id;
      changed = true;
    } else if (membershipResult.rows[0].status !== "ACTIVE") {
      throw new Error("An existing platform membership is not active. Refusing to reactivate it automatically.");
    }

    const roleLink = await client.query(
      "SELECT 1 FROM public.membership_role WHERE membership_id = $1 AND role_id = $2",
      [membershipId, role.id]
    );
    if (!roleLink.rowCount) {
      await client.query(
        "INSERT INTO public.membership_role (membership_id, role_id) VALUES ($1, $2)",
        [membershipId, role.id]
      );
      changed = true;
    }

    if (changed) {
      await client.query(
        `INSERT INTO public.audit_event
          (actor_user_id, scope_type, scope_id, action, resource_type, resource_id, reason, after_ref)
         VALUES (NULL, 'PLATFORM', NULL, 'PLATFORM_ADMIN_BOOTSTRAPPED', 'MEMBERSHIP', $1,
           'Initial platform administrator created by the explicit operator-controlled bootstrap script.',
           $2::jsonb)`,
        [membershipId, JSON.stringify({ appUserId: profileId, membershipId, roleCode: "PLATFORM_ADMIN" })]
      );
    }

    await client.query("COMMIT");
    process.stdout.write("Platform administrator bootstrap completed or already verified.\n");
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  }
} finally {
  await client.end().catch(() => undefined);
}
