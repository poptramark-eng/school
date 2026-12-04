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
const councilAdminEmail = `council-admin-${suffix}@example.test`;
const councilAdminPassword = `E2e-${randomUUID()}-Dd6!`;
const councilAdminName = "Disposable Council Administrator";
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
  const councilAdminAuthId = await createIdentity(councilAdminEmail, councilAdminPassword, councilAdminName);  const teacherAuthId = await createIdentity(teacherEmail, teacherPassword, teacherName);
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

  const councilResult = await database.query("SELECT id FROM public.council WHERE name = $1", [councilName]);
  assert.equal(councilResult.rowCount, 1);
  const councilId = councilResult.rows[0].id;
  await platformPage.locator("#authUserId").fill(councilAdminAuthId);
  await platformPage.locator("#displayName").fill(councilAdminName);
  await platformPage.locator("#email").fill(councilAdminEmail);
  await platformPage.locator("#councilId").selectOption(councilId);
  await platformPage.locator("#reason").fill("Disposable browser E2E council administrator appointment.");
  await platformPage.getByRole("button", { name: "Provision council administrator" }).click();
  await platformPage.waitForURL("**/workspace/platform?provisioned=1");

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

  await platformPage.locator("#affiliationCouncilId").selectOption(councilId);
  await platformPage.locator("#affiliationSchoolId").selectOption(schoolId);
  await platformPage.getByRole("button", { name: "Link school to council" }).click();
  await platformPage.waitForURL("**/workspace/platform?affiliationCreated=1");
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


  // Complete a representative assessment journey through the actual school and council pages.
  const learnerIdentifier = `LEARNER-${suffix.slice(0, 10)}`.toUpperCase();
  const learnerName = "Disposable Assessment Candidate";
  await schoolPage.getByRole("link", { name: "Manage learner register" }).click();
  await schoolPage.getByRole("heading", { name: "Add learner" }).waitFor();
  await schoolPage.locator("#learnerIdentifier").fill(learnerIdentifier);
  await schoolPage.locator("#displayName").fill(learnerName);
  await schoolPage.getByRole("button", { name: "Add to school register" }).click();
  await schoolPage.getByText(learnerIdentifier, { exact: true }).waitFor();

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
  await councilPage.locator("#assessmentTitle").fill(assessmentTitle);
  await councilPage.locator("#assessmentPeriod").fill("2026 Term 4");
  await councilPage.locator('input[name="gradeCodes"][value="GRADE_7"]').check();
  await councilPage.getByRole("button", { name: "Create draft assessment" }).click();
  await councilPage.getByText(assessmentTitle, { exact: true }).waitFor();
  const assessmentResult = await database.query("SELECT id FROM public.assessment WHERE council_id = $1 AND title = $2", [councilId, assessmentTitle]);
  assert.equal(assessmentResult.rowCount, 1);
  const assessmentId = assessmentResult.rows[0].id;
  const gradeResult = await database.query("SELECT id FROM public.assessment_grade WHERE assessment_id = $1 AND grade_code = 'GRADE_7'", [assessmentId]);
  assert.equal(gradeResult.rowCount, 1);
  const gradeId = gradeResult.rows[0].id;
  await councilPage.getByRole("link", { name: assessmentTitle }).click();
  await councilPage.locator(`#area-${gradeId}`).fill("Mathematics");
  await councilPage.locator(`#area-${gradeId}`).locator("xpath=following-sibling::button").click();
  await councilPage.getByText("Mathematics", { exact: true }).waitFor();

  const opensAt = new Date(Date.now() - 120_000);
  const closesAt = new Date(Date.now() + 240_000);
  closesAt.setSeconds(0, 0);
  const localDateTime = (date) => {
    const parts = Object.fromEntries(new Intl.DateTimeFormat("en-CA", {
      timeZone: "Africa/Nairobi", year: "numeric", month: "2-digit", day: "2-digit",
      hour: "2-digit", minute: "2-digit", hourCycle: "h23"
    }).formatToParts(date).map((part) => [part.type, part.value]));
    return `${parts.year}-${parts.month}-${parts.day}T${parts.hour}:${parts.minute}`;
  };
  await councilPage.locator("#startsAt").fill(localDateTime(opensAt));
  await councilPage.locator("#closesAt").fill(localDateTime(closesAt));
  await councilPage.getByRole("button", { name: "Save assessment window" }).click();
  await councilPage.locator("#startsAt").waitFor();

  await councilPage.locator(`input[name="schoolGradePairs"][value="${councilSchoolId}:${gradeId}"]`).check();
  await councilPage.getByRole("button", { name: "Save school-grade selections" }).click();
  await councilPage.waitForURL("**?saved=schools");
  const participationSection = councilPage.getByRole("heading", { name: "Participating schools and grade eligibility" }).locator("xpath=ancestor::section");
  await participationSection.getByRole("rowheader", { name: schoolName }).waitFor();
  await councilPage.getByRole("button", { name: "Validate and mark as configured" }).click();
  await councilPage.getByRole("button", { name: "Open assessment" }).waitFor();

  // Required schools must explicitly accept the invitation before the council can open intake.
  await schoolPage.goto(`${baseUrl}/workspace/schools/${schoolId}`);
  const invitationRow = schoolPage.getByRole("row").filter({ hasText: assessmentTitle });
  await invitationRow.getByRole("button", { name: "Accept" }).click();
  await schoolPage.getByText("The school accepted the assessment invitation.", { exact: false }).waitFor();

  await councilPage.getByRole("button", { name: "Open assessment" }).click();
  await councilPage.getByText("open", { exact: true }).waitFor();

  await schoolPage.goto(`${baseUrl}/workspace/schools/${schoolId}`);
  await schoolPage.getByRole("link", { name: "Manage learners and results" }).click();
  await schoolPage.getByRole("heading", { name: assessmentTitle }).waitFor();
  const candidateRow = schoolPage.getByRole("row").filter({ hasText: learnerName });
  await candidateRow.locator('select[name="assessmentGradeId"]').selectOption(gradeId);
  await candidateRow.getByRole("button", { name: "Select learner" }).click();
  await schoolPage.getByText("Learner selected for this assessment.", { exact: false }).waitFor();
  await schoolPage.getByLabel("Mark state for Mathematics").selectOption("RECORDED");
  await schoolPage.getByLabel("Numeric mark for Mathematics").fill("87");
  await schoolPage.getByRole("button", { name: "Save draft" }).click();
  await schoolPage.waitForURL((url) => url.searchParams.has("result") || url.searchParams.has("error"));
  const resultSaveUrl = new URL(schoolPage.url());
  assert.equal(
    resultSaveUrl.searchParams.get("result"),
    "success",
    `school result save outcome: ${resultSaveUrl.searchParams.get("error") ?? resultSaveUrl.searchParams.get("result")}`
  );
  await schoolPage.getByText("Draft result saved and audited.", { exact: false }).waitFor();
  await schoolPage.getByRole("button", { name: "Submit completed results to council" }).click();
  await schoolPage.getByText("School results submitted.", { exact: false }).waitFor();

  await councilPage.goto(`${baseUrl}/workspace/councils/${councilId}/assessments/${assessmentId}`);
  const submissionRow = councilPage.getByRole("row").filter({ hasText: schoolName });
  await submissionRow.getByRole("button", { name: "Verify" }).click();
  await councilPage.getByRole("button", { name: "Accept submission" }).waitFor();
  await councilPage.getByRole("button", { name: "Accept submission" }).click();
  await councilPage.getByText("accepted", { exact: true }).waitFor();

  // Closing is time-gated. Wait for the configured local closing instant before consolidation.
  await councilPage.waitForTimeout(Math.max(0, closesAt.getTime() - Date.now() + 1500));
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

  process.stdout.write("PASS: school and council onboarding, school setup, learner registration, assessment configuration/opening, invitation acceptance, candidate selection, marks entry, submission, council verification/acceptance, closure, and consolidation preview.\n");
} finally {
  if (browser) await browser.close().catch(() => undefined);
  for (const id of authUserIds.reverse()) {
    const removed = await supabaseAdmin.auth.admin.deleteUser(id);
    assert.ifError(removed.error);
  }
  await database.end().catch(() => undefined);
}
