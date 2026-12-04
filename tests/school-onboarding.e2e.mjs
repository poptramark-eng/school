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
const schoolName = `Browser E2E School ${suffix.slice(0, 8)}`;
const schoolCode = `E2E-${suffix.slice(0, 8)}`.toUpperCase();
const councilName = `Browser E2E Council ${suffix.slice(0, 8)}`;
const adminEmail = `school-admin-${suffix}@example.test`;
const adminPassword = `E2e-${randomUUID()}-Aa9!`;
const teacherEmail = `teacher-${suffix}@example.test`;
const teacherPassword = `E2e-${randomUUID()}-Bb8!`;
const platformEmail = `platform-${suffix}@example.test`;
const platformPassword = `E2e-${randomUUID()}-Cc7!`;
const platformName = "Disposable Platform Administrator";
const teacherName = "Disposable Existing Teacher";
const supabaseAdmin = createClient(supabaseUrl, secretKey, { auth: { persistSession: false, autoRefreshToken: false } });
const database = new pg.Client({ connectionString: databaseUrl, connectionTimeoutMillis: 8000, query_timeout: 12000 });
const authUserIds = [];
let browser;

try {
  await database.connect();

  async function createIdentity(email, password, displayName) {
    const result = await supabaseAdmin.auth.admin.createUser({
      email, password, email_confirm: true, user_metadata: { display_name: displayName, disposable_e2e: true }
    });
    assert.ifError(result.error);
    assert.ok(result.data.user?.id);
    authUserIds.push(result.data.user.id);
    return result.data.user.id;
  }

  const platformAuthId = await createIdentity(platformEmail, platformPassword, platformName);
  const teacherAuthId = await createIdentity(teacherEmail, teacherPassword, teacherName);
  const platformProfile = await database.query(
    `INSERT INTO public.app_user (auth_user_id, display_name, email_snapshot, status, updated_at)
     VALUES ($1, $2, $3, 'ACTIVE', now()) RETURNING id`,
    [platformAuthId, platformName, platformEmail]
  );
  const platformRole = await database.query("SELECT id FROM public.role WHERE code = 'PLATFORM_ADMIN'");
  assert.equal(platformRole.rowCount, 1);
  const platformMembership = await database.query(
    "INSERT INTO public.membership (app_user_id, scope, status) VALUES ($1, 'PLATFORM', 'ACTIVE') RETURNING id",
    [platformProfile.rows[0].id]
  );
  await database.query(
    "INSERT INTO public.membership_role (membership_id, role_id) VALUES ($1, $2)",
    [platformMembership.rows[0].id, platformRole.rows[0].id]
  );

  const teacherProfile = await database.query(
    `INSERT INTO public.app_user (auth_user_id, display_name, email_snapshot, status, updated_at)
     VALUES ($1, $2, $3, 'ACTIVE', now()) RETURNING id`,
    [teacherAuthId, teacherName, teacherEmail]
  );

  browser = await chromium.launch({ headless: true });
  const platformContext = await browser.newContext();
  const platformPage = await platformContext.newPage();
  await platformPage.goto(`${baseUrl}/login`);
  await platformPage.locator("#email").fill(platformEmail);
  await platformPage.locator("#password").fill(platformPassword);
  await platformPage.getByRole("button", { name: "Sign in" }).click();
  await platformPage.waitForURL("**/workspace");
  await platformPage.getByRole("link", { name: "Open platform workspace" }).click();
  await platformPage.getByRole("heading", { name: "Platform administration" }).waitFor();

  await platformPage.locator("#newCouncilName").fill(councilName);
  await platformPage.getByRole("button", { name: "Create council" }).click();
  await platformPage.waitForURL("**/workspace/platform?councilCreated=1");

  const schoolContext = await browser.newContext();
  const schoolPage = await schoolContext.newPage();
  await schoolPage.goto(`${baseUrl}/register-school`);
  await schoolPage.locator("#schoolName").fill(schoolName);
  await schoolPage.locator("#schoolType").selectOption("PUBLIC");
  await schoolPage.locator("#officialCode").fill(schoolCode);
  await schoolPage.locator("#displayName").fill("Disposable School Administrator");
  await schoolPage.locator("#email").fill(adminEmail);
  await schoolPage.locator("#password").fill(adminPassword);
  await schoolPage.getByRole("button", { name: "Submit school registration" }).click();
  await schoolPage.waitForURL("**/register-school?submitted=1");
  await schoolPage.getByRole("heading", { name: "Registration submitted" }).waitFor();

  const schoolResult = await database.query(
    "SELECT id, status FROM public.school WHERE normalized_official_code = $1",
    [schoolCode]
  );
  assert.equal(schoolResult.rowCount, 1, "registration creates exactly one pending school");
  const schoolId = schoolResult.rows[0].id;
  assert.equal(schoolResult.rows[0].status, "PENDING");

  await platformPage.goto(`${baseUrl}/workspace/platform`);
  const pendingRow = platformPage.getByRole("row").filter({ hasText: schoolName });
  await pendingRow.getByRole("button", { name: "Approve school" }).click();
  await platformPage.waitForURL("**/workspace/platform?schoolApproved=1");

  const councilResult = await database.query("SELECT id FROM public.council WHERE name = $1", [councilName]);
  assert.equal(councilResult.rowCount, 1);
  await platformPage.locator("#affiliationCouncilId").selectOption(councilResult.rows[0].id);
  await platformPage.locator("#affiliationSchoolId").selectOption(schoolId);
  await platformPage.getByRole("button", { name: "Link school to council" }).click();
  await platformPage.waitForURL("**/workspace/platform?affiliationCreated=1");

  const approved = await database.query(
    `SELECT s.status AS school_status, m.status AS membership_status, r.code AS role_code,
            cs.status AS affiliation_status
     FROM public.school s
     JOIN public.membership m ON m.school_id = s.id AND m.scope = 'SCHOOL'
     JOIN public.membership_role mr ON mr.membership_id = m.id
     JOIN public.role r ON r.id = mr.role_id
     JOIN public.council_school cs ON cs.school_id = s.id
     WHERE s.id = $1 AND r.code = 'SCHOOL_ADMIN'`,
    [schoolId]
  );
  assert.equal(approved.rowCount, 1);
  assert.deepEqual(approved.rows[0], {
    school_status: "ACTIVE", membership_status: "ACTIVE", role_code: "SCHOOL_ADMIN", affiliation_status: "ACTIVE"
  });

  await schoolPage.goto(`${baseUrl}/login`);
  await schoolPage.locator("#email").fill(adminEmail);
  await schoolPage.locator("#password").fill(adminPassword);
  await schoolPage.getByRole("button", { name: "Sign in" }).click();
  await schoolPage.waitForURL("**/workspace");
  await schoolPage.getByText(schoolName, { exact: true }).waitFor();
  await schoolPage.getByRole("link", { name: "Open school workspace" }).click();
  await schoolPage.getByRole("heading", { name: schoolName }).waitFor();

  await schoolPage.getByRole("link", { name: "Manage class streams" }).click();
  await schoolPage.getByRole("heading", { name: "Class streams" }).waitFor();
  await schoolPage.locator("#streamCode").fill("G7E");
  await schoolPage.locator("#streamName").fill("Grade 7 East");
  await schoolPage.getByRole("button", { name: "Add stream" }).click();
  await schoolPage.waitForURL("**/streams?result=created");
  await schoolPage.getByRole("cell", { name: "G7E" }).waitFor();
  const stream = await database.query(
    "SELECT id FROM public.school_stream WHERE school_id = $1 AND code = 'G7E'",
    [schoolId]
  );
  assert.equal(stream.rowCount, 1, "stream form persists one school-scoped stream");

  await schoolPage.getByRole("link", { name: "Back to school workspace" }).click();
  await schoolPage.getByRole("link", { name: "Manage staff and teachers" }).click();
  await schoolPage.getByRole("heading", { name: "Staff and teachers" }).waitFor();
  await schoolPage.locator("#teacherName").fill(teacherName);
  await schoolPage.locator("#teacherEmail").fill(teacherEmail);
  await schoolPage.getByRole("button", { name: "Add teacher" }).click();
  await schoolPage.waitForURL("**/staff?result=added");
  await schoolPage.getByRole("cell", { name: teacherEmail }).waitFor();

  const teacherMembership = await database.query(
    `SELECT m.id, m.status, r.code AS role_code
     FROM public.membership m
     JOIN public.membership_role mr ON mr.membership_id = m.id
     JOIN public.role r ON r.id = mr.role_id
     WHERE m.app_user_id = $1 AND m.scope = 'SCHOOL' AND m.school_id = $2`,
    [teacherProfile.rows[0].id, schoolId]
  );
  assert.equal(teacherMembership.rowCount, 1, "existing teacher account receives one membership in this school");
  assert.equal(teacherMembership.rows[0].status, "ACTIVE");
  assert.equal(teacherMembership.rows[0].role_code, "SCHOOL_TEACHER");

  process.stdout.write("PASS: browser school registration, platform approval, council affiliation, school administrator access, stream creation, and existing teacher membership.\n");
} finally {
  if (browser) await browser.close().catch(() => undefined);
  for (const id of authUserIds.reverse()) {
    const removed = await supabaseAdmin.auth.admin.deleteUser(id);
    assert.ifError(removed.error);
  }
  await database.end().catch(() => undefined);
}
