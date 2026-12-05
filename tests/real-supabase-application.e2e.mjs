import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import pg from "pg";
import { createClient } from "@supabase/supabase-js";
import { chromium } from "playwright";

const baseUrl = process.env.APP_BASE_URL ?? "http://127.0.0.1:3001";
const supabaseUrl = process.env.SUPABASE_URL;
const publishableKey = process.env.SUPABASE_PUBLISHABLE_KEY;
const secretKey = process.env.SUPABASE_SECRET_KEY;
const databaseUrl = process.env.DATABASE_URL;
if (!supabaseUrl || !publishableKey || !secretKey || !databaseUrl) {
  throw new Error("The isolated Supabase Auth and PostgreSQL test environment is not fully configured.");
}

const suffix = randomUUID();
const actorEmail = `platform-${suffix}@example.test`;
const targetEmail = `council-admin-${suffix}@example.test`;
const outsiderEmail = `outsider-${suffix}@example.test`;
const inviteeEmail = `invited-${suffix}@example.test`;
const actorPassword = `E2e-${randomUUID()}-Aa9!`;
const targetPassword = `E2e-${randomUUID()}-Bb8!`;
const outsiderPassword = `E2e-${randomUUID()}-Cc7!`;
const inviteeInitialPassword = `E2e-${randomUUID()}-Dd8!`;
const inviteeNewPassword = `E2e-${randomUUID()}-Ee9!`;
const actorName = "Disposable Platform Administrator";
const targetName = "Disposable Council Administrator";
const councilName = "Disposable E2E Council";
const councilSlug = `e2e-${suffix}`;
const admin = createClient(supabaseUrl, secretKey, { auth: { persistSession: false, autoRefreshToken: false } });
const database = new pg.Client({ connectionString: databaseUrl, connectionTimeoutMillis: 8000, query_timeout: 12000 });

const authUserIds = [];
let browser;
try {
  await database.connect();

  async function createIdentity(email, password, displayName) {
    const result = await admin.auth.admin.createUser({
      email,
      password,
      email_confirm: true,
      user_metadata: { display_name: displayName, disposable_e2e: true }
    });
    assert.ifError(result.error);
    assert.ok(result.data.user?.id);
    authUserIds.push(result.data.user.id);
    return result.data.user.id;
  }

  const actorId = await createIdentity(actorEmail, actorPassword, actorName);
  const targetId = await createIdentity(targetEmail, targetPassword, targetName);
  const outsiderId = await createIdentity(outsiderEmail, outsiderPassword, "Disposable Unauthorised User");
  const inviteeId = await createIdentity(inviteeEmail, inviteeInitialPassword, "Disposable Invited User");

  const council = await database.query(
    `INSERT INTO public.council (name, slug, timezone, status)
     VALUES ($1, $2, 'Africa/Nairobi', 'ACTIVE')
     RETURNING id`,
    [councilName, councilSlug]
  );
  const councilId = council.rows[0].id;

  const actor = await database.query(
    `INSERT INTO public.app_user (auth_user_id, display_name, email_snapshot, status, updated_at)
     VALUES ($1, $2, $3, 'ACTIVE', now())
     RETURNING id`,
    [actorId, actorName, actorEmail]
  );
  const actorAppUserId = actor.rows[0].id;

  const platformRole = await database.query(
    "SELECT id FROM public.role WHERE code = 'PLATFORM_ADMIN'"
  );
  assert.equal(platformRole.rowCount, 1, "access catalogue contains PLATFORM_ADMIN");

  const membership = await database.query(
    `INSERT INTO public.membership (app_user_id, scope, status)
     VALUES ($1, 'PLATFORM', 'ACTIVE')
     RETURNING id`,
    [actorAppUserId]
  );
  await database.query(
    `INSERT INTO public.membership_role (membership_id, role_id)
     VALUES ($1, $2)`,
    [membership.rows[0].id, platformRole.rows[0].id]
  );

  const targetLookup = await database.query(
    "SELECT id FROM public.app_user WHERE auth_user_id = $1",
    [targetId]
  );
  assert.equal(targetLookup.rowCount, 0, "target has no application profile before provisioning");

  const inviteeProfile = await database.query(
    `INSERT INTO public.app_user (auth_user_id, display_name, email_snapshot, status, updated_at)
     VALUES ($1, $2, $3, 'ACTIVE', now()) RETURNING id`,
    [inviteeId, "Disposable Invited User", inviteeEmail]
  );
  const inviteeMembership = await database.query(
    `INSERT INTO public.membership (app_user_id, scope, council_id, status)
     VALUES ($1, 'COUNCIL', $2, 'INVITED') RETURNING id`,
    [inviteeProfile.rows[0].id, councilId]
  );
  const councilAdminRole = await database.query("SELECT id FROM public.role WHERE code = 'COUNCIL_ADMIN'");
  await database.query(
    "INSERT INTO public.membership_role (membership_id, role_id) VALUES ($1, $2)",
    [inviteeMembership.rows[0].id, councilAdminRole.rows[0].id]
  );
  await database.query(
    `INSERT INTO public.identity_invitation
      (email, normalized_email, display_name, scope, council_id, role_id, membership_id,
       invited_by_app_user_id, auth_user_id, status, expires_at, updated_at)
     VALUES ($1, $2, $3, 'COUNCIL', $4, $5, $6, $7, $8, 'PENDING', now() + interval '1 hour', now())`,
    [inviteeEmail, inviteeEmail.toLowerCase(), "Disposable Invited User", councilId,
      councilAdminRole.rows[0].id, inviteeMembership.rows[0].id, actorAppUserId, inviteeId]
  );
  const pendingBeforeAcceptance = await database.query(
    "SELECT status FROM public.membership WHERE id = $1",
    [inviteeMembership.rows[0].id]
  );
  assert.equal(pendingBeforeAcceptance.rows[0].status, "INVITED", "an invited membership is not active before password setup");

  browser = await chromium.launch({ headless: true });
  const anonymous = await browser.newPage();
  const anonymousResponse = await anonymous.goto(`${baseUrl}/workspace/platform`);
  assert.ok(anonymousResponse);
  assert.ok([301, 302, 303, 307, 308].includes(anonymousResponse.status()) || anonymous.url().includes("/login"),
    "unauthenticated platform workspace request redirects to sign-in");
  assert.ok(anonymous.url().includes("/login"), "unauthenticated user is redirected to login");

  const actorContext = await browser.newContext();
  const actorPage = await actorContext.newPage();
  await actorPage.goto(`${baseUrl}/login`);
  await actorPage.locator("#email").fill(actorEmail);
  await actorPage.locator("#password").fill(actorPassword);
  await actorPage.getByRole("button", { name: "Sign in" }).click();
  await actorPage.waitForURL("**/workspace");
  await actorPage.getByRole("heading", { name: "Your workspaces" }).waitFor();

  await actorPage.getByRole("link", { name: "Open platform workspace" }).click();
  await actorPage.getByRole("heading", { name: "Platform administration" }).waitFor();
  await actorPage.locator("#authUserId").fill(targetId);
  await actorPage.locator("#displayName").fill(targetName);
  await actorPage.locator("#email").fill(targetEmail);
  await actorPage.locator("#councilId").selectOption(councilId);
  await actorPage.locator("#reason").fill("Disposable authenticated application E2E verification");
  await actorPage.getByRole("button", { name: "Provision council administrator" }).click();
  await actorPage.waitForURL("**/workspace/platform?provisioned=1");
  await actorPage.getByRole("status").filter({ hasText: "Council administrator membership provisioned" }).waitFor();

  const provisioned = await database.query(
    `SELECT u.id AS app_user_id, m.id AS membership_id, m.status, r.code AS role_code
     FROM public.app_user u
     JOIN public.membership m ON m.app_user_id = u.id
     JOIN public.membership_role mr ON mr.membership_id = m.id
     JOIN public.role r ON r.id = mr.role_id
     WHERE u.auth_user_id = $1 AND m.scope = 'COUNCIL' AND m.council_id = $2`,
    [targetId, councilId]
  );
  assert.equal(provisioned.rowCount, 1, "actual Server Action creates exactly one council membership and role link");
  assert.equal(provisioned.rows[0].status, "ACTIVE");
  assert.equal(provisioned.rows[0].role_code, "COUNCIL_ADMIN");

  const audit = await database.query(
    `SELECT count(*)::int AS count
     FROM public.audit_event
     WHERE resource_id = $1 AND scope_type = 'COUNCIL' AND scope_id = $2
       AND action = 'COUNCIL_ADMIN_PROVISIONED'`,
    [provisioned.rows[0].membership_id, councilId]
  );
  assert.equal(audit.rows[0].count, 1, "Server Action writes the council-scoped audit event");

  const targetContext = await browser.newContext();
  const targetPage = await targetContext.newPage();
  await targetPage.goto(`${baseUrl}/login`);
  await targetPage.locator("#email").fill(targetEmail);
  await targetPage.locator("#password").fill(targetPassword);
  await targetPage.getByRole("button", { name: "Sign in" }).click();
  await targetPage.waitForURL("**/workspace");
  await targetPage.getByText(councilName, { exact: true }).waitFor();
  await targetPage.getByRole("link", { name: "Open council workspace" }).waitFor();

  const inviteeContext = await browser.newContext();
  const inviteePage = await inviteeContext.newPage();
  await inviteePage.goto(`${baseUrl}/login`);
  await inviteePage.locator("#email").fill(inviteeEmail);
  await inviteePage.locator("#password").fill(inviteeInitialPassword);
  await inviteePage.getByRole("button", { name: "Sign in" }).click();
  await inviteePage.waitForURL("**/workspace");
  await inviteePage.goto(`${baseUrl}/reset-password`);
  await inviteePage.getByLabel("New password", { exact: true }).fill(inviteeNewPassword);
  await inviteePage.getByLabel("Confirm new password", { exact: true }).fill(inviteeNewPassword);
  await inviteePage.getByRole("button", { name: "Save password" }).click();
  await inviteePage.waitForURL("**/workspace");
  await inviteePage.getByRole("link", { name: "Open council workspace" }).waitFor();

  const accepted = await database.query(
    `SELECT m.status AS membership_status, i.status AS invitation_status, i.accepted_at
     FROM public.membership m
     JOIN public.identity_invitation i ON i.membership_id = m.id
     WHERE m.id = $1`,
    [inviteeMembership.rows[0].id]
  );
  assert.equal(accepted.rowCount, 1);
  assert.equal(accepted.rows[0].membership_status, "ACTIVE", "membership activates after the invitee sets a password");
  assert.equal(accepted.rows[0].invitation_status, "ACCEPTED", "invitation is marked accepted after password setup");
  assert.ok(accepted.rows[0].accepted_at, "acceptance timestamp is recorded");
  const invitationAudit = await database.query(
    "SELECT count(*)::int AS count FROM public.audit_event WHERE resource_id = $1 AND action = 'IDENTITY_INVITATION_ACCEPTED'",
    [inviteeMembership.rows[0].id]
  );
  assert.equal(invitationAudit.rows[0].count, 1, "invitation acceptance is audited");
  await inviteeContext.close();

  const outsiderContext = await browser.newContext();
  const outsiderPage = await outsiderContext.newPage();
  await outsiderPage.goto(`${baseUrl}/login`);
  await outsiderPage.locator("#email").fill(outsiderEmail);
  await outsiderPage.locator("#password").fill(outsiderPassword);
  await outsiderPage.getByRole("button", { name: "Sign in" }).click();
  await outsiderPage.waitForURL("**/workspace");
  const forbiddenResponse = await outsiderPage.goto(`${baseUrl}/workspace/platform`);
  assert.equal(forbiddenResponse?.status(), 404, "authenticated user without platform membership cannot access platform workspace");

  process.stdout.write("PASS: GoTrue login, SSR sessions, admin provisioning, invitation acceptance after password setup, membership activation, audit and outsider denial.\n");
} finally {
  if (browser) await browser.close().catch(() => undefined);
  for (const id of authUserIds.reverse()) {
    const removed = await admin.auth.admin.deleteUser(id);
    assert.ifError(removed.error);
  }
  await database.end().catch(() => undefined);
}
