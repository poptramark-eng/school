import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import pg from "pg";
import { createClient } from "@supabase/supabase-js";
import { chromium } from "playwright";
import { strFromU8, strToU8, unzipSync, zipSync } from "fflate";
import { runTeacherWorkbookImportE2E } from "./teacher-workbook-import.e2e.mjs";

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
const councilAdminEmail = `council-admin-${suffix}@example.test`;
const councilAdminPassword = `E2e-${randomUUID()}-Dd6!`;
const reviewerEmail = `council-reviewer-${suffix}@example.test`;
const reviewerPassword = `E2e-${randomUUID()}-Ee7!`;
const reviewerName = "Disposable Independent Reviewer";
const councilAdminName = "Disposable Council Administrator";
const platformName = "Disposable Platform Administrator";
const teacherName = "Disposable Existing Teacher";
const supabaseAdmin = createClient(supabaseUrl, secretKey, { auth: { persistSession: false, autoRefreshToken: false } });
const storageBucketSetup = await supabaseAdmin.storage.createBucket("school-assessment-imports", {
  public: false,
  allowedMimeTypes: ["application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"],
  fileSizeLimit: "8MB"
});
if (storageBucketSetup.error && !/already exists/i.test(storageBucketSetup.error.message)) {
  throw storageBucketSetup.error;
}
const reportBucketSetup = await supabaseAdmin.storage.createBucket("council-report-artifacts", {
  public: false,
  allowedMimeTypes: ["application/pdf", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", "application/vnd.openxmlformats-officedocument.wordprocessingml.document"],
  fileSizeLimit: "32MB"
});
if (reportBucketSetup.error && !/already exists/i.test(reportBucketSetup.error.message)) throw reportBucketSetup.error;
const database = new pg.Client({ connectionString: databaseUrl, connectionTimeoutMillis: 8000, query_timeout: 12000 });
const authUserIds = [];
let browser;

async function waitForBeforeUnload(page, expected) {
  await page.waitForFunction((value) => {
    if (value) {
      const active = document.activeElement;
      if (active instanceof HTMLInputElement || active instanceof HTMLSelectElement || active instanceof HTMLTextAreaElement) {
        active.dispatchEvent(new Event("input", { bubbles: true }));
      }
    }
    const event = new Event("beforeunload", { cancelable: true });
    window.dispatchEvent(event);
    return event.defaultPrevented === value;
  }, expected, { timeout: 5000 });
}

function escapeXml(value) {
  return String(value).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

function createTestWorkbook(rows) {
  const worksheetRows = rows.map((row, rowIndex) => {
    const cells = row.map((value, columnIndex) => {
      const reference = String.fromCharCode(65 + columnIndex) + (rowIndex + 1);
      return typeof value === "number"
        ? `<c r="${reference}"><v>${value}</v></c>`
        : `<c r="${reference}" t="inlineStr"><is><t>${escapeXml(value)}</t></is></c>`;
    }).join("");
    return `<row r="${rowIndex + 1}">${cells}</row>`;
  }).join("");
  const files = {
    "[Content_Types].xml": strToU8('<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/></Types>'),
    "_rels/.rels": strToU8('<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>'),
    "xl/workbook.xml": strToU8('<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="School Results" sheetId="1" r:id="rId1"/></sheets></workbook>'),
    "xl/_rels/workbook.xml.rels": strToU8('<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/></Relationships>'),
    "xl/worksheets/sheet1.xml": strToU8('<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>' + worksheetRows + '</sheetData></worksheet>')
  };
  return Buffer.from(zipSync(files, { level: 6 }));
}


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
  const councilAdminAuthId = await createIdentity(councilAdminEmail, councilAdminPassword, councilAdminName);
  const reviewerAuthId = await createIdentity(reviewerEmail, reviewerPassword, reviewerName);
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
  await database.query(
    `INSERT INTO public.app_user (auth_user_id, display_name, email_snapshot, status, updated_at)
     VALUES ($1, $2, $3, 'ACTIVE', now()), ($4, $5, $6, 'ACTIVE', now())`,
    [councilAdminAuthId, councilAdminName, councilAdminEmail, reviewerAuthId, reviewerName, reviewerEmail]
  );

  browser = await chromium.launch({ headless: true });

  // Public visitors see clear account actions and the two education-focused illustrations.
  const publicContext = await browser.newContext();
  const publicPage = await publicContext.newPage();
  await publicPage.goto(baseUrl);
  await publicPage.getByRole("link", { name: "Sign in to your workspace", exact: true }).waitFor();
  await publicPage.getByRole("link", { name: "Register your school" }).waitFor();
  await publicPage.getByRole("img", { name: "Teacher reviewing learner assessment results at a school" }).waitFor();
  await publicPage.getByRole("img", { name: "Council team comparing school assessment results in a clear report" }).waitFor();
  await publicContext.close();

  // Invitation verification and password setup must work with JavaScript disabled.
  const invitePageErrors = [];
  const inviteContext = await browser.newContext({ javaScriptEnabled: false });
  const invitePage = await inviteContext.newPage();
  invitePage.on("pageerror", error => invitePageErrors.push(error.message));

  const queryInviteEmail = `query-invite-${suffix}@example.test`;
  const queryInvite = await supabaseAdmin.auth.admin.generateLink({
    type: "invite",
    email: queryInviteEmail,
    options: { data: { display_name: "Disposable Query Invite" } }
  });
  assert.ifError(queryInvite.error);
  assert.ok(queryInvite.data.user?.id);
  assert.ok(queryInvite.data.properties?.hashed_token);
  authUserIds.push(queryInvite.data.user.id);
  await invitePage.goto(
    `${baseUrl}/auth/accept-invite?next=%2Freset-password&token_hash=${encodeURIComponent(queryInvite.data.properties.hashed_token)}&type=invite`
  );
  await invitePage.getByRole("button", { name: "Accept invitation" }).waitFor();
  await invitePage.getByRole("button", { name: "Accept invitation" }).click();
  await invitePage.waitForURL(url => url.pathname === "/reset-password", { timeout: 20_000 });
  await invitePage.getByRole("heading", { name: "Set your password" }).waitFor();
  await invitePage.getByLabel("New password", { exact: true }).waitFor();

  const fragmentInviteEmail = `fragment-invite-${suffix}@example.test`;
  const fragmentInvite = await supabaseAdmin.auth.admin.generateLink({
    type: "invite",
    email: fragmentInviteEmail,
    options: { data: { display_name: "Disposable Fragment Invite" } }
  });
  assert.ifError(fragmentInvite.error);
  assert.ok(fragmentInvite.data.user?.id);
  assert.ok(fragmentInvite.data.properties?.hashed_token);
  authUserIds.push(fragmentInvite.data.user.id);

  await invitePage.goto(
    `${baseUrl}/auth/accept-invite?token_hash=${encodeURIComponent(fragmentInvite.data.properties.hashed_token)}&type=invite&next=%2Freset-password`
  );
  await invitePage.getByRole("button", { name: "Accept invitation" }).waitFor();
  await invitePage.getByRole("button", { name: "Accept invitation" }).click();
  await invitePage.waitForURL(url => url.pathname === "/reset-password", { timeout: 20_000 });
  await invitePage.getByRole("heading", { name: "Set your password" }).waitFor();
  await invitePage.getByLabel("New password", { exact: true }).waitFor();

  await invitePage.goto(
    `${baseUrl}/auth/accept-invite?error=invalid_invitation`
  );
  await invitePage.getByRole("alert").filter({ hasText: "invalid, expired or has already been used" }).waitFor();
  assert.equal(await invitePage.getByText("Preparing your invitation…").count(), 0);
  assert.deepEqual(invitePageErrors, [], "server-rendered invitation and password setup must not produce browser errors");
  await inviteContext.close();

  const platformContext = await browser.newContext();
  const platformPage = await platformContext.newPage();
  await platformPage.goto(`${baseUrl}/login`);
  await platformPage.locator("#email").fill(platformEmail);
  await platformPage.locator("#password").fill(platformPassword);
  await platformPage.getByRole("button", { name: "Sign in" }).click();
  await platformPage.waitForURL("**/workspace");
  await platformPage.goto(baseUrl);
  await platformPage.waitForURL("**/workspace");
  await platformPage.getByRole("link", { name: "Open platform workspace" }).click();
  await platformPage.getByRole("heading", { name: "Platform administration" }).waitFor();
  const councilAdministratorPanel = platformPage.getByRole("heading", { name: "Council administrator" }).locator("xpath=..");
  const schoolAdministratorPanel = platformPage.getByRole("heading", { name: "School administrator" }).locator("xpath=..");
  const profileSearchForm = platformPage.getByRole("search", { name: "Search application profiles" });
  await profileSearchForm.locator("#applicationProfileSearch").fill(platformEmail);
  await profileSearchForm.locator('button[type="submit"]').click();
  await platformPage.waitForURL(url => url.searchParams.get("userSearch") === platformEmail);
  const platformProfileRow = platformPage.getByRole("row").filter({ hasText: platformEmail });
  await platformProfileRow.waitFor({ state: "visible" });
  assert.equal(await platformProfileRow.count(), 1, "platform profile search locates an application user by email");
  await platformPage.getByRole("link", { name: "Clear search" }).click();
  await platformPage.waitForURL(url => !url.searchParams.has("userSearch"));

  await platformPage.locator("#newCouncilName").fill(councilName);
  await platformPage.getByRole("button", { name: "Create council" }).click();
  await platformPage.getByRole("status").filter({ hasText: "Council created. You can now link schools and appoint its administrator." }).waitFor();
  assert.equal(await platformPage.locator("#newCouncilName").inputValue(), "", "successful council creation clears the form");
  await platformPage.locator("#newCouncilName").fill(councilName);
  await platformPage.getByRole("button", { name: "Create council" }).click();
  await platformPage.getByRole("alert").filter({ hasText: "A council with that name already exists." }).waitFor();
  assert.equal(await platformPage.locator("#newCouncilName").inputValue(), councilName, "rejected duplicate council creation retains the entered name");
  await platformPage.locator("#newCouncilName").fill("");

  const councilResult = await database.query("SELECT id FROM public.council WHERE name = $1", [councilName]);
  assert.equal(councilResult.rowCount, 1);
  const councilId = councilResult.rows[0].id;
  await platformPage.locator("#councilInviteOrganisationId").selectOption(councilId);
  await platformPage.locator("#councilInviteName").fill(councilAdminName);
  await platformPage.locator("#councilInviteEmail").fill(councilAdminEmail);
  await platformPage.locator("#councilInviteReason").fill("Disposable browser E2E council administrator appointment.");
  await platformPage.getByRole("button", { name: "Assign or invite council administrator" }).click();
  await councilAdministratorPanel.getByRole("status").filter({ hasText: "Existing account assigned. Access is available on the next sign-in." }).waitFor();
  assert.equal(await platformPage.locator("#councilInviteEmail").inputValue(), "", "successful administrator assignment clears the invitation form");
  await platformPage.locator("#councilInviteOrganisationId").selectOption(councilId);
  await platformPage.locator("#councilInviteName").fill(councilAdminName);
  await platformPage.locator("#councilInviteEmail").fill(councilAdminEmail);
  await platformPage.locator("#councilInviteReason").fill("Duplicate appointment should be rejected without losing values.");
  await platformPage.getByRole("button", { name: "Assign or invite council administrator" }).click();
  await platformPage.getByRole("alert").filter({ hasText: "already has the selected administrator role" }).waitFor();
  assert.equal(await platformPage.locator("#councilInviteEmail").inputValue(), councilAdminEmail, "rejected duplicate administrator assignment retains the email");

  await platformPage.locator("#councilInviteOrganisationId").selectOption(councilId);
  await platformPage.locator("#councilInviteName").fill(reviewerName);
  await platformPage.locator("#councilInviteEmail").fill(reviewerEmail);
  await platformPage.locator("#councilInviteReason").fill("Independent report reviewer appointment for disposable E2E.");
  await platformPage.getByRole("button", { name: "Assign or invite council administrator" }).click();
  await councilAdministratorPanel.getByRole("status").filter({ hasText: "Existing account assigned. Access is available on the next sign-in." }).waitFor();
  assert.equal(await platformPage.locator("#councilInviteEmail").inputValue(), "", "successful second administrator assignment clears the form");

  const schoolContext = await browser.newContext();
  const schoolPage = await schoolContext.newPage();
  await schoolPage.goto(`${baseUrl}/register-school`);
  await schoolPage.locator("#schoolName").fill(schoolName);
  await schoolPage.locator("#schoolType").selectOption("PUBLIC");
  await schoolPage.locator("#officialCode").fill(schoolCode);
  await schoolPage.locator("#displayName").fill("Disposable School Administrator");
  await schoolPage.locator("#email").fill(adminEmail);
  await schoolPage.locator("#password").fill(adminPassword);
  await waitForBeforeUnload(schoolPage, true);
  await schoolPage.evaluate(() => {
    window.confirm = (message) => {
      window.__unsavedChangesPrompt = message;
      return false;
    };
  });
  await schoolPage.getByRole("link", { name: "Sign in" }).click();
  assert.equal(
    await schoolPage.evaluate(() => window.__unsavedChangesPrompt),
    "You have unsaved changes. Leave this page and discard them?",
    "client-side navigation asks before discarding unsaved registration data"
  );
  assert.equal(new URL(schoolPage.url()).pathname, "/register-school", "dismissing the navigation warning keeps the user on the registration form");
  assert.equal(await schoolPage.locator("#schoolName").inputValue(), schoolName, "dismissing navigation preserves entered school details");
  await schoolPage.locator("form.auth-form").evaluate(form => { form.noValidate = true; });
  await schoolPage.locator("#schoolName").fill("X");
  await waitForBeforeUnload(schoolPage, true);
  console.log("SCHOOL_REGISTRATION_BEFORE", JSON.stringify({
    schoolName: await schoolPage.locator("#schoolName").inputValue(),
    schoolType: await schoolPage.locator("#schoolType").inputValue(),
    officialCode: await schoolPage.locator("#officialCode").inputValue(),
    displayName: await schoolPage.locator("#displayName").inputValue(),
    email: await schoolPage.locator("#email").inputValue()
  }));
  schoolPage.on("request", request => {
    if (request.url().includes("/api/school-registration")) console.log("SCHOOL_REGISTRATION_REQUEST", request.method(), request.url());
  });
  schoolPage.on("framenavigated", frame => {
    if (frame === schoolPage.mainFrame()) console.log("SCHOOL_REGISTRATION_NAVIGATION", frame.url());
  });
  schoolPage.on("response", response => {
    if (response.url().includes("/api/school-registration")) console.log("SCHOOL_REGISTRATION_RESPONSE", response.status(), response.url());
  });
  await schoolPage.getByRole("button", { name: "Submit school registration" }).click();
  await schoolPage.getByRole("alert").filter({ hasText: "Passwords must contain at least 10 characters" }).waitFor();
  await waitForBeforeUnload(schoolPage, true);
  console.log("SCHOOL_REGISTRATION_RECOVERY", JSON.stringify({
    schoolName: await schoolPage.locator("#schoolName").inputValue(),
    schoolType: await schoolPage.locator("#schoolType").inputValue(),
    officialCode: await schoolPage.locator("#officialCode").inputValue(),
    displayName: await schoolPage.locator("#displayName").inputValue(),
    email: await schoolPage.locator("#email").inputValue(),
    password: await schoolPage.locator("#password").inputValue(),
    url: schoolPage.url(),
    busy: await schoolPage.locator("form.auth-form").getAttribute("aria-busy"),
    alert: await schoolPage.getByRole("alert").allTextContents()
  }));
  assert.equal(await schoolPage.locator("#schoolName").inputValue(), "X",
    "school name remains available for correction after rejected registration");
  assert.equal(await schoolPage.locator("#email").inputValue(), adminEmail,
    "administrator email remains available for correction after rejected registration");
  assert.equal(await schoolPage.locator("#password").inputValue(), "",
    "password is cleared after a rejected registration and is never retained");
  await schoolPage.locator("#schoolName").fill(schoolName);
  await schoolPage.locator("#password").fill(adminPassword);
  await schoolPage.getByRole("button", { name: "Submit school registration" }).click();
  await schoolPage.waitForURL("**/register-school?submitted=1&verification=not-required");
  await waitForBeforeUnload(schoolPage, false);
  await schoolPage.getByRole("heading", { name: "Registration submitted" }).waitFor();
  await schoolPage.getByText(/created without an email-verification step/).waitFor();

  const schoolResult = await database.query(
    "SELECT id, status FROM public.school WHERE normalized_official_code = $1",
    [schoolCode]
  );
  assert.equal(schoolResult.rowCount, 1, "registration creates exactly one pending school");
  const schoolId = schoolResult.rows[0].id;
  assert.equal(schoolResult.rows[0].status, "PENDING");

  // The registering school administrator must see the real approval state,
  // not a generic instruction to contact a platform administrator.
  await schoolPage.goto(`${baseUrl}/login`);
  await schoolPage.locator("#email").fill(adminEmail);
  await schoolPage.locator("#password").fill(adminPassword);
  await schoolPage.getByRole("button", { name: "Sign in" }).click();
  await schoolPage.waitForURL("**/workspace");
  await schoolPage.getByRole("heading", { name: "School registration awaiting approval" }).waitFor();
  await schoolPage.getByText(schoolName, { exact: false }).waitFor();
  await schoolPage.getByRole("button", { name: "Sign out" }).click();
  await schoolPage.waitForURL("**/login**");

  await platformPage.goto(`${baseUrl}/workspace/platform`);
  const pendingSearchForm = platformPage.getByRole("search", { name: "Search pending school registrations" });
  const pendingSchoolSearch = pendingSearchForm.locator("#pendingSchoolSearch");
  await pendingSchoolSearch.fill(schoolName);
  await pendingSearchForm.locator('button[type="submit"]').click();
  await platformPage.waitForURL(url => url.searchParams.get("pendingSchoolSearch") === schoolName);
  let pendingRow = platformPage.getByRole("row").filter({ hasText: schoolName });
  await pendingRow.getByText("Disposable School Administrator", { exact: true }).waitFor();
  await pendingSchoolSearch.fill(schoolCode);
  await pendingSearchForm.locator('button[type="submit"]').click();
  await platformPage.waitForURL(url => url.searchParams.get("pendingSchoolSearch") === schoolCode);
  pendingRow = platformPage.getByRole("row").filter({ hasText: schoolCode });
  await pendingRow.getByRole("button", { name: "Approve school" }).waitFor();
  await pendingSchoolSearch.fill(adminEmail);
  await pendingSearchForm.locator('button[type="submit"]').click();
  await platformPage.waitForURL(url => url.searchParams.get("pendingSchoolSearch") === adminEmail);
  pendingRow = platformPage.getByRole("row").filter({ hasText: schoolName });
  await pendingRow.getByRole("cell", { name: adminEmail, exact: true }).waitFor();
  await pendingSearchForm.getByRole("link", { name: "Clear search" }).click();
  await platformPage.waitForURL(url => !url.searchParams.has("pendingSchoolSearch"));
  pendingRow = platformPage.getByRole("row").filter({ hasText: schoolName });
  await pendingRow.getByText("Disposable School Administrator", { exact: true }).waitFor();
  const unsavedCouncilName = `Unsaved council ${suffix.slice(0, 8)}`;
  await platformPage.locator("#newCouncilName").fill(unsavedCouncilName);
  await waitForBeforeUnload(platformPage, true);
  await platformPage.evaluate(() => {
    window.confirm = (message) => {
      window.__platformUnsavedPrompt = message;
      return false;
    };
  });
  await pendingRow.getByRole("button", { name: "Approve school" }).click();
  assert.equal(
    await platformPage.evaluate(() => window.__platformUnsavedPrompt),
    "You have unsaved changes. Continue and discard them?",
    "submitting another platform form asks before discarding a dirty form"
  );
  assert.equal(await platformPage.locator("#newCouncilName").inputValue(), unsavedCouncilName, "cancelled cross-form submission retains the council name");
  await platformPage.locator("#newCouncilName").fill("");
  await pendingRow.getByRole("button", { name: "Approve school" }).click();
  await platformPage.waitForURL("**/workspace/platform?schoolApproved=1");

  // Affiliation maintenance is effective-dated and preserves the same record.
  await platformPage.locator("#affiliationCouncilId").selectOption(councilId);
  await platformPage.locator("#affiliationSchoolId").selectOption(schoolId);
  await platformPage.getByRole("button", { name: "Link school to council" }).click();
  await platformPage.getByRole("status").filter({ hasText: "School affiliated with the council." }).waitFor();
  const affiliationResult = await database.query(
    "SELECT id, status, starts_at, ends_at FROM public.council_school WHERE council_id = $1 AND school_id = $2",
    [councilId, schoolId]
  );
  assert.equal(affiliationResult.rowCount, 1);
  const affiliationId = affiliationResult.rows[0].id;
  assert.equal(affiliationResult.rows[0].status, "ACTIVE");
  assert.ok(affiliationResult.rows[0].starts_at, "new affiliations record their effective start date");

  const affiliationPlatformProfile = await database.query(
    "SELECT id FROM public.app_user WHERE auth_user_id = $1",
    [platformAuthId]
  );
  const guardAssessment = await database.query(
    `INSERT INTO public.assessment (council_id, title, slug, period_label, status, created_by)
     VALUES ($1, 'Affiliation lifecycle guard', $2, 'E2E', 'DRAFT', $3)
     RETURNING id`,
    [councilId, `affiliation-guard-${suffix.slice(0, 12)}`, affiliationPlatformProfile.rows[0].id]
  );
  await database.query(
    `INSERT INTO public.assessment_school (assessment_id, council_id, council_school_id, status)
     VALUES ($1, $2, $3, 'ACTIVE')`,
    [guardAssessment.rows[0].id, councilId, affiliationId]
  );

  await platformPage.goto(`${baseUrl}/workspace/platform`);
  let affiliationRow = platformPage.getByRole("row").filter({ hasText: councilName }).filter({ hasText: schoolName });
  await affiliationRow.locator('input[name="reason"]').fill(
    "Do not end this affiliation while the assessment still has an active participation."
  );
  await affiliationRow.getByRole("button", { name: "End affiliation" }).click();
  await platformPage.waitForURL("**/workspace/platform?error=active_assessment_participation");
  await platformPage.getByRole("alert").filter({ hasText: "Complete or withdraw that participation before ending the affiliation." }).waitFor();
  const protectedAffiliation = await database.query(
    "SELECT status FROM public.council_school WHERE id = $1",
    [affiliationId]
  );
  assert.deepEqual(protectedAffiliation.rows, [{ status: "ACTIVE" }], "active assessment participation prevents ending an affiliation");

  await database.query(
    "UPDATE public.assessment SET status = 'ARCHIVED' WHERE id = $1",
    [guardAssessment.rows[0].id]
  );
  await platformPage.goto(`${baseUrl}/workspace/platform`);
  affiliationRow = platformPage.getByRole("row").filter({ hasText: councilName }).filter({ hasText: schoolName });
  await affiliationRow.locator('input[name="reason"]').fill(
    "The school is leaving this council after its current assessment participation has ended."
  );
  await affiliationRow.getByRole("button", { name: "End affiliation" }).click();
  await platformPage.waitForURL("**/workspace/platform?affiliationEnded=1");
  await platformPage.getByRole("status").filter({ hasText: "School-council affiliation ended" }).waitFor();
  const endedAffiliation = await database.query(
    "SELECT id, status, starts_at, ends_at FROM public.council_school WHERE id = $1",
    [affiliationId]
  );
  assert.equal(endedAffiliation.rows[0].status, "INACTIVE");
  assert.ok(endedAffiliation.rows[0].ends_at, "ending an affiliation records an effective end date");
  const affiliationEndAudit = await database.query(
    "SELECT action, reason FROM public.audit_event WHERE resource_type = 'COUNCIL_SCHOOL' AND resource_id = $1 AND action = 'SCHOOL_COUNCIL_AFFILIATION_ENDED'",
    [affiliationId]
  );
  assert.equal(affiliationEndAudit.rowCount, 1, "affiliation end is audited with its reason");

  affiliationRow = platformPage.getByRole("row").filter({ hasText: councilName }).filter({ hasText: schoolName });
  await affiliationRow.locator('input[name="reason"]').fill(
    "The council and school have agreed to resume their affiliation for a new period."
  );
  await affiliationRow.getByRole("button", { name: "Reactivate affiliation" }).click();
  await platformPage.waitForURL("**/workspace/platform?affiliationReactivated=1");
  await platformPage.getByRole("status").filter({ hasText: "affiliation reactivated with a new effective start date" }).waitFor();
  const reactivatedAffiliation = await database.query(
    "SELECT id, status, starts_at, ends_at FROM public.council_school WHERE id = $1",
    [affiliationId]
  );
  assert.equal(reactivatedAffiliation.rows[0].status, "ACTIVE");
  assert.ok(reactivatedAffiliation.rows[0].starts_at > endedAffiliation.rows[0].ends_at,
    "reactivation starts a new effective period after the previous end");
  assert.equal(reactivatedAffiliation.rows[0].ends_at, null);
  const affiliationReactivationAudit = await database.query(
    "SELECT action, reason FROM public.audit_event WHERE resource_type = 'COUNCIL_SCHOOL' AND resource_id = $1 AND action = 'SCHOOL_COUNCIL_AFFILIATION_REACTIVATED'",
    [affiliationId]
  );
  assert.equal(affiliationReactivationAudit.rowCount, 1, "affiliation reactivation is audited with its reason");



  await platformPage.goto(`${baseUrl}/workspace/platform/geography`);
  await platformPage.getByRole("heading", { name: "Administrative geography" }).waitFor();
  const geographyCsvInput = platformPage.locator("#geographyCsv");
  await geographyCsvInput.setInputFiles({ name: "invalid-geography.csv", mimeType: "text/csv", buffer: Buffer.from("not,a,valid,geography,header") });
  await platformPage.getByRole("heading", { name: "Import preview" }).waitFor();
  await waitForBeforeUnload(platformPage, true);
  await geographyCsvInput.setInputFiles([]);
  await platformPage.locator('section[aria-labelledby="geography-preview-title"]').waitFor({ state: "detached" });
  await waitForBeforeUnload(platformPage, false);
  await platformPage.locator("#manual-school-code").fill(schoolCode);
  await waitForBeforeUnload(platformPage, true);
  await platformPage.locator("#manual-school-code").fill("");
  await waitForBeforeUnload(platformPage, false);
  const geographySearchForm = platformPage.getByRole("search", { name: "Search school geography assignments" });
  await geographySearchForm.locator("#geographySchoolSearch").fill(schoolName);
  await geographySearchForm.locator('button[type="submit"]').click();
  await platformPage.waitForURL(url => url.pathname === "/workspace/platform/geography" && url.searchParams.get("search") === schoolName);
  await platformPage.getByRole("row").filter({ hasText: schoolName }).waitFor();
  assert.equal(await platformPage.getByRole("row").filter({ hasText: schoolCode }).count(), 1,
    "platform geography search finds the approved school by its name");
  await geographySearchForm.locator("#geographySchoolSearch").fill(schoolCode);
  await geographySearchForm.locator('button[type="submit"]').click();
  await platformPage.waitForURL(url => url.searchParams.get("search") === schoolCode);
  await platformPage.getByRole("row").filter({ hasText: schoolCode }).waitFor();

  await platformPage.goto(`${baseUrl}/workspace/platform`);
  await platformPage.locator("#affiliationCouncilId").selectOption(councilId);
  await platformPage.locator("#affiliationSchoolId").selectOption(schoolId);
  await platformPage.getByRole("button", { name: "Link school to council" }).click();
  await platformPage.getByRole("status").filter({ hasText: "School linked to the council." }).waitFor();
  assert.equal(await platformPage.locator("#affiliationCouncilId").inputValue(), "", "successful affiliation clears the council selection");
  await platformPage.locator("#affiliationCouncilId").selectOption(councilId);
  await platformPage.locator("#affiliationSchoolId").selectOption(schoolId);
  await platformPage.getByRole("button", { name: "Link school to council" }).click();
  await platformPage.getByRole("alert").filter({ hasText: "already linked to that council" }).waitFor();
  assert.equal(await platformPage.locator("#affiliationSchoolId").inputValue(), schoolId, "rejected duplicate affiliation retains the school selection");
  await platformPage.locator("#affiliationCouncilId").selectOption("");
  await platformPage.locator("#affiliationSchoolId").selectOption("");
  await waitForBeforeUnload(platformPage, false);
  const affiliationSearchForm = platformPage.getByRole("search", { name: "Search council affiliations" });
  await affiliationSearchForm.locator("#affiliationSearch").fill(schoolName);
  await affiliationSearchForm.locator('button[type="submit"]').click();
  await platformPage.waitForURL(url => url.searchParams.get("affiliationSearch") === schoolName);
  await platformPage.getByRole("row").filter({ hasText: schoolName }).filter({ hasText: councilName }).waitFor({ state: "visible" });
  await affiliationSearchForm.locator("#affiliationSearch").fill(councilName);
  await affiliationSearchForm.locator('button[type="submit"]').click();
  await platformPage.waitForURL(url => url.searchParams.get("affiliationSearch") === councilName);
  await platformPage.getByRole("row").filter({ hasText: schoolName }).filter({ hasText: councilName }).waitFor({ state: "visible" });
  await affiliationSearchForm.getByRole("link", { name: "Clear search" }).click();
  await platformPage.waitForURL(url => !url.searchParams.has("affiliationSearch"));

  const councilSchoolResult = await database.query(
    "SELECT id FROM public.council_school WHERE council_id = $1 AND school_id = $2 AND status = 'ACTIVE'",
    [councilId, schoolId]
  );
  assert.equal(councilSchoolResult.rowCount, 1, "school has one active council affiliation");
  const councilSchoolId = councilSchoolResult.rows[0].id;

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

  // One person may receive invitations from multiple organisations. The link
  // they accept must activate only the membership identified by that link.
  const multiInviteEmail = `multi-invite-${suffix}@example.com`;
  const multiInvitePassword = `E2e-${randomUUID()}-Ff6!`;
  const multiInviteName = "Disposable Multi-Organisation Invitee";
  const multiInviteAuthId = await createIdentity(multiInviteEmail, multiInvitePassword, multiInviteName);
  const multiInviteProfile = await database.query(
    `INSERT INTO public.app_user (auth_user_id, display_name, email_snapshot, status, updated_at)
     VALUES ($1, $2, $3, 'ACTIVE', now()) RETURNING id`,
    [multiInviteAuthId, multiInviteName, multiInviteEmail]
  );
  const multiInviteRoles = await database.query(
    "SELECT id, code FROM public.role WHERE code IN ('SCHOOL_TEACHER', 'COUNCIL_ADMIN')"
  );
  const schoolTeacherRoleId = multiInviteRoles.rows.find((role) => role.code === "SCHOOL_TEACHER")?.id;
  const councilAdminRoleId = multiInviteRoles.rows.find((role) => role.code === "COUNCIL_ADMIN")?.id;
  assert.ok(schoolTeacherRoleId && councilAdminRoleId, "both organisation roles are seeded");

  const pendingSchoolMembership = await database.query(
    `INSERT INTO public.membership (app_user_id, scope, school_id, status)
     VALUES ($1, 'SCHOOL', $2, 'INVITED') RETURNING id`,
    [multiInviteProfile.rows[0].id, schoolId]
  );
  const pendingCouncilMembership = await database.query(
    `INSERT INTO public.membership (app_user_id, scope, council_id, status)
     VALUES ($1, 'COUNCIL', $2, 'INVITED') RETURNING id`,
    [multiInviteProfile.rows[0].id, councilId]
  );
  await database.query(
    "INSERT INTO public.membership_role (membership_id, role_id) VALUES ($1, $2), ($3, $4)",
    [pendingSchoolMembership.rows[0].id, schoolTeacherRoleId, pendingCouncilMembership.rows[0].id, councilAdminRoleId]
  );

  const schoolInvitationId = randomUUID();
  const councilInvitationId = randomUUID();
  await database.query(
    `INSERT INTO public.identity_invitation
      (id, email, normalized_email, display_name, scope, council_id, school_id, role_id, membership_id,
       invited_by_app_user_id, auth_user_id, status, expires_at, updated_at)
     VALUES
      ($1, $2, lower($2), $3, 'SCHOOL', NULL, $4, $5, $6, $7, $8, 'PENDING', date_trunc('milliseconds', now()) + interval '1 hour' + interval '789 microseconds', now()),
      ($9, $2, lower($2), $3, 'COUNCIL', $10, NULL, $11, $12, $7, $8, 'PENDING', date_trunc('milliseconds', now()) + interval '1 hour' + interval '789 microseconds', now())`,
    [
      schoolInvitationId, multiInviteEmail, multiInviteName, schoolId, schoolTeacherRoleId,
      pendingSchoolMembership.rows[0].id, platformProfile.rows[0].id, multiInviteAuthId,
      councilInvitationId, councilId, councilAdminRoleId, pendingCouncilMembership.rows[0].id
    ]
  );

  const multiInviteLink = await supabaseAdmin.auth.admin.generateLink({
    type: "recovery",
    email: multiInviteEmail,
    options: { redirectTo: `${baseUrl}/auth/accept-invite?next=/reset-password&invitation_id=${schoolInvitationId}` }
  });
  assert.ifError(multiInviteLink.error);
  assert.ok(multiInviteLink.data.properties?.hashed_token);
  const multiInviteContext = await browser.newContext();
  const multiInvitePage = await multiInviteContext.newPage();
  await multiInvitePage.goto(
    `${baseUrl}/auth/accept-invite?token_hash=${encodeURIComponent(multiInviteLink.data.properties.hashed_token)}&type=recovery&next=%2Freset-password&invitation_id=${schoolInvitationId}`
  );
  await multiInvitePage.getByRole("button", { name: "Continue to password setup" }).click();
  await multiInvitePage.waitForURL((url) => url.pathname === "/reset-password" && url.searchParams.get("invitation_id") === schoolInvitationId);
  await multiInvitePage.locator("#password").fill(multiInvitePassword + "Changed");
  await multiInvitePage.locator("#confirmation").fill(multiInvitePassword + "Changed");
  await multiInvitePage.getByRole("button", { name: "Save password" }).click();
  await multiInvitePage.waitForURL("**/workspace");
  const multiInviteMemberships = await database.query(
    "SELECT scope, status FROM public.membership WHERE app_user_id = $1 ORDER BY scope",
    [multiInviteProfile.rows[0].id]
  );
  assert.deepEqual(multiInviteMemberships.rows, [
    { scope: "COUNCIL", status: "INVITED" },
    { scope: "SCHOOL", status: "ACTIVE" }
  ], "accepting one organisation invitation must not activate another pending membership");
  await multiInviteContext.close();

  // Platform administrators can inspect invitation history and revoke only a
  // still-pending invitation without affecting another organisation's access.
  await platformPage.goto(`${baseUrl}/workspace/platform?invitationSearch=${encodeURIComponent(multiInviteEmail)}&invitationStatus=PENDING`);
  await platformPage.getByRole("heading", { name: "Administrator invitations" }).waitFor();
  const invitationRegister = platformPage.getByRole("region", { name: "Administrator invitations" });
  const pendingCouncilInvitationRow = invitationRegister.getByRole("row")
    .filter({ hasText: multiInviteEmail })
    .filter({ hasText: councilName });
  await pendingCouncilInvitationRow.getByText("pending", { exact: true }).waitFor();
  await pendingCouncilInvitationRow.locator('input[name="reason"]').fill(
    "The council administrator appointment was withdrawn before invitation acceptance."
  );
  await pendingCouncilInvitationRow.getByRole("button", { name: "Revoke invitation" }).click();
  await platformPage.waitForURL("**/workspace/platform?invitationRevoked=1");
  await platformPage.getByRole("status").filter({ hasText: "Pending invitation revoked" }).waitFor();
  const revokedInvitation = await database.query(
    `SELECT i.status AS invitation_status, m.status AS membership_status
     FROM public.identity_invitation i
     JOIN public.membership m ON m.id = i.membership_id
     WHERE i.id = $1`,
    [councilInvitationId]
  );
  assert.deepEqual(revokedInvitation.rows, [
    { invitation_status: "REVOKED", membership_status: "REVOKED" }
  ], "revoking a pending invitation also revokes only its unaccepted membership");
  const revocationAudit = await database.query(
    `SELECT action, reason FROM public.audit_event
     WHERE resource_type = 'IDENTITY_INVITATION' AND resource_id = $1
       AND action = 'IDENTITY_INVITATION_REVOKED'`,
    [councilInvitationId]
  );
  assert.equal(revocationAudit.rowCount, 1, "invitation revocation is audited with its reason");

  const reissueState = await database.query(
    `SELECT i.status AS invitation_status, m.status AS membership_status,
            (i.auth_user_id = u.auth_user_id) AS auth_identity_matches,
            (i.normalized_email = lower(u.email_snapshot)) AS email_matches,
            (i.scope = m.scope) AS scope_matches,
            (i.council_id IS NOT DISTINCT FROM m.council_id) AS council_matches,
            (i.school_id IS NOT DISTINCT FROM m.school_id) AS school_matches,
            r.code AS invitation_role,
            ((EXTRACT(MICROSECONDS FROM i.expires_at)::bigint % 1000)::int) AS expires_at_submillisecond_micros,
            EXISTS (
              SELECT 1 FROM public.membership_role mr
              JOIN public.role assigned_role ON assigned_role.id = mr.role_id
              WHERE mr.membership_id = m.id AND assigned_role.code = r.code
            ) AS membership_role_matches
     FROM public.identity_invitation i
     JOIN public.membership m ON m.id = i.membership_id
     JOIN public.app_user u ON u.id = m.app_user_id
     JOIN public.role r ON r.id = i.role_id
     WHERE i.id = $1`,
    [councilInvitationId]
  );
  console.log("INVITATION_REISSUE_STATE", JSON.stringify(reissueState.rows));
  assert.equal(reissueState.rows[0]?.expires_at_submillisecond_micros, 789, "fixture exercises PostgreSQL sub-millisecond expiry precision");

  // A deliberate new appointment can reuse the revoked invitation record,
  // retain its audit history and require fresh verification before access.


  await platformPage.goto(`${baseUrl}/workspace/platform/geography`);
  await platformPage.getByRole("heading", { name: "Administrative geography" }).waitFor();
  const geographyCsvInput = platformPage.locator("#geographyCsv");
  await geographyCsvInput.setInputFiles({ name: "invalid-geography.csv", mimeType: "text/csv", buffer: Buffer.from("not,a,valid,geography,header") });
  await platformPage.getByRole("heading", { name: "Import preview" }).waitFor();
  await waitForBeforeUnload(platformPage, true);
  await geographyCsvInput.setInputFiles([]);
  await platformPage.locator('section[aria-labelledby="geography-preview-title"]').waitFor({ state: "detached" });
  await waitForBeforeUnload(platformPage, false);
  await platformPage.locator("#manual-school-code").fill(schoolCode);
  await waitForBeforeUnload(platformPage, true);
  await platformPage.locator("#manual-school-code").fill("");
  await waitForBeforeUnload(platformPage, false);
  const geographySearchForm = platformPage.getByRole("search", { name: "Search school geography assignments" });
  await geographySearchForm.locator("#geographySchoolSearch").fill(schoolName);
  await geographySearchForm.locator('button[type="submit"]').click();
  await platformPage.waitForURL(url => url.pathname === "/workspace/platform/geography" && url.searchParams.get("search") === schoolName);
  await platformPage.getByRole("row").filter({ hasText: schoolName }).waitFor();
  assert.equal(await platformPage.getByRole("row").filter({ hasText: schoolCode }).count(), 1,
    "platform geography search finds the approved school by its name");
  await geographySearchForm.locator("#geographySchoolSearch").fill(schoolCode);
  await geographySearchForm.locator('button[type="submit"]').click();
  await platformPage.waitForURL(url => url.searchParams.get("search") === schoolCode);
  await platformPage.getByRole("row").filter({ hasText: schoolCode }).waitFor();

  await platformPage.goto(`${baseUrl}/workspace/platform`);
  await platformPage.locator("#affiliationCouncilId").selectOption(councilId);
  await platformPage.locator("#affiliationSchoolId").selectOption(schoolId);
  await platformPage.getByRole("button", { name: "Link school to council" }).click();
  await platformPage.getByRole("status").filter({ hasText: "School linked to the council." }).waitFor();
  assert.equal(await platformPage.locator("#affiliationCouncilId").inputValue(), "", "successful affiliation clears the council selection");
  await platformPage.locator("#affiliationCouncilId").selectOption(councilId);
  await platformPage.locator("#affiliationSchoolId").selectOption(schoolId);
  await platformPage.getByRole("button", { name: "Link school to council" }).click();
  await platformPage.getByRole("alert").filter({ hasText: "already linked to that council" }).waitFor();
  assert.equal(await platformPage.locator("#affiliationSchoolId").inputValue(), schoolId, "rejected duplicate affiliation retains the school selection");
  await platformPage.locator("#affiliationCouncilId").selectOption("");
  await platformPage.locator("#affiliationSchoolId").selectOption("");
  await waitForBeforeUnload(platformPage, false);
  const affiliationSearchForm = platformPage.getByRole("search", { name: "Search council affiliations" });
  await affiliationSearchForm.locator("#affiliationSearch").fill(schoolName);
  await affiliationSearchForm.locator('button[type="submit"]').click();
  await platformPage.waitForURL(url => url.searchParams.get("affiliationSearch") === schoolName);
  await platformPage.getByRole("row").filter({ hasText: schoolName }).filter({ hasText: councilName }).waitFor({ state: "visible" });
  await affiliationSearchForm.locator("#affiliationSearch").fill(councilName);
  await affiliationSearchForm.locator('button[type="submit"]').click();
  await platformPage.waitForURL(url => url.searchParams.get("affiliationSearch") === councilName);
  await platformPage.getByRole("row").filter({ hasText: schoolName }).filter({ hasText: councilName }).waitFor({ state: "visible" });
  await affiliationSearchForm.getByRole("link", { name: "Clear search" }).click();
  await platformPage.waitForURL(url => !url.searchParams.has("affiliationSearch"));

  const councilSchoolResult = await database.query(
    "SELECT id FROM public.council_school WHERE council_id = $1 AND school_id = $2 AND status = 'ACTIVE'",
    [councilId, schoolId]
  );
  assert.equal(councilSchoolResult.rowCount, 1, "school has one active council affiliation");
  const councilSchoolId = councilSchoolResult.rows[0].id;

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

  // One person may receive invitations from multiple organisations. The link
  // they accept must activate only the membership identified by that link.
  const multiInviteEmail = `multi-invite-${suffix}@example.com`;
  const multiInvitePassword = `E2e-${randomUUID()}-Ff6!`;
  const multiInviteName = "Disposable Multi-Organisation Invitee";
  const multiInviteAuthId = await createIdentity(multiInviteEmail, multiInvitePassword, multiInviteName);
  const multiInviteProfile = await database.query(
    `INSERT INTO public.app_user (auth_user_id, display_name, email_snapshot, status, updated_at)
     VALUES ($1, $2, $3, 'ACTIVE', now()) RETURNING id`,
    [multiInviteAuthId, multiInviteName, multiInviteEmail]
  );
  const multiInviteRoles = await database.query(
    "SELECT id, code FROM public.role WHERE code IN ('SCHOOL_TEACHER', 'COUNCIL_ADMIN')"
  );
  const schoolTeacherRoleId = multiInviteRoles.rows.find((role) => role.code === "SCHOOL_TEACHER")?.id;
  const councilAdminRoleId = multiInviteRoles.rows.find((role) => role.code === "COUNCIL_ADMIN")?.id;
  assert.ok(schoolTeacherRoleId && councilAdminRoleId, "both organisation roles are seeded");

  const pendingSchoolMembership = await database.query(
    `INSERT INTO public.membership (app_user_id, scope, school_id, status)
     VALUES ($1, 'SCHOOL', $2, 'INVITED') RETURNING id`,
    [multiInviteProfile.rows[0].id, schoolId]
  );
  const pendingCouncilMembership = await database.query(
    `INSERT INTO public.membership (app_user_id, scope, council_id, status)
     VALUES ($1, 'COUNCIL', $2, 'INVITED') RETURNING id`,
    [multiInviteProfile.rows[0].id, councilId]
  );
  await database.query(
    "INSERT INTO public.membership_role (membership_id, role_id) VALUES ($1, $2), ($3, $4)",
    [pendingSchoolMembership.rows[0].id, schoolTeacherRoleId, pendingCouncilMembership.rows[0].id, councilAdminRoleId]
  );

  const schoolInvitationId = randomUUID();
  const councilInvitationId = randomUUID();
  await database.query(
    `INSERT INTO public.identity_invitation
      (id, email, normalized_email, display_name, scope, council_id, school_id, role_id, membership_id,
       invited_by_app_user_id, auth_user_id, status, expires_at, updated_at)
     VALUES
      ($1, $2, lower($2), $3, 'SCHOOL', NULL, $4, $5, $6, $7, $8, 'PENDING', date_trunc('milliseconds', now()) + interval '1 hour' + interval '789 microseconds', now()),
      ($9, $2, lower($2), $3, 'COUNCIL', $10, NULL, $11, $12, $7, $8, 'PENDING', date_trunc('milliseconds', now()) + interval '1 hour' + interval '789 microseconds', now())`,
    [
      schoolInvitationId, multiInviteEmail, multiInviteName, schoolId, schoolTeacherRoleId,
      pendingSchoolMembership.rows[0].id, platformProfile.rows[0].id, multiInviteAuthId,
      councilInvitationId, councilId, councilAdminRoleId, pendingCouncilMembership.rows[0].id
    ]
  );

  const multiInviteLink = await supabaseAdmin.auth.admin.generateLink({
    type: "recovery",
    email: multiInviteEmail,
    options: { redirectTo: `${baseUrl}/auth/accept-invite?next=/reset-password&invitation_id=${schoolInvitationId}` }
  });
  assert.ifError(multiInviteLink.error);
  assert.ok(multiInviteLink.data.properties?.hashed_token);
  const multiInviteContext = await browser.newContext();
  const multiInvitePage = await multiInviteContext.newPage();
  await multiInvitePage.goto(
    `${baseUrl}/auth/accept-invite?token_hash=${encodeURIComponent(multiInviteLink.data.properties.hashed_token)}&type=recovery&next=%2Freset-password&invitation_id=${schoolInvitationId}`
  );
  await multiInvitePage.getByRole("button", { name: "Continue to password setup" }).click();
  await multiInvitePage.waitForURL((url) => url.pathname === "/reset-password" && url.searchParams.get("invitation_id") === schoolInvitationId);
  await multiInvitePage.locator("#password").fill(multiInvitePassword + "Changed");
  await multiInvitePage.locator("#confirmation").fill(multiInvitePassword + "Changed");
  await multiInvitePage.getByRole("button", { name: "Save password" }).click();
  await multiInvitePage.waitForURL("**/workspace");
  const multiInviteMemberships = await database.query(
    "SELECT scope, status FROM public.membership WHERE app_user_id = $1 ORDER BY scope",
    [multiInviteProfile.rows[0].id]
  );
  assert.deepEqual(multiInviteMemberships.rows, [
    { scope: "COUNCIL", status: "INVITED" },
    { scope: "SCHOOL", status: "ACTIVE" }
  ], "accepting one organisation invitation must not activate another pending membership");
  await multiInviteContext.close();

  // Platform administrators can inspect invitation history and revoke only a
  // still-pending invitation without affecting another organisation's access.
  await platformPage.goto(`${baseUrl}/workspace/platform?invitationSearch=${encodeURIComponent(multiInviteEmail)}&invitationStatus=PENDING`);
  await platformPage.getByRole("heading", { name: "Administrator invitations" }).waitFor();
  const invitationRegister = platformPage.getByRole("region", { name: "Administrator invitations" });
  const pendingCouncilInvitationRow = invitationRegister.getByRole("row")
    .filter({ hasText: multiInviteEmail })
    .filter({ hasText: councilName });
  await pendingCouncilInvitationRow.getByText("pending", { exact: true }).waitFor();
  await pendingCouncilInvitationRow.locator('input[name="reason"]').fill(
    "The council administrator appointment was withdrawn before invitation acceptance."
  );
  await pendingCouncilInvitationRow.getByRole("button", { name: "Revoke invitation" }).click();
  await platformPage.waitForURL("**/workspace/platform?invitationRevoked=1");
  await platformPage.getByRole("status").filter({ hasText: "Pending invitation revoked" }).waitFor();
  const revokedInvitation = await database.query(
    `SELECT i.status AS invitation_status, m.status AS membership_status
     FROM public.identity_invitation i
     JOIN public.membership m ON m.id = i.membership_id
     WHERE i.id = $1`,
    [councilInvitationId]
  );
  assert.deepEqual(revokedInvitation.rows, [
    { invitation_status: "REVOKED", membership_status: "REVOKED" }
  ], "revoking a pending invitation also revokes only its unaccepted membership");
  const revocationAudit = await database.query(
    `SELECT action, reason FROM public.audit_event
     WHERE resource_type = 'IDENTITY_INVITATION' AND resource_id = $1
       AND action = 'IDENTITY_INVITATION_REVOKED'`,
    [councilInvitationId]
  );
  assert.equal(revocationAudit.rowCount, 1, "invitation revocation is audited with its reason");

  const reissueState = await database.query(
    `SELECT i.status AS invitation_status, m.status AS membership_status,
            (i.auth_user_id = u.auth_user_id) AS auth_identity_matches,
            (i.normalized_email = lower(u.email_snapshot)) AS email_matches,
            (i.scope = m.scope) AS scope_matches,
            (i.council_id IS NOT DISTINCT FROM m.council_id) AS council_matches,
            (i.school_id IS NOT DISTINCT FROM m.school_id) AS school_matches,
            r.code AS invitation_role,
            ((EXTRACT(MICROSECONDS FROM i.expires_at)::bigint % 1000)::int) AS expires_at_submillisecond_micros,
            EXISTS (
              SELECT 1 FROM public.membership_role mr
              JOIN public.role assigned_role ON assigned_role.id = mr.role_id
              WHERE mr.membership_id = m.id AND assigned_role.code = r.code
            ) AS membership_role_matches
     FROM public.identity_invitation i
     JOIN public.membership m ON m.id = i.membership_id
     JOIN public.app_user u ON u.id = m.app_user_id
     JOIN public.role r ON r.id = i.role_id
     WHERE i.id = $1`,
    [councilInvitationId]
  );
  console.log("INVITATION_REISSUE_STATE", JSON.stringify(reissueState.rows));
  assert.equal(reissueState.rows[0]?.expires_at_submillisecond_micros, 789, "fixture exercises PostgreSQL sub-millisecond expiry precision");

  // A deliberate new appointment can reuse the revoked invitation record,
  // retain its audit history and require fresh verification before access.
  await platformPage.locator("#councilInviteOrganisationId").selectOption(councilId);
  await platformPage.locator("#councilInviteName").fill(multiInviteName);
  await platformPage.locator("#councilInviteEmail").fill(multiInviteEmail);
  await platformPage.locator("#councilInviteReason").fill(
    "The council has approved a new appointment for this administrator."
  );
  await platformPage.getByRole("button", { name: "Assign or invite council administrator" }).click();
  const councilInvitePanel = platformPage.locator("#councilInviteEmail").locator("xpath=../..");
  const reissueFeedback = councilInvitePanel.locator('[role="alert"], [role="status"]');
  await reissueFeedback.waitFor({ state: "visible" });
  const reissueFeedbackText = (await reissueFeedback.textContent())?.trim() ?? "";
  assert.match(
    reissueFeedbackText,
    /A fresh setup link has been requested/,
    `Invitation reissue did not succeed: ${reissueFeedbackText}`
  );
  const reissuedInvitation = await database.query(
    `SELECT i.status AS invitation_status, m.status AS membership_status
     FROM public.identity_invitation i
     JOIN public.membership m ON m.id = i.membership_id
     WHERE i.id = $1`,
    [councilInvitationId]
  );
  assert.deepEqual(reissuedInvitation.rows, [
    { invitation_status: "PENDING", membership_status: "INVITED" }
  ], "a reissued invitation restores only the invited state and grants no access");
  const reissueAudit = await database.query(
    `SELECT action, reason FROM public.audit_event
     WHERE resource_type = 'MEMBERSHIP' AND resource_id = $1
       AND action = 'COUNCIL_ADMIN_INVITATION_REISSUED'`,
    [pendingCouncilMembership.rows[0].id]
  );
  assert.equal(reissueAudit.rowCount, 1, "invitation reissue is audited with its new appointment reason");

  await platformPage.locator("#schoolInviteOrganisationId").selectOption(schoolId);
  await platformPage.locator("#schoolInviteName").fill(reviewerName);
  await platformPage.locator("#schoolInviteEmail").fill(reviewerEmail);
  await platformPage.locator("#schoolInviteReason").fill("Disposable browser E2E school administrator appointment.");
  await platformPage.getByRole("button", { name: "Assign or invite school administrator" }).click();
  await schoolAdministratorPanel.getByRole("status").filter({ hasText: "Existing account assigned. Access is available on the next sign-in." }).waitFor();
  assert.equal(await platformPage.locator("#schoolInviteEmail").inputValue(), "", "successful school administrator assignment clears the form");
  const schoolAdminMembership = await database.query(
    `SELECT m.status, r.code AS role_code
     FROM public.membership m
     JOIN public.membership_role mr ON mr.membership_id = m.id
     JOIN public.role r ON r.id = mr.role_id
     WHERE m.app_user_id = (SELECT id FROM public.app_user WHERE email_snapshot = $1)
       AND m.scope = 'SCHOOL' AND m.school_id = $2`,
    [reviewerEmail, schoolId]
  );
  assert.deepEqual(schoolAdminMembership.rows, [{ status: "ACTIVE", role_code: "SCHOOL_ADMIN" }]);

  await schoolPage.goto(`${baseUrl}/login`);
  await schoolPage.locator("#email").fill(adminEmail);
  await schoolPage.locator("#password").fill(adminPassword);
  await schoolPage.getByRole("button", { name: "Sign in" }).click();
  await schoolPage.waitForURL("**/workspace");
  await schoolPage.getByText(schoolName, { exact: true }).waitFor();
  await schoolPage.getByRole("link", { name: "Open school workspace" }).click();
  await schoolPage.getByRole("heading", { name: schoolName }).waitFor();

  for (const width of [390, 705]) {
    await schoolPage.setViewportSize({ width, height: 900 });
    const layout = await schoolPage.evaluate(() => {
      const navLink = document.querySelector(".sidebar-nav a");
      const navLabel = navLink?.querySelector("span:last-child");
      const shortcut = document.querySelector(".page-heading .workspace-actions .text-button");
      return {
        viewportWidth: window.innerWidth,
        documentWidth: document.documentElement.scrollWidth,
        navigationLabelVisible: !!navLabel && getComputedStyle(navLabel).display !== "none" && navLabel.getBoundingClientRect().width > 0,
        navigationIconIsSvg: !!navLink?.querySelector(".nav-symbol svg"),
        shortcutColor: shortcut ? getComputedStyle(shortcut).color : null
      };
    });
    assert.ok(layout.documentWidth <= layout.viewportWidth, `workspace must not overflow horizontally at ${width}px: ${JSON.stringify(layout)}`);
    assert.equal(layout.navigationLabelVisible, true, `navigation labels remain visible at ${width}px`);
    assert.equal(layout.navigationIconIsSvg, true, "navigation uses recognisable SVG icons");
    assert.equal(layout.shortcutColor, "rgb(255, 255, 255)", "school dashboard shortcuts have readable contrast on the dark hero");
  }
  await schoolPage.setViewportSize({ width: 1280, height: 900 });

  await schoolPage.getByRole("link", { name: "Manage class streams" }).click();
  await schoolPage.getByRole("heading", { name: "Class streams" }).waitFor();
  await schoolPage.locator("#streamCode").fill("G7E");
  await schoolPage.locator("#streamName").fill("Grade 7 East");
  await waitForBeforeUnload(schoolPage, true);
  await schoolPage.getByRole("button", { name: "Add stream" }).click();
  await schoolPage.waitForURL("**/streams?result=created");
  await waitForBeforeUnload(schoolPage, false);
  await schoolPage.getByRole("cell", { name: "G7E" }).waitFor();
  const stream = await database.query(
    "SELECT id FROM public.school_stream WHERE school_id = $1 AND code = 'G7E'",
    [schoolId]
  );
  assert.equal(stream.rowCount, 1, "stream form persists one school-scoped stream");
  await schoolPage.locator("#streamCode").fill("G7E");
  await schoolPage.locator("#streamName").fill("Grade 7 East duplicate");
  await waitForBeforeUnload(schoolPage, true);
  await schoolPage.getByRole("button", { name: "Add stream" }).click();
  await schoolPage.getByRole("alert").filter({ hasText: "already in use at this school" }).waitFor();
  assert.equal(await schoolPage.locator("#streamCode").inputValue(), "G7E", "duplicate stream code remains available for correction");
  assert.equal(await schoolPage.locator("#streamName").inputValue(), "Grade 7 East duplicate", "stream name remains available after duplicate rejection");
  await waitForBeforeUnload(schoolPage, true);
  await schoolPage.locator("#streamCode").fill("G7W");
  await schoolPage.locator("#streamName").fill("Grade 7 West");
  await schoolPage.getByRole("button", { name: "Add stream" }).click();
  await schoolPage.getByRole("cell", { name: "G7W" }).waitFor();
  await waitForBeforeUnload(schoolPage, false);
  const secondStream = await database.query(
    "SELECT id FROM public.school_stream WHERE school_id = $1 AND code = 'G7W'",
    [schoolId]
  );
  assert.equal(secondStream.rowCount, 1, "second stream is created for stream-scope testing");

  const firstStreamRow = schoolPage.getByRole("row").filter({ hasText: "G7E" });
  await firstStreamRow.getByRole("button", { name: "Deactivate" }).click();
  await schoolPage.waitForURL("**/streams?result=deactivated");
  const inactiveStream = await database.query("SELECT status FROM public.school_stream WHERE id = $1", [stream.rows[0].id]);
  assert.equal(inactiveStream.rows[0].status, "INACTIVE", "deactivation preserves the stream record and marks it inactive");
  await schoolPage.getByRole("row").filter({ hasText: "G7E" }).getByRole("button", { name: "Reactivate" }).click();
  await schoolPage.waitForURL("**/streams?result=reactivated");
  const reactivatedStream = await database.query("SELECT status FROM public.school_stream WHERE id = $1", [stream.rows[0].id]);
  assert.equal(reactivatedStream.rows[0].status, "ACTIVE", "the same stream identity can be reactivated without recreating it");

  await schoolPage.getByRole("link", { name: "Back to school workspace" }).click();
  await schoolPage.getByRole("link", { name: "Manage staff and teachers" }).click();
  await schoolPage.getByRole("heading", { name: "Staff and teachers" }).waitFor();
  await schoolPage.locator("#teacherName").fill(teacherName);
  await schoolPage.locator("#teacherEmail").fill(teacherEmail);
  assert.equal(await schoolPage.evaluate(() => {
    const event = new Event("beforeunload", { cancelable: true });
    window.dispatchEvent(event);
    return event.defaultPrevented;
  }), true, "the browser warns before leaving an unsaved teacher invitation");
  await schoolPage.getByRole("button", { name: "Add teacher" }).click();
  await schoolPage.waitForURL("**/staff?result=added");
  assert.equal(await schoolPage.evaluate(() => {
    const event = new Event("beforeunload", { cancelable: true });
    window.dispatchEvent(event);
    return event.defaultPrevented;
  }), false, "the invitation warning clears after successful teacher creation");
  await schoolPage.getByRole("cell", { name: teacherEmail }).waitFor();
  await schoolPage.getByRole("main").getByRole("link", { name: "Teaching assignments", exact: true }).waitFor();
  await schoolPage.getByText(/Without an assignment, the teacher cannot enter marks for an assessment/).waitFor();
  await schoolPage.getByRole("link", { name: "Back to school workspace" }).click();
  await schoolPage.getByRole("heading", { name: schoolName }).waitFor();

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

  await schoolPage.goto(`${baseUrl}/workspace/schools/${schoolId}/staff`);
  await schoolPage.getByRole("heading", { name: "School staff" }).waitFor();
  await schoolPage.locator("#teacherName").fill(teacherName);
  await schoolPage.locator("#teacherEmail").fill(teacherEmail);
  assert.equal(await schoolPage.evaluate(() => {
    const event = new Event("beforeunload", { cancelable: true });
    window.dispatchEvent(event);
    return event.defaultPrevented;
  }), true, "the invitation warning is active while duplicate-entry data remains unsaved");
  await schoolPage.getByRole("button", { name: "Add teacher" }).click();
  await schoolPage.getByRole("alert").filter({ hasText: "already has the Teacher role" }).waitFor();
  assert.equal(await schoolPage.evaluate(() => {
    const event = new Event("beforeunload", { cancelable: true });
    window.dispatchEvent(event);
    return event.defaultPrevented;
  }), true, "the invitation warning remains active after a rejected submission");
  assert.equal(await schoolPage.locator("#teacherName").inputValue(), teacherName,
    "teacher name remains in the invitation form after a duplicate-role rejection");
  assert.equal(await schoolPage.locator("#teacherEmail").inputValue(), teacherEmail,
    "teacher email remains in the invitation form after a duplicate-role rejection");
  const staffSearchForm = schoolPage.getByRole("search", { name: "Search school staff" });
  await staffSearchForm.locator("#schoolStaffSearch").fill(teacherEmail);
  let teacherInvitationSearchWarning = "";
  schoolPage.once("dialog", async (dialog) => {
    teacherInvitationSearchWarning = dialog.message();
    await dialog.dismiss();
  });
  const staffSearchUrl = schoolPage.url();
  await staffSearchForm.locator('button[type="submit"]').click();
  assert.match(teacherInvitationSearchWarning, /unsaved teacher invitation details/i,
    "staff search warns before discarding an unsaved teacher invitation");
  assert.equal(schoolPage.url(), staffSearchUrl,
    "cancelling staff search keeps the invitation page");
  assert.equal(await schoolPage.locator("#teacherName").inputValue(), teacherName,
    "cancelling staff search preserves the unsaved teacher name");
  assert.equal(await schoolPage.locator("#teacherEmail").inputValue(), teacherEmail,
    "cancelling staff search preserves the unsaved teacher email");
  await schoolPage.locator("#teacherName").fill("");
  await schoolPage.locator("#teacherEmail").fill("");
  await waitForBeforeUnload(schoolPage, false);
  await staffSearchForm.locator('button[type="submit"]').click();
  await schoolPage.waitForURL(url => url.searchParams.get("staffSearch") === teacherEmail);
  await schoolPage.getByRole("row").filter({ hasText: teacherEmail }).waitFor({ state: "visible" });
  await staffSearchForm.getByRole("link", { name: "Clear search" }).click();
  await schoolPage.waitForURL(url => !url.searchParams.has("staffSearch"));
  const invitationSearchForm = schoolPage.getByRole("search", { name: "Search teacher invitations" });
  await invitationSearchForm.locator("#teacherInvitationSearch").fill(teacherEmail);
  await invitationSearchForm.locator('button[type="submit"]').click();
  await schoolPage.waitForURL(url => url.searchParams.get("invitationSearch") === teacherEmail);
  await schoolPage.getByText("No teacher invitations match that name or email.").waitFor();
  await invitationSearchForm.getByRole("link", { name: "Clear search" }).click();
  await schoolPage.waitForURL(url => !url.searchParams.has("invitationSearch"));
  await schoolPage.goto(`${baseUrl}/workspace/schools/${schoolId}`);

  // Complete a representative assessment journey through the actual school and council pages.
  const learnerIdentifier = `LEARNER-${suffix.slice(0, 10)}`.toUpperCase();
  const learnerName = "Disposable Assessment Candidate";
  await schoolPage.getByRole("link", { name: "Manage learner register" }).click();
  await schoolPage.getByRole("heading", { name: "Add or complete learner details" }).waitFor();
  await schoolPage.locator("#learnerIdentifier").fill(learnerIdentifier);
  await schoolPage.locator("#displayName").fill(learnerName);
  await schoolPage.locator("#genderCode").selectOption("FEMALE");
  await waitForBeforeUnload(schoolPage, true);
  await schoolPage.getByRole("button", { name: "Add to school register" }).click();
  await schoolPage.waitForTimeout(1500);
  const learnerFormState = await schoolPage.locator("form.workspace-form").evaluate(form => ({
    valid: form.checkValidity(),
    invalidFields: [...form.querySelectorAll(":invalid")].map(field => ({ id: field.id, value: field.value, required: field.required, minLength: field.minLength })),
    action: form.getAttribute("action"),
    busy: form.getAttribute("aria-busy"),
    buttonDisabled: form.querySelector('button[type="submit"]')?.disabled
  }));
  const learnerPersistedAfterSubmit = await database.query(
    "SELECT l.id, l.display_name, count(e.id)::int AS enrolments FROM public.learner l LEFT JOIN public.school_enrolment e ON e.learner_id = l.id WHERE l.normalized_identifier = $1 GROUP BY l.id, l.display_name",
    [learnerIdentifier.replace(/\\s+/g, "").toUpperCase()]
  );
  const learnerFormFeedback = {
    status: await schoolPage.locator('[role="status"]').allTextContents(),
    alerts: await schoolPage.locator('[role="alert"]').allTextContents(),
    button: await schoolPage.getByRole("button").filter({ hasText: /Add to school register|Adding learner/ }).first().innerText(),
    identifier: await schoolPage.locator("#learnerIdentifier").inputValue(),
    displayName: await schoolPage.locator("#displayName").inputValue(),
    form: learnerFormState,
    persisted: learnerPersistedAfterSubmit.rows,
    url: schoolPage.url()
  };
  console.log("LEARNER_ENROLMENT_FEEDBACK", JSON.stringify(learnerFormFeedback));
  assert.ok(learnerFormFeedback.status.some(message => message.includes("Learner added to the active school register.")),
    "learner action should report success; received: " + JSON.stringify(learnerFormFeedback));
  await waitForBeforeUnload(schoolPage, false);
  await schoolPage.getByText(learnerIdentifier, { exact: true }).waitFor();
  assert.equal(await schoolPage.locator("#learnerIdentifier").inputValue(), "",
    "successful learner enrolment clears the identifier for the next record after confirming success");
  assert.equal(await schoolPage.locator("#displayName").inputValue(), "",
    "successful learner enrolment clears the learner name for the next record");
  assert.equal(await schoolPage.locator("#genderCode").inputValue(), "",
    "successful learner enrolment clears the optional demographic selection for the next record");
  const learnerRegisterSearch = schoolPage.getByRole("search", { name: "Search learner register" });
  const conflictingLearnerName = "Conflicting Learner Name";
  await schoolPage.locator("#learnerIdentifier").fill(learnerIdentifier);
  await schoolPage.locator("#displayName").fill(conflictingLearnerName);
  await schoolPage.locator("#genderCode").selectOption("MALE");
  await schoolPage.getByRole("button", { name: "Add to school register" }).click();
  await schoolPage.getByRole("alert").filter({ hasText: "different learner name" }).waitFor();
  assert.equal(await schoolPage.locator("#learnerIdentifier").inputValue(), learnerIdentifier,
    "the learner identifier remains in the form after an identity conflict");
  assert.equal(await schoolPage.locator("#displayName").inputValue(), conflictingLearnerName,
    "the entered learner name remains in the form after an identity conflict");
  assert.equal(await schoolPage.locator("#genderCode").inputValue(), "MALE",
    "the selected optional gender remains in the form after an identity conflict");
  let learnerSearchWarning = "";
  schoolPage.once("dialog", async (dialog) => {
    learnerSearchWarning = dialog.message();
    await dialog.dismiss();
  });
  const learnerRegisterUrl = schoolPage.url();
  await learnerRegisterSearch.locator("#learnerIdentifierSearch").fill(learnerName);
  await learnerRegisterSearch.locator('button[type="submit"]').click();
  assert.match(learnerSearchWarning, /unsaved learner details/i,
    "search submission warns before discarding an unsaved learner registration");
  assert.equal(schoolPage.url(), learnerRegisterUrl,
    "cancelling learner search keeps the current register page");
  assert.equal(await schoolPage.locator("#learnerIdentifier").inputValue(), learnerIdentifier,
    "cancelling learner search preserves the conflicting learner identifier");
  assert.equal(await schoolPage.locator("#displayName").inputValue(), conflictingLearnerName,
    "cancelling learner search preserves the entered learner name");
  await waitForBeforeUnload(schoolPage, true);
  const secondLearnerIdentifier = `LEARNER-${suffix.slice(0, 8)}-B`.toUpperCase();
  const secondLearnerName = "Disposable Manual Correction Candidate";
  await schoolPage.locator("#learnerIdentifier").fill(secondLearnerIdentifier);
  await schoolPage.waitForFunction(() => document.querySelector("#genderCode")?.value === "");
  assert.equal(await schoolPage.locator("#genderCode").inputValue(), "",
    "changing learner identity clears demographic values selected for the previous identity");
  await schoolPage.locator("#displayName").fill(secondLearnerName);
  await schoolPage.getByRole("button", { name: "Add to school register" }).click();
  await schoolPage.getByText(secondLearnerIdentifier, { exact: true }).waitFor();
  await learnerRegisterSearch.locator("#learnerIdentifierSearch").fill(learnerName);
  await learnerRegisterSearch.locator('button[type="submit"]').click();
  await schoolPage.waitForURL(url => url.searchParams.get("identifier") === learnerName);
  await schoolPage.getByRole("row").filter({ hasText: learnerIdentifier }).waitFor({ state: "visible" });
  await learnerRegisterSearch.locator("#learnerIdentifierSearch").fill(learnerIdentifier);
  await learnerRegisterSearch.locator('button[type="submit"]').click();
  await schoolPage.waitForURL(url => url.searchParams.get("identifier") === learnerIdentifier);
  await schoolPage.getByRole("row").filter({ hasText: learnerIdentifier }).waitFor({ state: "visible" });
  await schoolPage.getByRole("link", { name: "Clear search" }).click();
  await schoolPage.waitForURL(url => !url.searchParams.has("identifier"));
  const learnerDemographics = await database.query(
    "SELECT learner_identifier, gender_code FROM public.learner WHERE learner_identifier = ANY($1::text[]) ORDER BY learner_identifier",
    [[learnerIdentifier, secondLearnerIdentifier]]
  );
  assert.equal(learnerDemographics.rowCount, 2);
  assert.equal(learnerDemographics.rows.find((row) => row.learner_identifier === learnerIdentifier)?.gender_code, "FEMALE",
    "the learner register persists an explicitly selected gender for assessment analytics");
  assert.equal(learnerDemographics.rows.find((row) => row.learner_identifier === secondLearnerIdentifier)?.gender_code, null,
    "gender remains unrecorded when the school does not have a verified value");

  await schoolPage.locator("#learnerIdentifier").fill(secondLearnerIdentifier);
  await schoolPage.locator("#displayName").fill(secondLearnerName);
  await schoolPage.locator("#genderCode").selectOption("MALE");
  assert.equal(await schoolPage.locator("#genderCode").inputValue(), "MALE");
  await schoolPage.getByRole("button", { name: "Add to school register" }).click();
  await schoolPage.waitForURL((url) => url.searchParams.get("result") === "gender_recorded");
  await schoolPage.getByText("previously unrecorded gender has now been recorded", { exact: false }).waitFor();
  await schoolPage.locator("#learnerIdentifier").fill(learnerIdentifier);
  await schoolPage.locator("#displayName").fill(learnerName);
  await schoolPage.locator("#genderCode").selectOption("OTHER");
  await waitForBeforeUnload(schoolPage, true);
  await schoolPage.getByRole("button", { name: "Add to school register" }).click();
  await schoolPage.getByText("already actively enrolled", { exact: false }).waitFor();
  await waitForBeforeUnload(schoolPage, false);
  assert.equal(await schoolPage.locator("#learnerIdentifier").inputValue(), "");
  assert.equal(await schoolPage.locator("#displayName").inputValue(), "");
  assert.equal(await schoolPage.locator("#genderCode").inputValue(), "");
  const finalDemographics = await database.query(
    "SELECT learner_identifier, gender_code FROM public.learner WHERE learner_identifier = ANY($1::text[])",
    [[learnerIdentifier, secondLearnerIdentifier]]
  );
  assert.equal(finalDemographics.rows.find((row) => row.learner_identifier === secondLearnerIdentifier)?.gender_code, "MALE",
    "a previously unrecorded gender can be captured for an existing enrolment");
  assert.equal(finalDemographics.rows.find((row) => row.learner_identifier === learnerIdentifier)?.gender_code, "FEMALE",
    "a recorded gender value cannot be overwritten by a later school submission");
  const genderAudit = await database.query(
    "SELECT count(*)::int AS count FROM public.audit_event WHERE action = 'SCHOOL_LEARNER_GENDER_RECORDED' AND resource_id = (SELECT id FROM public.learner WHERE learner_identifier = $1)",
    [secondLearnerIdentifier]
  );
  assert.equal(genderAudit.rows[0].count, 1, "one-time learner gender enrichment is audit logged");

  // Add 49 alphabetically later learners to exercise the second page without changing production data.
  for (let index = 1; index <= 49; index += 1) {
    const identifier = `E2E-PAGE-${suffix}-${String(index).padStart(2, "0")}`;
    const inserted = await database.query(
      "INSERT INTO public.learner (learner_identifier, normalized_identifier, display_name) VALUES ($1, $2, $3) RETURNING id",
      [identifier, identifier.replace(/\s+/g, "").toUpperCase(), `ZZZ Pagination Candidate ${String(index).padStart(2, "0")}`]
    );
    await database.query(
      "INSERT INTO public.school_enrolment (learner_id, school_id, starts_on, status) VALUES ($1, $2, CURRENT_DATE, 'ACTIVE')",
      [inserted.rows[0].id, schoolId]
    );
  }

  const scopeSchoolName = `Scope Coverage School ${suffix.slice(0, 8)}`;
  const scopeSchoolResult = await database.query(
    "INSERT INTO public.school (name, school_type, status) VALUES ($1, 'PUBLIC', 'ACTIVE') RETURNING id",
    [scopeSchoolName]
  );
  const scopeSchoolId = scopeSchoolResult.rows[0].id;
  const scopeCouncilSchoolResult = await database.query(
    "INSERT INTO public.council_school (council_id, school_id, status) VALUES ($1, $2, 'ACTIVE') RETURNING id",
    [councilId, scopeSchoolId]
  );
  const scopeCouncilSchoolId = scopeCouncilSchoolResult.rows[0].id;

  const councilContext = await browser.newContext();
  const councilPage = await councilContext.newPage();
  await councilPage.goto(`${baseUrl}/login`);
  await councilPage.locator("#email").fill(councilAdminEmail);
  await councilPage.locator("#password").fill(councilAdminPassword);
  await councilPage.getByRole("button", { name: "Sign in" }).click();
  await councilPage.waitForURL("**/workspace");
  await councilPage.getByRole("row").filter({ hasText: councilName }).getByRole("link", { name: "Open council workspace" }).click();
  await councilPage.getByRole("heading", { name: councilName }).waitFor();

  const assessmentTitle = `Browser E2E Assessment ${suffix.slice(0, 8)}`;
  const assessmentForm = councilPage.locator("#assessmentTitle").locator("xpath=ancestor::form");
  await councilPage.locator("#assessmentTitle").fill("X");
  await councilPage.locator("#assessmentPeriod").fill("2026 Term 4");
  await councilPage.locator('input[name="gradeCodes"][value="GRADE_7"]').check();
  await councilPage.locator('input[name="gradeCodes"][value="GRADE_8"]').check();
  await waitForBeforeUnload(councilPage, true);
  await assessmentForm.evaluate(form => { form.noValidate = true; });
  await councilPage.getByRole("button", { name: "Create draft assessment" }).click();
  await councilPage.getByRole("alert").filter({ hasText: "valid assessment title and period" }).waitFor();
  await waitForBeforeUnload(councilPage, true);
  assert.equal(await councilPage.locator("#assessmentTitle").inputValue(), "X",
    "assessment title remains available for correction after server validation fails");
  assert.equal(await councilPage.locator("#assessmentPeriod").inputValue(), "2026 Term 4",
    "assessment period remains available after server validation fails");
  assert.equal(await councilPage.locator('input[name="gradeCodes"][value="GRADE_7"]').isChecked(), true,
    "participating grade selection remains available after server validation fails");
  await councilPage.locator("#assessmentTitle").fill(assessmentTitle);
  await councilPage.getByRole("button", { name: "Create draft assessment" }).click();
  await councilPage.getByText(assessmentTitle, { exact: true }).waitFor();
  await waitForBeforeUnload(councilPage, false);
  const assessmentResult = await database.query("SELECT id FROM public.assessment WHERE council_id = $1 AND title = $2", [councilId, assessmentTitle]);
  assert.equal(assessmentResult.rowCount, 1);
  const assessmentId = assessmentResult.rows[0].id;
  const gradeResult = await database.query("SELECT id FROM public.assessment_grade WHERE assessment_id = $1 AND grade_code = 'GRADE_7'", [assessmentId]);
  assert.equal(gradeResult.rowCount, 1);
  const gradeId = gradeResult.rows[0].id;
  const grade8Result = await database.query("SELECT id FROM public.assessment_grade WHERE assessment_id = $1 AND grade_code = 'GRADE_8'", [assessmentId]);
  assert.equal(grade8Result.rowCount, 1);
  const grade8Id = grade8Result.rows[0].id;
  await councilPage.getByRole("link", { name: assessmentTitle }).click();
  const areaForm = councilPage.locator(`#area-${gradeId}`).locator("xpath=ancestor::form");
  await councilPage.locator(`#area-${gradeId}`).fill("X");
  await councilPage.locator(`#area-max-${gradeId}`).fill("80");
  await councilPage.locator(`#area-required-${gradeId}`).uncheck();
  await waitForBeforeUnload(councilPage, true);
  await areaForm.evaluate(form => { form.noValidate = true; });
  await areaForm.getByRole("button", { name: "Add area" }).click();
  await areaForm.getByRole("alert").filter({ hasText: "valid learning area name" }).waitFor();
  assert.equal(await councilPage.locator(`#area-${gradeId}`).inputValue(), "X",
    "learning area name remains after server validation rejects the entry");
  assert.equal(await councilPage.locator(`#area-max-${gradeId}`).inputValue(), "80",
    "maximum mark remains after server validation rejects the entry");
  assert.equal(await councilPage.locator(`#area-required-${gradeId}`).isChecked(), false,
    "required flag remains after server validation rejects the entry");
  await waitForBeforeUnload(councilPage, true);
  await councilPage.locator(`#area-${gradeId}`).fill("Mathematics");
  await councilPage.locator(`#area-max-${gradeId}`).fill("100");
  await councilPage.locator(`#area-required-${gradeId}`).check();
  await areaForm.getByRole("button", { name: "Add area" }).click();
  await councilPage.getByText("Mathematics", { exact: true }).waitFor();
  assert.equal(await councilPage.locator(`#area-${gradeId}`).inputValue(), "",
    "learning area fields clear only after successful persistence");

  const grade8AreaForm = councilPage.locator(`#area-${grade8Id}`).locator("xpath=ancestor::form");
  await councilPage.locator(`#area-${grade8Id}`).fill("Creative Arts");
  await councilPage.locator(`#area-max-${grade8Id}`).fill("100");
  await councilPage.locator(`#area-required-${grade8Id}`).check();
  await grade8AreaForm.getByRole("button", { name: "Add area" }).click();
  await councilPage.getByText("Creative Arts", { exact: true }).waitFor();
  assert.equal(await councilPage.locator(`#area-max-${gradeId}`).inputValue(), "100");
  assert.equal(await councilPage.locator(`#area-required-${gradeId}`).isChecked(), true);
  await waitForBeforeUnload(councilPage, false);

  await councilPage.locator(`#area-${gradeId}`).fill("Science");
  await councilPage.locator(`#area-required-${gradeId}`).uncheck();
  await areaForm.getByRole("button", { name: "Add area" }).click();
  await councilPage.getByText("Science", { exact: true }).waitFor();
  const creativeArtsArea = await database.query(
    "SELECT id FROM public.assessment_learning_area WHERE assessment_grade_id = $1 AND name = 'Creative Arts'",
    [grade8Id]
  );
  assert.equal(creativeArtsArea.rowCount, 1);
  const creativeArtsAreaId = creativeArtsArea.rows[0].id;
  await councilPage.locator(`#area-${gradeId}`).fill("Temporary unsaved area");
  await waitForBeforeUnload(councilPage, true);
  await councilPage.locator(`#area-${gradeId}`).fill("");
  await waitForBeforeUnload(councilPage, false);

  // A council-defined rubric can be created for an edited draft learning area even when no verified curriculum source has been loaded.
  const rubricArea = await database.query(
    "SELECT id FROM public.assessment_learning_area WHERE assessment_grade_id = $1 AND name = 'Science'",
    [gradeId]
  );
  assert.equal(rubricArea.rowCount, 1);
  const rubricAreaId = rubricArea.rows[0].id;
  const rubricRow = councilPage.getByRole("row").filter({ hasText: "Science" });
  await rubricRow.getByText("Create council override", { exact: true }).click();
  const rubricForm = councilPage.locator(`form.assessment-rubric-override-form-${rubricAreaId}`);
  await rubricForm.waitFor({ state: "visible" });
  await rubricForm.locator(`#rubric-title-${rubricAreaId}`).fill("Council Science Rubric");
  const criterionCodes = rubricForm.locator('input[name="criterionCode"]');
  const criterionTitles = rubricForm.locator('input[name="criterionTitle"]');
  const criterionDescriptions = rubricForm.locator('textarea[name="criterionDescription"]');
  await criterionCodes.nth(0).fill("REASONING");
  await criterionTitles.nth(0).fill("Mathematical reasoning");
  await criterionDescriptions.nth(0).fill("Explains the method and reasoning used to solve a problem.");
  await rubricRow.getByRole("button", { name: "Add criterion", exact: true }).click();
  await rubricRow.getByRole("button", { name: "Add criterion", exact: true }).click();
  await criterionCodes.nth(1).fill("FLUENCY");
  await criterionTitles.nth(1).fill("Mathematical fluency");
  await criterionDescriptions.nth(1).fill("Uses mathematical procedures accurately.");
  await criterionCodes.nth(2).fill("APPLICATION");
  await criterionTitles.nth(2).fill("Application");
  await criterionDescriptions.nth(2).fill("Applies mathematical ideas to unfamiliar problems.");

  const levelCodes = rubricForm.locator('input[name="performanceLevelCode"]');
  const levelLabels = rubricForm.locator('input[name="performanceLevelLabel"]');
  await levelCodes.nth(0).fill("MEETS");
  await levelLabels.nth(0).fill("Meets expectation");
  await rubricRow.getByRole("button", { name: "Add performance level", exact: true }).click();
  await rubricRow.getByRole("button", { name: "Add performance level", exact: true }).click();
  await levelCodes.nth(1).fill("APPROACHING");
  await levelLabels.nth(1).fill("Approaching expectation");
  await levelCodes.nth(2).fill("EXCEEDS");
  await levelLabels.nth(2).fill("Exceeds expectation");

  const descriptorFields = rubricForm.locator('textarea[name="descriptorText"]');
  const originalDescriptors = [
    "Reasoning meets", "Reasoning approaching", "Reasoning exceeds",
    "Fluency meets", "Fluency approaching", "Fluency exceeds",
    "Application meets", "Application approaching", "Application exceeds"
  ];
  for (let index = 0; index < originalDescriptors.length; index += 1) {
    await descriptorFields.nth(index).fill(originalDescriptors[index]);
  }

  await rubricRow.getByRole("button", { name: "Remove criterion", exact: true }).nth(1).click();
  await rubricRow.getByRole("button", { name: "Remove performance level", exact: true }).nth(1).click();
  assert.deepEqual(
    await descriptorFields.evaluateAll((fields) => fields.map((field) => field.value)),
    ["Reasoning meets", "Reasoning exceeds", "Application meets", "Application exceeds"],
    "removing middle criteria and performance levels must not reassign descriptors to neighbouring rows"
  );
  const rubricReason = rubricForm.locator(`#rubric-reason-${rubricAreaId}`);
  await rubricReason.fill("x");
  assert.equal(await councilPage.evaluate(() => {
    const event = new Event("beforeunload", { cancelable: true });
    window.dispatchEvent(event);
    return event.defaultPrevented;
  }), true, "the browser warns before leaving while rubric edits are unsaved");
  let rubricNavigationWarning = "";
  councilPage.once("dialog", async (dialog) => {
    rubricNavigationWarning = dialog.message();
    await dialog.dismiss();
  });
  const rubricPageUrl = councilPage.url();
  await councilPage.getByRole("link", { name: "Back to council workspace" }).click();
  assert.match(rubricNavigationWarning, /unsaved rubric changes/i,
    "in-app navigation warns before discarding rubric edits");
  assert.equal(councilPage.url(), rubricPageUrl, "cancelling rubric navigation keeps the current assessment page");
  assert.equal(await rubricReason.inputValue(), "x", "cancelling rubric navigation preserves the reason and other edits");
  await rubricForm.evaluate((form) => { form.noValidate = true; });
  await rubricForm.getByRole("button", { name: "Save immutable rubric override" }).click();
  await rubricForm.getByRole("alert").filter({ hasText: "invalid rubric definition" }).waitFor();
  assert.equal(await councilPage.evaluate(() => {
    const event = new Event("beforeunload", { cancelable: true });
    window.dispatchEvent(event);
    return event.defaultPrevented;
  }), true, "the unsaved-change warning remains after validation failure");
  assert.equal(await criterionCodes.nth(0).inputValue(), "REASONING",
    "criterion definitions survive a server-side rubric validation error");
  assert.equal(await levelCodes.nth(0).inputValue(), "MEETS",
    "performance levels survive a server-side rubric validation error");
  assert.equal(await descriptorFields.nth(0).inputValue(), originalDescriptors[0],
    "criterion-level descriptors survive a server-side rubric validation error");
  await rubricReason.fill("Council alignment for this assessment");
  await rubricRow.getByRole("button", { name: "Save immutable rubric override" }).click();
  await councilPage.getByText("A new immutable rubric version was saved and audited.", { exact: true }).waitFor();
  assert.equal(await councilPage.evaluate(() => {
    const event = new Event("beforeunload", { cancelable: true });
    window.dispatchEvent(event);
    return event.defaultPrevented;
  }), false, "the unsaved-change warning clears after the rubric is saved");
  const savedRubric = await database.query(
    "SELECT version, source, reason, definition_snapshot FROM public.assessment_learning_area_rubric_version WHERE assessment_learning_area_id = $1 ORDER BY version DESC LIMIT 1",
    [rubricAreaId]
  );
  assert.equal(savedRubric.rowCount, 1);
  assert.equal(savedRubric.rows[0].version, 1);
  assert.equal(savedRubric.rows[0].source, "ASSESSMENT_OVERRIDE");
  assert.equal(savedRubric.rows[0].reason, "Council alignment for this assessment");
  assert.equal(savedRubric.rows[0].definition_snapshot.provenance, "COUNCIL_OVERRIDE");
  assert.deepEqual(savedRubric.rows[0].definition_snapshot.criteria.map((item) => item.code), ["REASONING", "APPLICATION"]);
  assert.deepEqual(savedRubric.rows[0].definition_snapshot.performanceLevels.map((item) => item.code), ["MEETS", "EXCEEDS"]);
  assert.deepEqual(
    savedRubric.rows[0].definition_snapshot.descriptors.map((item) => item.descriptor),
    ["Reasoning meets", "Reasoning exceeds", "Application meets", "Application exceeds"],
    "the persisted rubric must retain each descriptor under its intended criterion and performance level"
  );
  const rubricAudit = await database.query(
    "SELECT id FROM public.audit_event WHERE resource_type = 'ASSESSMENT_LEARNING_AREA' AND resource_id = $1 AND action = 'ASSESSMENT_RUBRIC_OVERRIDDEN'",
    [rubricAreaId]
  );
  assert.equal(rubricAudit.rowCount, 1, "creating an override records a council audit event");

  const opensAt = new Date(Date.now() - 120_000);
  // Keep the assessment open throughout the long browser workflow; close it explicitly near the end.
  const closesAt = new Date(Date.now() + 1_800_000);
  closesAt.setSeconds(0, 0);
  const localDateTime = (date) => {
    const parts = Object.fromEntries(new Intl.DateTimeFormat("en-CA", {
      timeZone: "Africa/Nairobi", year: "numeric", month: "2-digit", day: "2-digit",
      hour: "2-digit", minute: "2-digit", hourCycle: "h23"
    }).formatToParts(date).map((part) => [part.type, part.value]));
    return `${parts.year}-${parts.month}-${parts.day}T${parts.hour}:${parts.minute}`;
  };
  await councilPage.locator("#startsAt").fill(localDateTime(opensAt));
  await councilPage.locator("#closesAt").fill(localDateTime(opensAt));
  await waitForBeforeUnload(councilPage, true);
  await councilPage.getByRole("button", { name: "Save assessment window" }).click();
  await councilPage.getByRole("alert").filter({ hasText: "Closing must be later than opening" }).waitFor();
  await waitForBeforeUnload(councilPage, true);
  assert.equal(await councilPage.locator("#startsAt").inputValue(), localDateTime(opensAt),
    "assessment opening time remains after server validation rejects the window");
  assert.equal(await councilPage.locator("#closesAt").inputValue(), localDateTime(opensAt),
    "assessment closing time remains after server validation rejects the window");
  await councilPage.locator("#closesAt").fill(localDateTime(closesAt));
  await councilPage.getByRole("button", { name: "Save assessment window" }).click();
  await councilPage.getByRole("status").filter({ hasText: "Assessment window saved." }).waitFor();
  await waitForBeforeUnload(councilPage, false);
  await councilPage.locator("#startsAt").fill(localDateTime(new Date(opensAt.getTime() + 60_000)));
  await waitForBeforeUnload(councilPage, true);
  await councilPage.locator("#startsAt").fill(localDateTime(opensAt));
  await waitForBeforeUnload(councilPage, false);

  const schoolSearchForm = councilPage.getByRole("search", { name: "Search affiliated schools" });
  const schoolSearchInput = schoolSearchForm.locator("#assessmentSchoolSearch");
  await schoolSearchInput.fill(schoolName);
  assert.equal(await schoolSearchInput.inputValue(), schoolName, "school-name search input retains the entered value before submission");
  assert.equal(await schoolSearchForm.evaluate(form => new URLSearchParams(new FormData(form)).get("schoolSearch")), schoolName,
    "school-name search value is included in the form submission payload");
  await schoolSearchForm.evaluate(form => form.requestSubmit());
  await councilPage.waitForURL(url => url.searchParams.get("schoolSearch") === schoolName);
  await schoolSearchInput.fill(schoolCode);
  assert.equal(await schoolSearchInput.inputValue(), schoolCode, "school-code search input retains the entered value before submission");
  assert.equal(await schoolSearchForm.evaluate(form => new URLSearchParams(new FormData(form)).get("schoolSearch")), schoolCode,
    "school-code search value is included in the form submission payload");
  await schoolSearchForm.evaluate(form => form.requestSubmit());
  await councilPage.waitForURL(url => url.searchParams.get("schoolSearch") === schoolCode);
  const participationForm = councilPage.locator("form.school-participation-form");
  const selectedSchoolGrade = participationForm.locator(`input[type="checkbox"][value="${councilSchoolId}:${gradeId}"]`);
  const selectedSchoolGrade8 = participationForm.locator(`input[type="checkbox"][value="${councilSchoolId}:${grade8Id}"]`);
  await selectedSchoolGrade.waitFor({ state: "visible" });
  await selectedSchoolGrade.check();
  await selectedSchoolGrade8.check();
  let participationNavigationWarning = "";
  councilPage.once("dialog", async (dialog) => {
    participationNavigationWarning = dialog.message();
    await dialog.dismiss();
  });
  const participationUrlBeforeSearch = councilPage.url();
  await schoolSearchForm.getByRole("button", { name: "Search", exact: true }).click();
  assert.match(participationNavigationWarning, /unsaved school-grade selections/i,
    "search navigation asks before discarding unsaved school-grade selections");
  assert.equal(councilPage.url(), participationUrlBeforeSearch,
    "cancelling the search confirmation keeps the current participation page");
  assert.equal(await selectedSchoolGrade.isChecked(), true,
    "cancelling search keeps the unsaved school-grade choice");
  assert.equal(await selectedSchoolGrade8.isChecked(), true,
    "cancelling search keeps all unsaved school-grade choices");
  await waitForBeforeUnload(councilPage, true);
  await participationForm.evaluate((form) => {
    const invalid = document.createElement("input");
    invalid.type = "hidden";
    invalid.name = "schoolGradePairs";
    invalid.value = "00000000-0000-4000-8000-000000000001:00000000-0000-4000-8000-000000000002";
    invalid.dataset.testInvalidSelection = "true";
    form.append(invalid);
  });
  await participationForm.getByRole("button", { name: "Save school-grade selections" }).click();
  await participationForm.getByRole("alert").filter({ hasText: "no longer valid" }).waitFor();
  assert.equal(await selectedSchoolGrade.isChecked(), true,
    "the selected school-grade pair remains checked after server-side validation rejects a tampered pair");
  assert.equal(await selectedSchoolGrade8.isChecked(), true,
    "all valid school-grade choices remain checked after server-side validation rejects a tampered pair");
  await waitForBeforeUnload(councilPage, true);
  await participationForm.locator('[data-test-invalid-selection="true"]').evaluateAll((inputs) => inputs.forEach((input) => input.remove()));
  await participationForm.getByRole("button", { name: "Save school-grade selections" }).click();
  await councilPage.waitForURL((url) => url.searchParams.get("saved") === "schools");
  await waitForBeforeUnload(councilPage, false);

  // Add grade 8 coverage at a second school, then safely remove that grade from
  // the first school while preserving the overall grade coverage.
  await schoolSearchInput.fill(scopeSchoolName);
  await schoolSearchForm.evaluate(form => form.requestSubmit());
  await councilPage.waitForURL(url => url.searchParams.get("schoolSearch") === scopeSchoolName);
  const scopeSchoolGrade8 = participationForm.locator(`input[type="checkbox"][value="${scopeCouncilSchoolId}:${grade8Id}"]`);
  await scopeSchoolGrade8.waitFor({ state: "visible" });
  await scopeSchoolGrade8.check();
  await participationForm.getByRole("button", { name: "Save school-grade selections" }).click();
  await Promise.race([
    councilPage.waitForURL((url) => url.searchParams.has("saved") || url.searchParams.has("error"), { timeout: 20_000 }).catch(() => null),
    participationForm.getByRole("alert").waitFor({ timeout: 20_000 }).catch(() => null)
  ]);
  const scopeAdditionUrl = new URL(councilPage.url());
  if (scopeAdditionUrl.searchParams.get("saved") !== "schools") {
    const scopeAdditionError = await participationForm.getByRole("alert").innerText().catch(() => "No inline error was rendered");
    throw new Error("Adding grade-8 coverage to the second school failed: " + scopeAdditionError);
  }
  await waitForBeforeUnload(councilPage, false);

  await database.query(
    "UPDATE public.assessment_school SET status = 'ACCEPTED', accepted_at = now() WHERE assessment_id = $1 AND council_school_id = ANY($2::uuid[])",
    [assessmentId, [councilSchoolId, scopeCouncilSchoolId]]
  );

  await schoolSearchInput.fill(schoolCode);
  await schoolSearchForm.evaluate(form => form.requestSubmit());
  await councilPage.waitForURL(url => url.searchParams.get("schoolSearch") === schoolCode);
  await selectedSchoolGrade8.uncheck();
  await participationForm.getByRole("button", { name: "Save school-grade selections" }).click();
  await councilPage.waitForURL((url) => url.searchParams.get("saved") === "schools");
  await waitForBeforeUnload(councilPage, false);

  const removedSchoolGrade = await database.query(
    "SELECT 1 FROM public.assessment_school_grade ASG JOIN public.assessment_school AS ASCH ON ASCH.id = ASG.assessment_school_id WHERE ASCH.assessment_id = $1 AND ASCH.council_school_id = $2 AND ASG.assessment_grade_id = $3",
    [assessmentId, councilSchoolId, grade8Id]
  );
  assert.equal(removedSchoolGrade.rowCount, 0, "the selected school-grade pair is removed without deleting the school participation record");
  const otherPageGrade = await database.query(
    "SELECT 1 FROM public.assessment_school_grade ASG JOIN public.assessment_school AS ASCH ON ASCH.id = ASG.assessment_school_id WHERE ASCH.assessment_id = $1 AND ASCH.council_school_id = $2 AND ASG.assessment_grade_id = $3",
    [assessmentId, scopeCouncilSchoolId, grade8Id]
  );
  assert.equal(otherPageGrade.rowCount, 1,
    "saving the filtered school page preserves the grade pair assigned on another search page");
  const correctedParticipation = await database.query(
    "SELECT status, accepted_at FROM public.assessment_school WHERE assessment_id = $1 AND council_school_id = $2",
    [assessmentId, councilSchoolId]
  );
  assert.equal(correctedParticipation.rows[0].status, "INVITED",
    "changing an accepted school's grade scope resets its response to INVITED");
  assert.equal(correctedParticipation.rows[0].accepted_at, null,
    "changing an accepted school's grade scope clears its prior acceptance timestamp");
  const scopeAudit = await database.query(
    "SELECT after_ref FROM public.audit_event WHERE resource_type = 'ASSESSMENT' AND resource_id = $1 AND action = 'ASSESSMENT_SCHOOL_SCOPE_UPDATED' ORDER BY occurred_at DESC LIMIT 1",
    [assessmentId]
  );
  assert.equal(scopeAudit.rowCount, 1, "school-grade scope correction is audited");
  assert.deepEqual(scopeAudit.rows[0].after_ref.removedSchoolGradePairs, [
    { councilSchoolId, assessmentGradeId: grade8Id }
  ]);

  // Removing the final grade from a participating school remains blocked.
  await selectedSchoolGrade.uncheck();
  await participationForm.getByRole("button", { name: "Save school-grade selections" }).click();
  await participationForm.getByRole("alert").filter({ hasText: "Each currently participating school must retain at least one eligible grade" }).waitFor();
  assert.equal(await selectedSchoolGrade.isChecked(), false,
    "a rejected final-grade removal preserves the user's local selection for correction");
  await selectedSchoolGrade.check();
  await waitForBeforeUnload(councilPage, false);


  // Verify whole-school withdrawal while a replacement school covers every
  // required grade. The action must preserve the withdrawn school's history.
  await database.query(
    "INSERT INTO public.assessment_school_grade (assessment_school_id, assessment_id, assessment_grade_id) SELECT id, $1, $3 FROM public.assessment_school WHERE assessment_id = $1 AND council_school_id = $2 ON CONFLICT DO NOTHING",
    [assessmentId, scopeCouncilSchoolId, gradeId]
  );
  await councilPage.reload();
  const withdrawalReason = councilPage.locator(`#withdraw-reason-${councilSchoolId}`);
  await withdrawalReason.waitFor({ state: "visible" });
  await withdrawalReason.fill("School requested removal before assessment opening.");
  let withdrawalConfirmation = "";
  councilPage.once("dialog", async (dialog) => {
    withdrawalConfirmation = dialog.message();
    await dialog.accept();
  });
  const withdrawalForm = withdrawalReason.locator("xpath=ancestor::form");
  await withdrawalForm.getByRole("button", { name: "Withdraw school" }).click();
  assert.match(withdrawalConfirmation, /withdraw .* from this assessment/i);
  await withdrawalForm.waitFor({ state: "detached" });
  const withdrawnParticipation = await database.query(
    "SELECT status FROM public.assessment_school WHERE assessment_id = $1 AND council_school_id = $2",
    [assessmentId, councilSchoolId]
  );
  assert.equal(withdrawnParticipation.rows[0].status, "WITHDRAWN",
    "whole-school withdrawal changes the participation state without deleting the record");
  const retainedGradeHistory = await database.query(
    "SELECT 1 FROM public.assessment_school_grade WHERE assessment_id = $1 AND assessment_school_id = (SELECT id FROM public.assessment_school WHERE assessment_id = $1 AND council_school_id = $2) AND assessment_grade_id = $3",
    [assessmentId, councilSchoolId, gradeId]
  );
  assert.equal(retainedGradeHistory.rowCount, 1,
    "whole-school withdrawal retains historical school-grade links");
  const withdrawalAudit = await database.query(
    "SELECT after_ref FROM public.audit_event WHERE resource_type = 'ASSESSMENT_SCHOOL' AND resource_id = (SELECT id FROM public.assessment_school WHERE assessment_id = $1 AND council_school_id = $2) AND action = 'ASSESSMENT_SCHOOL_WITHDRAWN'",
    [assessmentId, councilSchoolId]
  );
  assert.equal(withdrawalAudit.rowCount, 1, "whole-school withdrawal is audited");
  assert.equal(withdrawalAudit.rows[0].after_ref.recordsPreserved, true);

  // Restore the first school's grade coverage and remove the temporary second
  // school fixture so the rest of the long-running onboarding/report journey
  // remains a single-school scenario.
  // Restore the original single-school fixture directly after verifying the
  // application-level removal path above. This cleanup is intentionally outside
  // the product action under test.
  await database.query(
    "INSERT INTO public.assessment_school_grade (assessment_school_id, assessment_id, assessment_grade_id) SELECT id, $1, $3 FROM public.assessment_school WHERE assessment_id = $1 AND council_school_id = $2 ON CONFLICT DO NOTHING",
    [assessmentId, councilSchoolId, grade8Id]
  );
  await database.query(
    "UPDATE public.assessment_school SET status = 'INVITED', accepted_at = NULL WHERE assessment_id = $1 AND council_school_id = $2",
    [assessmentId, councilSchoolId]
  );
  const restoredSchoolGrade = await database.query(
    "SELECT 1 FROM public.assessment_school_grade ASG JOIN public.assessment_school AS ASCH ON ASCH.id = ASG.assessment_school_id WHERE ASCH.assessment_id = $1 AND ASCH.council_school_id = $2 AND ASG.assessment_grade_id = $3",
    [assessmentId, councilSchoolId, grade8Id]
  );
  assert.equal(restoredSchoolGrade.rowCount, 1,
    "the single-school fixture regains its grade-8 pair before the remaining lifecycle journey");
  await database.query(
    "DELETE FROM public.assessment_school_grade WHERE assessment_school_id IN (SELECT id FROM public.assessment_school WHERE assessment_id = $1 AND council_school_id = $2)",
    [assessmentId, scopeCouncilSchoolId]
  );
  await database.query(
    "DELETE FROM public.assessment_school WHERE assessment_id = $1 AND council_school_id = $2",
    [assessmentId, scopeCouncilSchoolId]
  );
  const temporaryParticipation = await database.query(
    "SELECT 1 FROM public.assessment_school WHERE assessment_id = $1 AND council_school_id = $2",
    [assessmentId, scopeCouncilSchoolId]
  );
  assert.equal(temporaryParticipation.rowCount, 0,
    "the temporary coverage school is removed before the unrelated single-school lifecycle journey");

  const participationSection = councilPage.getByRole("heading", { name: "Participating schools and grade eligibility" }).locator("xpath=ancestor::section");
  await participationSection.getByRole("rowheader", { name: schoolName }).waitFor();
  await councilPage.getByRole("button", { name: "Validate and mark as configured" }).click();
  await councilPage.waitForURL((url) => url.searchParams.has("configured") || url.searchParams.has("error"));
  assert.equal(new URL(councilPage.url()).searchParams.get("configured"), "1",
    "the restored single-school configuration is complete; error=" + new URL(councilPage.url()).searchParams.get("error"));

  // Required schools must explicitly accept the invitation before the council can open intake.
  await schoolPage.goto(`${baseUrl}/workspace/schools/${schoolId}`);
  await schoolPage.getByRole("link", { name: "Manage teaching assignments" }).waitFor();
  await schoolPage.getByRole("rowheader", { name: "Signed-in member" }).waitFor();
  const invitationRow = schoolPage.getByRole("row").filter({ hasText: assessmentTitle });
  await invitationRow.getByRole("button", { name: "Accept" }).click();
  await schoolPage.getByText("The school accepted the assessment invitation.", { exact: false }).waitFor();

  let reopenConfirmation = "";
  councilPage.once("dialog", async (dialog) => {
    reopenConfirmation = dialog.message();
    await dialog.accept();
  });
  await councilPage.getByRole("button", { name: "Reopen configuration" }).click();
  assert.match(reopenConfirmation, /accepted schools will be returned to invited/i);
  await councilPage.waitForURL((url) => url.searchParams.get("reopened") === "1");
  await councilPage.getByRole("status").filter({ hasText: "Accepted schools have been returned to INVITED" }).waitFor();
  const reopenedAssessment = await database.query(
    "SELECT status FROM public.assessment WHERE id = $1",
    [assessmentId]
  );
  assert.equal(reopenedAssessment.rows[0].status, "DRAFT");
  const reopenedParticipation = await database.query(
    "SELECT status, accepted_at FROM public.assessment_school WHERE assessment_id = $1 AND council_school_id = $2",
    [assessmentId, councilSchoolId]
  );
  assert.equal(reopenedParticipation.rows[0].status, "INVITED");
  assert.equal(reopenedParticipation.rows[0].accepted_at, null,
    "reopening configuration clears the previous school acceptance timestamp");
  const reopenAudit = await database.query(
    "SELECT after_ref FROM public.audit_event WHERE resource_type = 'ASSESSMENT' AND resource_id = $1 AND action = 'ASSESSMENT_CONFIGURATION_REOPENED'",
    [assessmentId]
  );
  assert.equal(reopenAudit.rowCount, 1, "reopening configuration is recorded in the append-only audit log");
  assert.equal(reopenAudit.rows[0].after_ref.invitationDelivery, "NOT_SENT");

  await councilPage.getByText("Edit Creative Arts", { exact: true }).click();
  await councilPage.locator(`#edit-area-name-${creativeArtsAreaId}`).fill("Integrated Science");
  await councilPage.locator(`#edit-area-max-${creativeArtsAreaId}`).fill("90");
  const creativeArtsEditForm = councilPage.locator(`form.assessment-learning-area-edit-form-${creativeArtsAreaId}`);
  await creativeArtsEditForm.getByRole("button", { name: "Save correction" }).click();
  await creativeArtsEditForm.getByRole("status").filter({ hasText: "Learning area updated." }).waitFor();
  const correctedScience = await database.query(
    "SELECT code, name, max_mark::text AS max_mark, required FROM public.assessment_learning_area WHERE id = $1",
    [creativeArtsAreaId]
  );
  assert.equal(correctedScience.rows[0].name, "Integrated Science");
  assert.equal(correctedScience.rows[0].code, "INTEGRATED_SCIENCE");
  assert.equal(correctedScience.rows[0].max_mark, "90.000");
  assert.equal(correctedScience.rows[0].required, true,
    "editing the learning-area name and maximum mark preserves its existing required flag");

  await councilPage.getByRole("button", { name: "Validate and mark as configured" }).click();
  await councilPage.waitForURL((url) => url.searchParams.has("configured") || url.searchParams.has("error"), { timeout: 20_000 });
  const configurationOutcome = new URL(councilPage.url());
  if (configurationOutcome.searchParams.get("configured") !== "1") {
    const diagnostics = await database.query(
      `SELECT a.status, a.starts_at, a.closes_at,
        (SELECT count(*)::int FROM public.assessment_grade g
         WHERE g.assessment_id = a.id AND g.status = 'ACTIVE') AS active_grade_count,
        (SELECT count(*)::int FROM public.assessment_learning_area la
         JOIN public.assessment_grade g ON g.id = la.assessment_grade_id
         WHERE g.assessment_id = a.id AND g.status = 'ACTIVE' AND la.status = 'ACTIVE') AS active_learning_area_count,
        (SELECT count(*)::int FROM public.council_school cs
         JOIN public.school s ON s.id = cs.school_id
         WHERE cs.council_id = a.council_id AND cs.status = 'ACTIVE' AND s.status = 'ACTIVE'
           AND (cs.starts_at IS NULL OR cs.starts_at <= now())
           AND (cs.ends_at IS NULL OR cs.ends_at > now())) AS active_affiliation_count,
        (SELECT count(*)::int FROM public.assessment_school p
         WHERE p.assessment_id = a.id AND p.status IN ('INVITED', 'ACCEPTED', 'ACTIVE')) AS eligible_participation_count,
        (SELECT count(*)::int FROM public.assessment_school_grade sg
         JOIN public.assessment_school p ON p.id = sg.assessment_school_id
         WHERE p.assessment_id = a.id AND p.status IN ('INVITED', 'ACCEPTED', 'ACTIVE')) AS eligible_grade_pair_count
       FROM public.assessment a WHERE a.id = $1`
      , [assessmentId]
    );
    throw new Error(`Assessment configuration did not complete: error=${configurationOutcome.searchParams.get("error")}, state=${JSON.stringify(diagnostics.rows[0] ?? null)}`);
  }
  await councilPage.getByRole("button", { name: "Open assessment" }).waitFor();
  await schoolPage.goto(`${baseUrl}/workspace/schools/${schoolId}`);
  const renewedInvitationRow = schoolPage.getByRole("row").filter({ hasText: assessmentTitle });
  await renewedInvitationRow.getByRole("button", { name: "Accept" }).click();
  await schoolPage.getByText("The school accepted the assessment invitation.", { exact: false }).waitFor();

  await councilPage.getByRole("button", { name: "Open assessment" }).click();
  await councilPage.getByText("open", { exact: true }).waitFor();

  await schoolPage.goto(`${baseUrl}/workspace/schools/${schoolId}`);
  await schoolPage.getByRole("link", { name: "Manage learners and results" }).click();
  await schoolPage.getByRole("heading", { name: assessmentTitle }).waitFor();
  const learnerSelectionSection = schoolPage.locator('section[aria-labelledby="candidate-title"]');
  await schoolPage.getByText("Showing 1–50 of 51 available learners.", { exact: false }).waitFor();
  await schoolPage.getByText("Search terms are sent securely in a POST request and are not added to the page URL.", { exact: false }).waitFor();
  const candidateSearch = learnerSelectionSection.getByRole("search", { name: "Search available assessment learners" });
  const candidateSearchInput = candidateSearch.locator("#assessmentLearnerIdentifier");
  await candidateSearchInput.fill(learnerName);
  await candidateSearch.getByRole("button", { name: "Search", exact: true }).click();
  await schoolPage.getByText("Showing 1–1 of 1 available learners.", { exact: false }).waitFor();
  assert.equal(schoolPage.url().includes(learnerName), false,
    "learner-name search terms are not exposed in the page URL");
  assert.equal(new URL(schoolPage.url()).searchParams.has("learnerIdentifier"), false,
    "learner search does not add a personal-data query parameter");
  await candidateSearchInput.fill(learnerIdentifier);
  await candidateSearch.getByRole("button", { name: "Search", exact: true }).click();
  await schoolPage.getByText("Showing 1–1 of 1 available learners.", { exact: false }).waitFor();
  const searchedCandidateRow = learnerSelectionSection.getByRole("row").filter({ hasText: learnerIdentifier });
  await searchedCandidateRow.waitFor({ state: "visible" });
  assert.equal(await searchedCandidateRow.count(), 1,
    "candidate search returns the learner whose identifier matches the prefix");
  assert.equal(await learnerSelectionSection.getByRole("row").filter({ hasText: secondLearnerIdentifier }).count(), 0,
    "candidate search excludes non-matching learner identifiers");
  assert.equal(schoolPage.url().includes(learnerIdentifier), false,
    "learner identifiers are not exposed in the page URL");
  await candidateSearch.getByRole("button", { name: "Clear search" }).click();
  await schoolPage.getByText("Showing 1–50 of 51 available learners.", { exact: false }).waitFor();
  await learnerSelectionSection.getByRole("button", { name: "Next", exact: true }).click();
  await schoolPage.getByText("Page 2 of 2", { exact: true }).waitFor();
  assert.equal(await learnerSelectionSection.locator("tbody tr").count(), 1,
    "candidate selection paginates the full active register instead of stopping at the first 1,000");
  await learnerSelectionSection.getByRole("button", { name: "Previous", exact: true }).click();
  await schoolPage.getByText("Page 1 of 2", { exact: true }).waitFor();
  const learnerSelectionTable = learnerSelectionSection.locator("table").first();
  const candidateRow = learnerSelectionTable.getByRole("row").filter({ hasText: learnerIdentifier });
  const secondCandidateRow = learnerSelectionTable.getByRole("row").filter({ hasText: secondLearnerIdentifier });
  const learnerId = await candidateRow.locator('input[name="learnerIds"]').inputValue();
  const secondLearnerId = await secondCandidateRow.locator('input[name="learnerIds"]').inputValue();
  await candidateRow.locator('input[name="learnerIds"]').check();
  await candidateRow.locator('select[name="grade_' + learnerId + '"]').selectOption(gradeId);
  const streamSelect = candidateRow.locator('select[name="stream_' + learnerId + '"]');
  const visibleStreamOptions = await streamSelect.locator("option").evaluateAll((options) => options.map((option) => ({ value: option.value, label: option.textContent })));
  const databaseStreams = await database.query("SELECT id, code, status FROM public.school_stream WHERE school_id = $1 ORDER BY code", [schoolId]);
  if (!visibleStreamOptions.some((option) => option.value === secondStream.rows[0].id)) {
    throw new Error("Assessment page stream options do not match active school streams: " + JSON.stringify({
      expectedStreamId: secondStream.rows[0].id, visibleStreamOptions, databaseStreams: databaseStreams.rows
    }));
  }
  await streamSelect.selectOption(secondStream.rows[0].id);
  await secondCandidateRow.locator('input[name="learnerIds"]').check();
  await secondCandidateRow.locator('select[name="grade_' + secondLearnerId + '"]').selectOption(gradeId);
  const invalidStreamId = randomUUID();
  const invalidStreamSelect = secondCandidateRow.locator('select[name="stream_' + secondLearnerId + '"]');
  await invalidStreamSelect.evaluate((element, streamId) => {
    const option = document.createElement("option");
    option.value = streamId;
    option.textContent = "Invalid test stream";
    element.append(option);
  }, invalidStreamId);
  await invalidStreamSelect.selectOption(invalidStreamId);

  let candidateNavigationWarning = "";
  schoolPage.once("dialog", async (dialog) => {
    candidateNavigationWarning = dialog.message();
    await dialog.dismiss();
  });
  const candidateUrlBeforeSearch = schoolPage.url();
  await candidateSearchInput.fill("uncommitted learner search");
  await candidateSearch.getByRole("button", { name: "Search", exact: true }).click();
  assert.match(candidateNavigationWarning, /unsaved learner selections or grade assignments/i,
    "search navigation asks before discarding an unsaved learner batch");
  assert.equal(schoolPage.url(), candidateUrlBeforeSearch,
    "cancelling a learner search keeps the current assessment page");
  assert.equal(await candidateRow.locator('input[name="learnerIds"]').isChecked(), true,
    "cancelling learner search preserves the first selected learner");
  assert.equal(await secondCandidateRow.locator('input[name="learnerIds"]').isChecked(), true,
    "cancelling learner search preserves the second selected learner");
  assert.equal(await streamSelect.inputValue(), secondStream.rows[0].id,
    "cancelling learner search preserves the first learner's stream");
  assert.equal(await invalidStreamSelect.inputValue(), invalidStreamId,
    "cancelling learner search preserves the second learner's invalid stream for correction");

  // An invalid stream must reject the complete batch without selecting the valid first row.
  // The server action returns an in-place error and the controlled form keeps every choice.
  await learnerSelectionSection.getByRole("button", { name: "Select chosen learners" }).click();
  await learnerSelectionSection.getByRole("alert").filter({ hasText: "class streams" }).waitFor();
  assert.equal(await candidateRow.locator('input[name="learnerIds"]').isChecked(), true,
    "the first learner remains selected after a rejected batch");
  assert.equal(await candidateRow.locator('select[name="grade_' + learnerId + '"]').inputValue(), gradeId,
    "the first learner's grade remains selected after a rejected batch");
  assert.equal(await secondCandidateRow.locator('input[name="learnerIds"]').isChecked(), true,
    "the second learner remains selected after a rejected batch");
  assert.equal(await invalidStreamSelect.inputValue(), invalidStreamId,
    "the invalid stream choice remains visible so the user can correct it without starting over");
  await waitForBeforeUnload(schoolPage, true);

  const candidateSelectionParticipation = await database.query(
    "SELECT id FROM public.assessment_school WHERE assessment_id = $1 AND council_school_id = $2",
    [assessmentId, councilSchoolId]
  );
  assert.equal(candidateSelectionParticipation.rowCount, 1);
  const rejectedBatchCount = await database.query(
    "SELECT count(*)::int AS count FROM public.assessment_candidate WHERE assessment_school_id = $1",
    [candidateSelectionParticipation.rows[0].id]
  );
  assert.equal(rejectedBatchCount.rows[0].count, 0, "a failed bulk selection must not partially add valid learners");

  // Correct the invalid stream and retry the same in-memory batch without reloading or re-entering choices.
  await invalidStreamSelect.selectOption(stream.rows[0].id);
  await learnerSelectionSection.getByRole("button", { name: "Select chosen learners" }).click();
  await schoolPage.getByRole("status").filter({ hasText: "2 learners selected successfully." }).waitFor();
  await waitForBeforeUnload(schoolPage, false);
  const remainingAvailable = schoolPage.locator('section[aria-labelledby="candidate-title"]');
  const remainingAvailableTable = remainingAvailable.locator("table").first();
  await schoolPage.getByText("Showing 1–49 of 49 available learners.", { exact: false }).waitFor();
  assert.equal(await remainingAvailableTable.getByRole("row").filter({ hasText: learnerIdentifier }).count(), 0,
    "already-selected learners are excluded from the available candidate list");
  assert.equal(await remainingAvailableTable.getByRole("row").filter({ hasText: secondLearnerIdentifier }).count(), 0,
    "the entire selected batch is removed from the available candidate list");

  const selectedCandidateCount = await database.query(
    "SELECT count(*)::int AS count FROM public.assessment_candidate WHERE assessment_school_id = $1",
    [candidateSelectionParticipation.rows[0].id]
  );
  const submissionCount = await database.query(
    "SELECT count(*)::int AS count FROM public.assessment_submission WHERE assessment_school_id = $1",
    [candidateSelectionParticipation.rows[0].id]
  );
  assert.equal(selectedCandidateCount.rows[0].count, 2, "both learners should be selected by the same validated batch");
  assert.equal(submissionCount.rows[0].count, 0, "selecting learners must not start result intake");
  const selectedLearners = await database.query(
    "SELECT l.learner_identifier FROM public.assessment_candidate c JOIN public.learner l ON l.id = c.learner_id WHERE c.assessment_school_id = $1 ORDER BY l.learner_identifier",
    [candidateSelectionParticipation.rows[0].id]
  );
  assert.deepEqual(selectedLearners.rows.map((row) => row.learner_identifier).sort(), [learnerIdentifier, secondLearnerIdentifier].sort(),
    "the bulk operation must include exactly the selected learners");

  const participationResult = await database.query(
    "SELECT id FROM public.assessment_school WHERE assessment_id = $1 AND council_school_id = $2",
    [assessmentId, councilSchoolId]
  );
  assert.equal(participationResult.rowCount, 1);
  const learningAreaResult = await database.query(
    "SELECT id FROM public.assessment_learning_area WHERE assessment_grade_id = $1 AND name = 'Mathematics'",
    [gradeId]
  );
  assert.equal(learningAreaResult.rowCount, 1);

  const workbookBytes = createTestWorkbook([
    ["Learner ID", "Learner Name", "Mathematics"],
    [learnerIdentifier, learnerName, 87],
    [secondLearnerIdentifier, secondLearnerName, 91]
  ]);
  await councilPage.goto(`${baseUrl}/workspace/councils/${councilId}/assessments/${assessmentId}/imports/new`);
  await councilPage.locator('form.admin-form[data-hydrated="true"]').waitFor({ timeout: 15_000 });
  const workbookInput = councilPage.locator("#council-workbook");
  await workbookInput.setInputFiles({
    name: "disposable-council-results.xlsx",
    mimeType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    buffer: workbookBytes
  });
  assert.equal(await workbookInput.evaluate((input) => input.files?.length ?? 0), 1, "the synthetic workbook is selected");
  await councilPage.getByRole("button", { name: "Upload workbook" }).click();
  await councilPage.waitForURL((url) => url.pathname.includes("/imports/") && !url.pathname.endsWith("/imports/new"));
  const importPathParts = new URL(councilPage.url()).pathname.split("/");
  const parentBatchId = importPathParts[importPathParts.length - 1];
  assert.match(parentBatchId, /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i, "upload redirects to a persisted workbook batch");
  await councilPage.locator('form[data-hydrated="true"]').waitFor({ timeout: 15_000 });
  const mappingSection = councilPage.locator('section[aria-label="Mapping for School Results"]');
  const mappingSelects = mappingSection.locator("select");
  await mappingSelects.nth(0).selectOption("INCLUDED");
  await mappingSection.getByText("Worksheet preview").waitFor();
  await mappingSelects.nth(1).selectOption(participationResult.rows[0].id);
  await mappingSelects.nth(2).selectOption(gradeId);
  await mappingSelects.nth(3).selectOption("A");
  await mappingSelects.nth(4).selectOption("B");
  await mappingSelects.nth(6).selectOption("C");
  const councilMappingJson = councilPage.locator('input[name="mappingJson"]');
  const validCouncilMapping = await councilMappingJson.inputValue();
  const invalidCouncilMapping = JSON.parse(validCouncilMapping);
  invalidCouncilMapping.sheets[0].participationId = "00000000-0000-4000-8000-000000000001";
  await councilMappingJson.evaluate((input, value) => { input.value = value; }, JSON.stringify(invalidCouncilMapping));
  await councilPage.getByRole("button", { name: "Validate and reconcile workbook" }).click();
  await councilPage.getByRole("alert").filter({ hasText: "school unavailable" }).waitFor();
  assert.equal(await mappingSelects.nth(0).inputValue(), "INCLUDED", "worksheet classification survives server-side staging rejection");
  assert.equal(await mappingSelects.nth(1).inputValue(), participationResult.rows[0].id, "participating school selection survives staging rejection");
  assert.equal(await mappingSelects.nth(2).inputValue(), gradeId, "grade selection survives staging rejection");
  assert.equal(await mappingSelects.nth(3).inputValue(), "A", "learner identifier mapping survives staging rejection");
  assert.equal(await mappingSelects.nth(4).inputValue(), "B", "learner name mapping survives staging rejection");
  await councilMappingJson.evaluate((input, value) => { input.value = value; }, validCouncilMapping);
  await councilPage.getByRole("button", { name: "Validate and reconcile workbook" }).click();
  await councilPage.waitForURL((url) => url.searchParams.get("staged") === "1", { waitUntil: "commit" });
  const commitButton = councilPage.getByRole("button", { name: "Commit all school drafts atomically" });
  if (await commitButton.count() === 0) {
    console.error("Council workbook staging diagnostic", {
      url: councilPage.url(),
      body: (await councilPage.locator("body").innerText()).slice(0, 3600)
    });
  }
  await commitButton.waitFor({ timeout: 30_000 });
  const stagedCandidates = await database.query(
    `SELECT count(*)::int AS count
     FROM public.staged_candidate sc
     JOIN public.import_batch b ON b.id = sc.import_batch_id
     WHERE b.parent_batch_id = $1`,
    [parentBatchId]
  );
  assert.equal(stagedCandidates.rows[0].count, 2, "both workbook rows are staged against selected candidates");
  await councilPage.getByRole("button", { name: "Commit all school drafts atomically" }).click();
  await councilPage.waitForURL((url) => url.searchParams.get("committed") === "1");

  const committedImport = await database.query(
    `SELECT parent.status AS parent_status, child.status AS child_status,
            sf.sha256, count(DISTINCT sc.id)::int AS staged_candidates,
            count(DISTINCT ic.id)::int AS commits
     FROM public.import_batch parent
     JOIN public.source_file sf ON sf.id = parent.source_file_id
     JOIN public.import_batch child ON child.parent_batch_id = parent.id
     LEFT JOIN public.staged_candidate sc ON sc.import_batch_id = child.id
     LEFT JOIN public.import_commit ic ON ic.import_batch_id = child.id
     WHERE parent.id = $1
     GROUP BY parent.status, child.status, sf.sha256`,
    [parentBatchId]
  );
  assert.equal(committedImport.rowCount, 1);
  assert.equal(committedImport.rows[0].parent_status, "COMMITTED");
  assert.equal(committedImport.rows[0].child_status, "COMMITTED");
  assert.equal(committedImport.rows[0].staged_candidates, 2);
  assert.equal(committedImport.rows[0].commits, 1);
  assert.match(committedImport.rows[0].sha256, /^[0-9a-f]{64}$/);

  await schoolPage.goto(`${baseUrl}/workspace/schools/${schoolId}/staff`);
  await schoolPage.getByRole("link", { name: "Manage teaching assignments" }).click();
  await schoolPage.getByRole("heading", { name: "Assign teachers to learning areas" }).waitFor();
  await schoolPage.locator("#membershipId").selectOption(teacherMembership.rows[0].id);
  await schoolPage.locator("#areaId").selectOption(learningAreaResult.rows[0].id);
  await schoolPage.locator("#schoolStreamId").selectOption(stream.rows[0].id);
  await waitForBeforeUnload(schoolPage, true);
  await schoolPage.getByRole("button", { name: "Save teaching assignment" }).click();
  await schoolPage.getByText("Teaching assignment saved.", { exact: false }).waitFor();
  await waitForBeforeUnload(schoolPage, false);
  await schoolPage.locator("#membershipId").selectOption(teacherMembership.rows[0].id);
  await schoolPage.locator("#areaId").selectOption(learningAreaResult.rows[0].id);
  await schoolPage.locator("#schoolStreamId").selectOption(stream.rows[0].id);
  await waitForBeforeUnload(schoolPage, true);
  await schoolPage.getByRole("button", { name: "Save teaching assignment" }).click();
  await schoolPage.getByRole("alert").filter({ hasText: "already has the selected learning-area" }).waitFor();
  await waitForBeforeUnload(schoolPage, true);
  assert.equal(await schoolPage.locator("#membershipId").inputValue(), teacherMembership.rows[0].id,
    "teacher selection survives a duplicate teaching-assignment rejection");
  assert.equal(await schoolPage.locator("#areaId").inputValue(), learningAreaResult.rows[0].id,
    "learning-area selection survives a duplicate teaching-assignment rejection");
  assert.equal(await schoolPage.locator("#schoolStreamId").inputValue(), stream.rows[0].id,
    "class-stream selection survives a duplicate teaching-assignment rejection");
  const assignmentSearchForm = schoolPage.getByRole("search", { name: "Search teaching assignments" });
  await assignmentSearchForm.locator("#teachingAssignmentSearch").fill(teacherName);
  let assignmentSearchWarning = "";
  schoolPage.once("dialog", async (dialog) => {
    assignmentSearchWarning = dialog.message();
    await dialog.dismiss();
  });
  const assignmentSearchUrl = schoolPage.url();
  await assignmentSearchForm.locator('button[type="submit"]').click();
  assert.match(assignmentSearchWarning, /unsaved teaching assignment choices/i,
    "assignment search warns before discarding an unsaved teaching assignment");
  assert.equal(schoolPage.url(), assignmentSearchUrl,
    "cancelling assignment search keeps the current teaching assignments page");
  assert.equal(await schoolPage.locator("#membershipId").inputValue(), teacherMembership.rows[0].id,
    "cancelling assignment search preserves the selected teacher");
  assert.equal(await schoolPage.locator("#areaId").inputValue(), learningAreaResult.rows[0].id,
    "cancelling assignment search preserves the selected learning area");
  assert.equal(await schoolPage.locator("#schoolStreamId").inputValue(), stream.rows[0].id,
    "cancelling assignment search preserves the selected class stream");
  await schoolPage.locator("#membershipId").selectOption("");
  await schoolPage.locator("#areaId").selectOption("");
  await schoolPage.locator("#schoolStreamId").selectOption("");
  await waitForBeforeUnload(schoolPage, false);
  await assignmentSearchForm.locator('button[type="submit"]').click();
  await schoolPage.waitForURL(url => url.searchParams.get("assignmentSearch") === teacherName);
  await schoolPage.getByRole("row").filter({ hasText: teacherName }).filter({ hasText: "Mathematics" }).waitFor({ state: "visible" });
  await assignmentSearchForm.getByRole("link", { name: "Clear search" }).click();
  await schoolPage.waitForURL(url => !url.searchParams.has("assignmentSearch"));

  const persistedAssignment = await database.query(
    `SELECT count(*)::int AS count FROM public.teacher_assignment
     WHERE membership_id = $1 AND assessment_learning_area_id = $2
       AND school_stream_id = $3 AND status = 'ACTIVE'`,
    [teacherMembership.rows[0].id, learningAreaResult.rows[0].id, stream.rows[0].id]
  );
  assert.equal(persistedAssignment.rows[0].count, 1, "school administrator creates one Grade 7 East Mathematics assignment");

  const teacherContext = await browser.newContext();
  const teacherPage = await teacherContext.newPage();
  await teacherPage.goto(`${baseUrl}/login`);
  await teacherPage.locator("#email").fill(teacherEmail);
  await teacherPage.locator("#password").fill(teacherPassword);
  await teacherPage.getByRole("button", { name: "Sign in" }).click();
  await teacherPage.waitForURL("**/workspace");
  await teacherPage.goto(`${baseUrl}/workspace/schools/${schoolId}`);
  await teacherPage.getByText("Open accepted assessments to work with your assigned candidates and learning areas.", { exact: true }).waitFor();
  await teacherPage.getByRole("heading", { name: "My teaching assignments" }).waitFor();
  const assignmentRow = teacherPage.getByRole("row").filter({ hasText: assessmentTitle }).filter({ hasText: "Mathematics" });
  await assignmentRow.getByText("Grade 7", { exact: true }).waitFor();
  await assignmentRow.getByText("Grade 7 East", { exact: true }).waitFor();
  await assignmentRow.getByRole("link", { name: "Open assessment" }).waitFor();
  await teacherPage.getByRole("rowheader", { name: "Signed-in member" }).waitFor();
  for (const label of ["Learner register", "Staff and teachers", "Class streams", "Teaching assignments"]) {
    assert.equal(await teacherPage.locator(".sidebar-nav").getByRole("link", { name: label, exact: true }).count(), 0,
      "teachers do not see role-restricted sidebar navigation: " + label);
  }
  for (const label of ["Manage learner register", "Manage class streams", "Manage staff and teachers", "Manage teaching assignments"]) {
    assert.equal(await teacherPage.getByRole("link", { name: label }).count(), 0, "teachers do not see the " + label + " administration shortcut");
  }
  await teacherPage.getByRole("link", { name: "Manage learners and results" }).waitFor();
  await teacherPage.goto(`${baseUrl}/workspace/schools/${schoolId}/assessments/${assessmentId}`);
  await teacherPage.getByRole("heading", { name: assessmentTitle }).waitFor();
  assert.equal(await teacherPage.getByRole("button", { name: "Select chosen learners" }).count(), 0,
    "teachers cannot select candidates for the school");
  assert.equal(await teacherPage.locator("#assessmentLearnerIdentifier").count(), 0,
    "teachers cannot search or receive the unselected school learner register");
  assert.equal(await teacherPage.locator(".marks-grid-section tbody tr").filter({ hasText: learnerName }).count(), 0,
    "a stream-specific teacher cannot see candidates assigned to another stream");
  const otherArea = await database.query(
    "SELECT id, name FROM public.assessment_learning_area WHERE assessment_grade_id = $1 AND name <> 'Mathematics' ORDER BY name LIMIT 1",
    [gradeId]
  );
  const initialGridSection = teacherPage.locator(".marks-grid-section").filter({ hasText: "Grade 7 East" });
  const initialGridForm = initialGridSection.locator("form.marks-grid-form").first();
  assert.equal(await initialGridForm.locator("tbody tr").count(), 1,
    "a stream-scoped teacher sees only candidates assigned to the teacher's stream");
  if (otherArea.rowCount) {
    await initialGridForm.locator('input[name="areaId"]').first().evaluate((element, areaId) => {
      element.value = areaId;
    }, otherArea.rows[0].id);
    await initialGridForm.getByRole("button", { name: "Save draft results" }).click();
    await teacherPage.getByRole("alert").filter({ hasText: "not assigned to every learning area" }).waitFor();
    await teacherPage.reload();
  }

  await schoolPage.goto(`${baseUrl}/workspace/schools/${schoolId}/assessments/${assessmentId}`);
  const teacherImportedAreaId = await runTeacherWorkbookImportE2E({
    database, schoolPage, teacherPage, schoolId, assessmentId,
    teacherMembershipId: teacherMembership.rows[0].id,
    teacherProfileId: teacherProfile.rows[0].id,
    teacherName, streamId: stream.rows[0].id, gradeId,
    mathematicsAreaId: learningAreaResult.rows[0].id,
    candidateIdentifier: secondLearnerIdentifier, candidateName: secondLearnerName,
    outOfScopeCandidateIdentifier: learnerIdentifier, outOfScopeCandidateName: learnerName,
    createTestWorkbook, suffix
  });

  // Restore Mathematics-only access after the workbook helper's optional-area assignment test.
  await database.query(
    `UPDATE public.teacher_assignment
     SET status = 'ACTIVE'
     WHERE membership_id = $1 AND assessment_learning_area_id = $2 AND school_stream_id = $3`,
    [teacherMembership.rows[0].id, learningAreaResult.rows[0].id, stream.rows[0].id]
  );
  await database.query(
    `UPDATE public.teacher_assignment
     SET status = 'INACTIVE'
     WHERE membership_id = $1 AND assessment_learning_area_id = $2 AND school_stream_id = $3`,
    [teacherMembership.rows[0].id, teacherImportedAreaId, stream.rows[0].id]
  );
  const restoredTeacherAssignment = await database.query(
    `SELECT
       (SELECT status FROM public.teacher_assignment WHERE membership_id = $1 AND assessment_learning_area_id = $2 AND school_stream_id = $3) AS mathematics_status,
       (SELECT status FROM public.teacher_assignment WHERE membership_id = $1 AND assessment_learning_area_id = $4 AND school_stream_id = $3) AS optional_status`,
    [teacherMembership.rows[0].id, learningAreaResult.rows[0].id, stream.rows[0].id, teacherImportedAreaId]
  );
  assert.deepEqual(restoredTeacherAssignment.rows[0], { mathematics_status: "ACTIVE", optional_status: "INACTIVE" },
    "the teacher's Mathematics assignment is restored before the manual marks-grid batch test");

  // After the stream-scope boundary has been checked, place both disposable candidates in the same stream
  // to verify all-or-nothing multi-row entry and preservation of invalid values for correction.
  await database.query(
    `UPDATE public.assessment_candidate
     SET school_stream_id = $1
     WHERE assessment_school_id = $2
       AND learner_id = (SELECT id FROM public.learner WHERE learner_identifier = $3)`,
    [stream.rows[0].id, participationResult.rows[0].id, learnerIdentifier]
  );
  await teacherPage.goto(`${baseUrl}/workspace/schools/${schoolId}/assessments/${assessmentId}`);
  await teacherPage.getByRole("heading", { name: assessmentTitle }).waitFor();
  const batchGrid = teacherPage.locator(".marks-grid-section").filter({ hasText: "Grade 7 East" });
  const batchForm = batchGrid.locator("form.marks-grid-form").first();
  assert.equal(await batchForm.locator("tbody tr").count(), 2, "the grid contains both candidates in the selected grade and stream");
  const firstMathRow = batchForm.locator("tbody tr").filter({ hasText: learnerName });
  const secondMathRow = batchForm.locator("tbody tr").filter({ hasText: secondLearnerName });
  const firstMathMark = firstMathRow.getByLabel("Numeric mark for Mathematics");
  const secondMathMark = secondMathRow.getByLabel("Numeric mark for Mathematics");
  await firstMathMark.focus();
  await teacherPage.keyboard.press("Tab");
  assert.equal(
    await secondMathRow.getByLabel("Mark state for Mathematics").evaluate((element) => element === document.activeElement),
    true,
    "Tab moves from one learner's mark input to the next learner's mark-state control"
  );
  await teacherPage.keyboard.press("Shift+Tab");
  assert.equal(await firstMathMark.evaluate((element) => element === document.activeElement), true,
    "Shift+Tab returns to the preceding mark input");
  await firstMathMark.fill("0");
  assert.equal(await teacherPage.evaluate(() => {
    const event = new Event("beforeunload", { cancelable: true });
    window.dispatchEvent(event);
    return event.defaultPrevented;
  }), true, "the browser is warned before leaving while marks are unsaved");
  await batchForm.evaluate((form) => { form.noValidate = true; });
  await secondMathMark.fill("101");
  let navigationWarning = "";
  teacherPage.once("dialog", async (dialog) => {
    navigationWarning = dialog.message();
    await dialog.dismiss();
  });
  const marksPageUrl = teacherPage.url();
  await teacherPage.getByRole("link", { name: "Back to school workspace" }).click();
  assert.match(navigationWarning, /unsaved marks/i, "in-app navigation warns before discarding unsaved marks");
  assert.equal(teacherPage.url(), marksPageUrl, "dismissing the navigation warning keeps the teacher on the marks page");
  assert.equal(await firstMathMark.inputValue(), "0", "dismissing the navigation warning preserves the edited mark");
  await batchForm.getByRole("button", { name: "Save draft results" }).click();
  await batchForm.getByRole("alert").filter({ hasText: "Correct the highlighted cells" }).waitFor();
  assert.equal(await firstMathMark.inputValue(), "0", "valid entries remain visible after a rejected batch");
  assert.equal(await secondMathMark.inputValue(), "101", "the invalid entry remains visible for correction");
  const rejectedMarks = await database.query(
    `SELECT l.learner_identifier, r.mark_state, r.numeric_mark::text AS numeric_mark
     FROM public.assessment_submission s
     JOIN public.submission_revision revision ON revision.id = s.current_revision_id
     JOIN public.candidate_result cr ON cr.submission_revision_id = revision.id
     JOIN public.assessment_candidate ac ON ac.id = cr.assessment_candidate_id
     JOIN public.learner l ON l.id = ac.learner_id
     JOIN public.learning_area_result r ON r.candidate_result_id = cr.id
     WHERE s.assessment_school_id = $1 AND r.assessment_learning_area_id = $2
     ORDER BY l.learner_identifier`,
    [participationResult.rows[0].id, learningAreaResult.rows[0].id]
  );
  assert.equal(rejectedMarks.rows.find((row) => row.learner_identifier === learnerIdentifier).numeric_mark, "87.000",
    "a valid first cell must not be partially written when another cell fails validation");
  assert.equal(rejectedMarks.rows.find((row) => row.learner_identifier === secondLearnerIdentifier).numeric_mark, "91.000",
    "the invalid cell must not be written");

  await secondMathMark.fill("94");
  assert.equal(await firstMathMark.inputValue(), "0", "the valid first cell remains corrected before retry");
  assert.equal(await secondMathMark.inputValue(), "94", "the invalid cell is corrected before retry");
  const retrySaveButton = batchForm.getByRole("button", { name: "Save draft results" });
  assert.equal(await retrySaveButton.isEnabled(), true, "the save control is re-enabled after the rejected batch finishes");
  assert.notEqual(
    await retrySaveButton.evaluate((button) => getComputedStyle(button).pointerEvents),
    "none",
    "the save control accepts pointer interaction after the rejected batch finishes"
  );
  await retrySaveButton.click();
  const savedBatchStatus = batchForm.getByRole("status").filter({ hasText: "2 result cell(s) saved to the draft and audited." });
  try {
    await savedBatchStatus.waitFor({ timeout: 15000 });
    assert.equal(await teacherPage.evaluate(() => {
      const event = new Event("beforeunload", { cancelable: true });
      window.dispatchEvent(event);
      return event.defaultPrevented;
    }), false, "the unsaved-change warning clears after the batch is saved");
  } catch (error) {
    const gridFeedback = await batchForm.innerText().catch(() => "Grid feedback unavailable");
    const currentMarks = await database.query(
      `SELECT l.learner_identifier, r.mark_state, r.numeric_mark::text AS numeric_mark
       FROM public.assessment_submission s
       JOIN public.submission_revision revision ON revision.id = s.current_revision_id
       JOIN public.candidate_result cr ON cr.submission_revision_id = revision.id
       JOIN public.assessment_candidate ac ON ac.id = cr.assessment_candidate_id
       JOIN public.learner l ON l.id = ac.learner_id
       JOIN public.learning_area_result r ON r.candidate_result_id = cr.id
       WHERE s.assessment_school_id = $1 AND r.assessment_learning_area_id = $2
       ORDER BY l.learner_identifier`,
      [participationResult.rows[0].id, learningAreaResult.rows[0].id]
    );
    throw new Error("Marks-grid retry did not report a successful save. Grid feedback: " + gridFeedback +
      ". Database marks: " + JSON.stringify(currentMarks.rows) +
      ". Original wait error: " + (error instanceof Error ? error.message : String(error)));
  }
  const savedBatchAudit = await database.query(
    `SELECT count(*)::int AS count
     FROM public.audit_event
     WHERE scope_type = 'SCHOOL' AND scope_id = $1
       AND action = 'ASSESSMENT_RESULT_SAVED'
       AND resource_type = 'LEARNING_AREA_RESULT'`,
    [schoolId]
  );
  assert.ok(savedBatchAudit.rows[0].count >= 2, "each changed result cell is audited after the batch succeeds");
  const auditCountAfterSave = savedBatchAudit.rows[0].count;
  const noChangeSaveButton = batchForm.getByRole("button", { name: "Save draft results" });
  await noChangeSaveButton.press("Enter");
  try {
    await batchForm.getByRole("status").filter({ hasText: "No changes to save." }).waitFor({ timeout: 15000 });
  } catch (error) {
    const formFeedback = await batchForm.innerText().catch(() => "Form feedback unavailable");
    const formState = await batchForm.evaluate((form) => {
      const button = form.querySelector('button[type="submit"]');
      return {
        editVersion: form.querySelector('input[name="editVersion"]')?.value,
        ariaBusy: form.getAttribute("aria-busy"),
        buttonDisabled: button?.disabled,
        buttonPointerEvents: button ? getComputedStyle(button).pointerEvents : null
      };
    });
    throw new Error("No-change keyboard save did not report its result. Form state: " +
      JSON.stringify(formState) + ". Feedback: " + formFeedback +
      ". Original wait error: " + (error instanceof Error ? error.message : String(error)));
  }
  const auditCountAfterRetry = await database.query(
    `SELECT count(*)::int AS count
     FROM public.audit_event
     WHERE scope_type = 'SCHOOL' AND scope_id = $1
       AND action = 'ASSESSMENT_RESULT_SAVED'
       AND resource_type = 'LEARNING_AREA_RESULT'`,
    [schoolId]
  );
  assert.equal(auditCountAfterRetry.rows[0].count, auditCountAfterSave,
    "retrying an already-saved batch is idempotent and does not create duplicate audit events");

  // The teacher-import helper uses the school-admin page to change assignments;
  // return it to the assessment workspace before checking submission readiness.
  await schoolPage.goto(`${baseUrl}/workspace/schools/${schoolId}/assessments/${assessmentId}`);
  const finalMarks = await database.query(
    `SELECT l.learner_identifier, r.mark_state, r.numeric_mark::text AS numeric_mark,
            r.source_cell_value_id
     FROM public.assessment_submission s
     JOIN public.submission_revision revision ON revision.id = s.current_revision_id
     JOIN public.candidate_result cr ON cr.submission_revision_id = revision.id
     JOIN public.assessment_candidate ac ON ac.id = cr.assessment_candidate_id
     JOIN public.learner l ON l.id = ac.learner_id
     JOIN public.learning_area_result r ON r.candidate_result_id = cr.id
     WHERE s.assessment_school_id = (SELECT id FROM public.assessment_school WHERE assessment_id = $1 AND council_school_id = $2)
       AND r.assessment_learning_area_id = $3
     ORDER BY l.learner_identifier`,
    [assessmentId, councilSchoolId, learningAreaResult.rows[0].id]
  );
  assert.equal(finalMarks.rowCount, 2);
  assert.equal(finalMarks.rows.find((row) => row.learner_identifier === learnerIdentifier).numeric_mark, "0.000");
  assert.equal(finalMarks.rows.find((row) => row.learner_identifier === secondLearnerIdentifier).numeric_mark, "94.000");
  assert.ok(finalMarks.rows.find((row) => row.learner_identifier === learnerIdentifier).source_cell_value_id,
    "the original workbook cell remains linked to the imported result");

  const teacherResultInSubmission = await database.query(
    `SELECT r.mark_state, r.numeric_mark::text AS numeric_mark, r.source_cell_value_id
     FROM public.assessment_submission s
     JOIN public.submission_revision revision ON revision.id = s.current_revision_id
     JOIN public.candidate_result cr ON cr.submission_revision_id = revision.id
     JOIN public.assessment_candidate ac ON ac.id = cr.assessment_candidate_id
     JOIN public.learner l ON l.id = ac.learner_id
     JOIN public.learning_area_result r ON r.candidate_result_id = cr.id
     WHERE s.assessment_school_id = (
       SELECT id FROM public.assessment_school WHERE assessment_id = $1 AND council_school_id = $2
     ) AND l.learner_identifier = $3 AND r.assessment_learning_area_id = $4`,
    [assessmentId, councilSchoolId, secondLearnerIdentifier, teacherImportedAreaId]
  );
  assert.equal(teacherResultInSubmission.rowCount, 1,
    "the teacher-imported result remains in the current draft revision before school submission");
  assert.equal(teacherResultInSubmission.rows[0].mark_state, "RECORDED");
  assert.equal(teacherResultInSubmission.rows[0].numeric_mark, "96.000");
  assert.ok(teacherResultInSubmission.rows[0].source_cell_value_id,
    "the teacher-imported result retains source workbook lineage through submission readiness");

  await schoolPage.getByRole("button", { name: "Submit completed results to council" }).click();
  await schoolPage.getByText("School results submitted.", { exact: false }).waitFor();

  await councilPage.goto(`${baseUrl}/workspace/councils/${councilId}/assessments/${assessmentId}`);
  const submissionRow = councilPage.getByRole("row").filter({ hasText: schoolName });
  await submissionRow.getByRole("button", { name: "Verify" }).click();
  await councilPage.getByRole("button", { name: "Accept submission" }).waitFor();
  await councilPage.getByRole("button", { name: "Accept submission" }).click();
  await submissionRow.getByRole("cell", { name: "accepted", exact: true }).waitFor();

  // Closing is time-gated. Advance the disposable test assessment deadline after all intake work.
  await database.query("UPDATE public.assessment SET closes_at = now() - interval '1 second' WHERE id = $1", [assessmentId]);
  await councilPage.reload();
  await councilPage.getByRole("button", { name: "Close assessment to submissions" }).click();
  await councilPage.getByRole("link", { name: "Open consolidation and reports" }).click();
  await councilPage.getByRole("button", { name: "Generate consolidation preview" }).click();
  await councilPage.getByRole("heading", { name: "Selected preview" }).waitFor();

  const acceptedSubmission = await database.query(
    `SELECT s.status AS submission_status, r.status AS revision_status
     FROM public.assessment_submission s
     JOIN public.submission_revision r ON r.id = s.current_revision_id
     JOIN public.assessment_school p ON p.id = s.assessment_school_id
     WHERE p.assessment_id = $1 AND p.council_school_id = (SELECT id FROM public.council_school WHERE council_id = $2 AND school_id = $3)`,
    [assessmentId, councilId, schoolId]
  );
  assert.equal(acceptedSubmission.rowCount, 1);
  assert.equal(acceptedSubmission.rows[0].submission_status, "ACCEPTED");
  assert.equal(acceptedSubmission.rows[0].revision_status, "SUBMITTED");
  assert.equal(teacherMembership.rows[0].role_code, "SCHOOL_TEACHER");

  const reportRunId = new URL(councilPage.url()).searchParams.get("run");
  assert.ok(reportRunId, "consolidation preview selects a report run");
  const initialSnapshot = await database.query(
    "SELECT snapshot_hash FROM public.published_snapshot WHERE report_run_id = $1",
    [reportRunId]
  );
  assert.equal(initialSnapshot.rowCount, 1);
  const snapshotHash = initialSnapshot.rows[0].snapshot_hash;

  const reportNarrative = "The council reviewed the submitted candidate results. The figures below are derived from the accepted school revision.";
  await councilPage.locator("#report-narrative").fill(reportNarrative);
  await councilPage.getByRole("button", { name: "Save narrative revision" }).click();
  await councilPage.waitForURL((url) => url.searchParams.get("notice") === "narrative_saved");
  const narrativeRevision = await database.query(
    "SELECT version, content FROM public.report_narrative_revision WHERE report_run_id = $1",
    [reportRunId]
  );
  assert.equal(narrativeRevision.rowCount, 1);
  assert.equal(narrativeRevision.rows[0].version, 1);
  assert.equal(narrativeRevision.rows[0].content, reportNarrative);
  const narrativeAudit = await database.query(
    "SELECT count(*)::int AS count FROM public.audit_event WHERE resource_id = $1 AND action = 'COUNCIL_REPORT_NARRATIVE_UPDATED'",
    [reportRunId]
  );
  assert.equal(narrativeAudit.rows[0].count, 1);
  const hashAfterNarrative = await database.query(
    "SELECT snapshot_hash FROM public.published_snapshot WHERE report_run_id = $1",
    [reportRunId]
  );
  assert.equal(hashAfterNarrative.rows[0].snapshot_hash, snapshotHash, "editing commentary does not change the immutable result snapshot");

  await councilPage.getByRole("button", { name: "Submit for council review" }).click();
  await councilPage.waitForURL((url) => url.searchParams.get("notice") === "submitted");
  await councilPage.getByText("Review the source coverage and candidate results above before deciding.", { exact: false }).waitFor();
  await councilPage.locator("#approve-council-report").waitFor();
  await councilPage.locator("#approve-council-report").click();
  await councilPage.waitForURL((url) => url.searchParams.get("notice") === "approved");
  await councilPage.locator("#publish-council-report").waitFor();
  await councilPage.locator("#publish-council-report").click();
  await councilPage.waitForURL((url) => url.searchParams.get("notice") === "published_v1");
  const candidateDetails = councilPage.locator("#candidate-results-view");
  assert.equal(await candidateDetails.count(), 1, "candidate results are available as a user-controlled detail view");
  assert.equal(await councilPage.locator("#candidate-grade-filter").inputValue(), gradeId,
    "candidate results default to one selected grade rather than all assessment grades");
  await councilPage.getByText("Results update automatically", { exact: true }).waitFor();
  assert.equal(await councilPage.getByRole("button", { name: "View grade" }).count(), 0,
    "changing the grade does not require a separate refresh action");
  assert.equal(await candidateDetails.evaluate((element) => element.open), false, "long result tables start collapsed");
  await candidateDetails.locator("summary").click();
  assert.equal(await candidateDetails.evaluate((element) => element.open), true, "users can expand the candidate results they need");
  const gradeCandidateRows = candidateDetails.locator("tbody tr");
  assert.ok(await gradeCandidateRows.count() > 0, "the selected grade loads its own candidate rows");
  const rowGradeIds = await gradeCandidateRows.evaluateAll((rows) => rows.map((row) => row.getAttribute("data-grade-id")));
  assert.ok(rowGradeIds.every((rowGradeId) => rowGradeId === gradeId), "candidate results never contain learners from another grade");

  const selfPublication = await database.query(
    `SELECT rr.requested_by, approval.approved_by, publication.published_by,
            publication.version, publication.status
     FROM public.report_run rr
     JOIN public.publication_approval approval ON approval.report_run_id = rr.id
     JOIN public.published_snapshot snapshot ON snapshot.report_run_id = rr.id
     JOIN public.publication publication ON publication.published_snapshot_id = snapshot.id
     WHERE rr.id = $1 AND approval.decision = 'APPROVED'`,
    [reportRunId]
  );
  assert.equal(selfPublication.rowCount, 1, "the report has one approved publication record");
  assert.equal(selfPublication.rows[0].approved_by, selfPublication.rows[0].requested_by,
    "the report generator is the recorded approver under the council self-approval policy");
  assert.equal(selfPublication.rows[0].published_by, selfPublication.rows[0].requested_by,
    "the report generator is the recorded publisher under the council self-approval policy");
  assert.equal(selfPublication.rows[0].version, 1);
  assert.equal(selfPublication.rows[0].status, "PUBLISHED");

  const reviewerContext = await browser.newContext();
  const reviewerPage = await reviewerContext.newPage();
  await reviewerPage.goto(`${baseUrl}/login`);
  await reviewerPage.locator("#email").fill(reviewerEmail);
  await reviewerPage.locator("#password").fill(reviewerPassword);
  await reviewerPage.getByRole("button", { name: "Sign in" }).click();
  await reviewerPage.waitForURL("**/workspace");
  const reviewerConsolidationOverride = await database.query(
    `INSERT INTO public.capability_override
       (membership_id, permission_id, effect, resource_scope, reason, created_by)
     SELECT membership.id, permission.id, 'DENY', NULL,
            'E2E: reviewer can inspect reports without generating previews', app_user.id
     FROM public.membership membership
     JOIN public.app_user app_user ON app_user.id = membership.app_user_id
     JOIN public.permission permission ON permission.code = 'council.reports.consolidate'
     WHERE lower(app_user.email_snapshot) = lower($1)
       AND membership.council_id = $2
       AND membership.status = 'ACTIVE'
     RETURNING id`,
    [reviewerEmail, councilId]
  );
  assert.equal(reviewerConsolidationOverride.rowCount, 1, "reviewer is scoped to report review/publication, not consolidation");
  await reviewerPage.goto(`${baseUrl}/workspace/councils/${councilId}/assessments/${assessmentId}`);
  await reviewerPage.getByRole("link", { name: "Open consolidation and reports" }).waitFor();
  await reviewerPage.getByRole("link", { name: "Open consolidation and reports" }).click();
  await reviewerPage.getByRole("heading", { name: "Selected preview" }).waitFor();
  assert.equal(await reviewerPage.getByRole("button", { name: "Generate consolidation preview" }).count(), 0,
    "a reviewer without consolidation permission can inspect reports but cannot generate a new preview");
  await reviewerPage.locator("#report-lifecycle-title").locator("xpath=..").locator(".status-pill").filter({ hasText: "published" }).waitFor();
  await reviewerPage.getByRole("row").filter({ hasText: "Current official version" }).getByText("v1", { exact: true }).waitFor();
  assert.equal(await reviewerPage.locator("#approve-council-report").count(), 0,
    "a second council administrator cannot approve an already published report again");
  assert.equal(await reviewerPage.locator("#publish-council-report").count(), 0,
    "a second council administrator cannot publish the same report run twice");
  await reviewerPage.getByRole("link", { name: "Download PDF" }).waitFor();
  await reviewerPage.getByRole("link", { name: "Download Excel" }).waitFor();
  await reviewerPage.getByRole("link", { name: "Download Word" }).waitFor();

  const reportPath = `/api/councils/${councilId}/assessments/${assessmentId}/reports/${reportRunId}/export`;
  const pdfResponse = await reviewerContext.request.get(`${baseUrl}${reportPath}?format=pdf&grade=${gradeId}`);
  assert.equal(pdfResponse.status(), 200, "approved report PDF export is available to an authorised reviewer");
  assert.ok((pdfResponse.headers()["content-type"] ?? "").includes("application/pdf"));
  assert.equal(pdfResponse.headers()["x-report-snapshot-sha256"], snapshotHash);
  assert.equal(pdfResponse.headers()["x-report-grade"], "Grade 7");
  const pdfBytes = await pdfResponse.body();
  assert.equal(pdfBytes.subarray(0, 8).toString("ascii"), "%PDF-1.4");
  const pdfTextRuns = [...pdfBytes.toString("ascii").matchAll(/\((.*?)\) Tj/g)].map((match) => match[1]);
  assert.ok(pdfTextRuns.join(" ").includes(reportNarrative), "the PDF preserves the complete narrative across wrapped text lines");

  const xlsxResponse = await reviewerContext.request.get(`${baseUrl}${reportPath}?format=xlsx&grade=${gradeId}`);
  assert.equal(xlsxResponse.status(), 200, "approved report Excel export is available to an authorised reviewer");
  assert.match(xlsxResponse.headers()["content-type"] ?? "", /spreadsheetml/);
  assert.equal(xlsxResponse.headers()["x-report-snapshot-sha256"], snapshotHash);
  const xlsxBytes = await xlsxResponse.body();
  assert.equal(xlsxBytes.subarray(0, 2).toString("ascii"), "PK");

  const docxResponse = await reviewerContext.request.get(`${baseUrl}${reportPath}?format=docx&grade=${gradeId}`);
  assert.equal(docxResponse.status(), 200, "approved report Word export is available to an authorised reviewer");
  assert.match(docxResponse.headers()["content-type"] ?? "", /wordprocessingml/);
  assert.equal(docxResponse.headers()["x-report-snapshot-sha256"], snapshotHash);
  const docxFiles = unzipSync(await docxResponse.body());
  assert.ok(docxFiles["word/document.xml"]);
  const docxDocument = strFromU8(docxFiles["word/document.xml"]);
  assert.ok(docxDocument.includes("Grade: Grade 7"));
  assert.ok(docxDocument.includes(reportNarrative));
  assert.ok(docxDocument.includes("Disposable Assessment Candidate"));

  const allPdfResponse = await reviewerContext.request.get(`${baseUrl}${reportPath}?format=pdf&grade=all`);
  assert.equal(allPdfResponse.status(), 200, "all-grade PDF export is available");
  assert.equal(allPdfResponse.headers()["x-report-grade"], "All Grades");
  const allPdfBytes = await allPdfResponse.body();
  const allPdfText = [...allPdfBytes.toString("ascii").matchAll(/\((.*?)\) Tj/g)].map((match) => match[1]).join(" ");
  assert.ok(allPdfText.includes("Grade: Grade 7"), "the all-grade PDF keeps the grade section heading");
  const allXlsxResponse = await reviewerContext.request.get(`${baseUrl}${reportPath}?format=xlsx&grade=all`);
  assert.equal(allXlsxResponse.status(), 200, "all-grade Excel export is available");
  const allXlsxFiles = unzipSync(await allXlsxResponse.body());
  assert.ok(strFromU8(allXlsxFiles["xl/workbook.xml"]).includes("Grade 7 Results"));
  const allDocxResponse = await reviewerContext.request.get(`${baseUrl}${reportPath}?format=docx&grade=all`);
  assert.equal(allDocxResponse.status(), 200, "all-grade Word export is available");
  const allDocxFiles = unzipSync(await allDocxResponse.body());
  assert.ok(strFromU8(allDocxFiles["word/document.xml"]).includes("Grade 7"));


  const artifacts = await database.query(
    "SELECT id, format, storage_key, sha256 FROM public.report_artifact WHERE report_run_id = $1 ORDER BY format, generated_at ASC",
    [reportRunId]
  );
  assert.equal(artifacts.rowCount, 6, "single-grade and all-grade PDF, Excel and Word exports are persisted as report artifacts");
  assert.deepEqual(artifacts.rows.map((item) => item.format).sort(), ["docx", "docx", "pdf", "pdf", "xlsx", "xlsx"],
    "each format persists both the selected-grade and all-grades artifact");
  const savedPdf = artifacts.rows.find((item) => item.format === "pdf");
  assert.ok(savedPdf.storage_key.startsWith(`${councilId}/${assessmentId}/${reportRunId}/`));
  const savedPdfResponse = await reviewerContext.request.get(`${baseUrl}${reportPath.slice(0, -7)}/artifacts/${savedPdf.id}`);
  assert.equal(savedPdfResponse.status(), 200);
  assert.equal(savedPdfResponse.headers()["x-report-artifact-sha256"], savedPdf.sha256);
  assert.deepEqual(await savedPdfResponse.body(), pdfBytes);
  await reviewerPage.reload();
  await reviewerPage.getByRole("heading", { name: "Saved exports" }).waitFor();
  assert.equal(await reviewerPage.getByRole("link", { name: "Download saved file" }).count(), 6);

  const publication = await database.query(
    `SELECT p.status, p.version, r.status AS report_status
     FROM public.publication p
     JOIN public.published_snapshot s ON s.id = p.published_snapshot_id
     JOIN public.report_run r ON r.id = s.report_run_id
     WHERE s.report_run_id = $1`,
    [reportRunId]
  );
  assert.equal(publication.rowCount, 1);
  assert.equal(publication.rows[0].status, "PUBLISHED");
  assert.equal(publication.rows[0].version, 1);
  assert.equal(publication.rows[0].report_status, "PUBLISHED");
  const schoolSnapshotCandidates = await database.query(
    `SELECT result_snapshot->>'schoolId' AS school_id, count(*)::int AS candidate_count
     FROM public.snapshot_candidate_result
     WHERE published_snapshot_id = (SELECT id FROM public.published_snapshot WHERE report_run_id = $1)
     GROUP BY result_snapshot->>'schoolId'`,
    [reportRunId]
  );
  assert.deepEqual(schoolSnapshotCandidates.rows, [{ school_id: schoolId, candidate_count: 2 }],
    "the immutable published snapshot contains the expected school-scoped candidates");

  await schoolPage.goto(`${baseUrl}/workspace/schools/${schoolId}/assessments/${assessmentId}/results`);
  await schoolPage.getByRole("heading", { name: assessmentTitle }).waitFor();
  const schoolResultsScopeMessage = await schoolPage.locator(".workspace-message--subtle").first().textContent();
  console.log("School published-results scope diagnostics:", {
    scopeMessage: schoolResultsScopeMessage,
    snapshotCandidateCount: schoolSnapshotCandidates.rows[0]?.candidate_count ?? 0
  });
  assert.match(schoolResultsScopeMessage ?? "", /These published results belong to this school only/,
    "the registered school administrator receives the school-wide view");
  await schoolPage.getByRole("heading", { name: "School performance" }).waitFor();
  await schoolPage.getByText("Learning-area analysis", { exact: true }).waitFor();
  await schoolPage.getByText("Gender analysis", { exact: true }).waitFor();
  await schoolPage.getByText("Stream analysis", { exact: true }).waitFor();

  await teacherPage.goto(`${baseUrl}/workspace/schools/${schoolId}/assessments/${assessmentId}/results`);
  await teacherPage.getByRole("heading", { name: assessmentTitle }).waitFor();
  await teacherPage.getByText("Learning-area analysis", { exact: true }).waitFor();
  await teacherPage.getByRole("heading", { name: "School performance" }).waitFor();
  await teacherPage.getByText("Gender analysis", { exact: true }).waitFor();
  await teacherPage.getByText("Stream analysis", { exact: true }).waitFor();
  assert.equal(await teacherPage.getByRole("columnheader", { name: "Total", exact: true }).count(), 0,
    "teachers receive school-wide aggregates without unrestricted learner totals");

  const exportAudit = await database.query(
    "SELECT count(*)::int AS count FROM public.audit_event WHERE resource_id = $1 AND action = 'COUNCIL_REPORT_EXPORTED'",
    [reportRunId]
  );
  assert.equal(exportAudit.rows[0].count, 6, "single-grade and all-grade exports are separately audit logged");
  const finalSnapshot = await database.query(
    "SELECT snapshot_hash FROM public.published_snapshot WHERE report_run_id = $1",
    [reportRunId]
  );
  assert.equal(finalSnapshot.rows[0].snapshot_hash, snapshotHash, "review, publication and exports preserve the immutable snapshot hash");
  await reviewerContext.close();

  process.stdout.write("PASS: school and council onboarding, school setup, learner registration, assessment configuration/opening, invitation acceptance, candidate selection, manual and teacher workbook marks entry, school submission, council verification/acceptance, closure, consolidation, narrative revision, independent approval, publication, and PDF/Excel/Word exports.\\n");

} finally {
  if (browser) await browser.close().catch(() => undefined);
  for (const id of authUserIds.reverse()) {
    const removed = await supabaseAdmin.auth.admin.deleteUser(id);
    assert.ifError(removed.error);
  }
  await database.end().catch(() => undefined);
}
