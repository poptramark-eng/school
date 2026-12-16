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
const schoolInviteeEmail = `school-invited-${suffix}@example.test`;
const registrationAdminEmail = `registration-admin-${suffix}@example.test`;
const registrationSchoolName = `Disposable Pending School ${suffix.slice(0, 8)}`;
const workflowCouncilName = `Disposable Workflow Council ${suffix.slice(0, 8)}`;
const schoolInviteePassword = `E2e-${randomUUID()}-Ff8!`;
const schoolInviteeName = "Disposable Invited School Administrator";
const teacherEmail = `teacher-${suffix}@example.test`;
const teacherName = "Disposable Invited Teacher";
const teacherPassword = `E2e-${randomUUID()}-Gg8!`;
const actorPassword = `E2e-${randomUUID()}-Aa9!`;
const targetPassword = `E2e-${randomUUID()}-Bb8!`;
const outsiderPassword = `E2e-${randomUUID()}-Cc7!`;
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

  async function waitForInvitationLink(email, previousLink = null) {
    for (let attempt = 0; attempt < 30; attempt += 1) {
      const listing = await fetch("http://127.0.0.1:54324/api/v1/messages");
      if (listing.ok) {
        const payload = await listing.json();
        const message = (payload.messages ?? [])
          .filter((item) => (item.To ?? []).some((recipient) => recipient.Address?.toLowerCase() === email.toLowerCase()))
          .sort((a, b) => new Date(b.Created ?? 0).getTime() - new Date(a.Created ?? 0).getTime())[0];
        if (message?.ID) {
          const detailResponse = await fetch("http://127.0.0.1:54324/api/v1/message/" + encodeURIComponent(message.ID));
          if (detailResponse.ok) {
            const detail = await detailResponse.json();
            const body = [detail.Text, detail.HTML].filter(Boolean).join("\\n").replace(/&amp;/g, "&");
            const links = body.match(/https?:\/\/[^\s"'<>]+/g) ?? [];
            const link = links.find((value) => value.includes("/auth/accept-invite?token_hash=") && value !== previousLink);
            if (link) return link;
          }
        }
      }
      await new Promise((resolve) => setTimeout(resolve, 1_000));
    }
    throw new Error("The authentication email did not arrive in the disposable Mailpit inbox.");
  }

  const actorId = await createIdentity(actorEmail, actorPassword, actorName);
  const targetId = await createIdentity(targetEmail, targetPassword, targetName);
  const outsiderId = await createIdentity(outsiderEmail, outsiderPassword, "Disposable Unauthorised User");
  const registrationAdminId = await createIdentity(registrationAdminEmail, `E2e-${randomUUID()}-Dd7!`, "Disposable Registration Administrator");

  const council = await database.query(
    `INSERT INTO public.council (name, slug, timezone, status)
     VALUES ($1, $2, 'Africa/Nairobi', 'ACTIVE')
     RETURNING id`,
    [councilName, councilSlug]
  );
  const councilId = council.rows[0].id;

  const school = await database.query(
    `INSERT INTO public.school (name, school_type, status)
     VALUES ($1, 'PUBLIC', 'ACTIVE')
     RETURNING id`,
    ["Disposable Invitation School " + suffix.slice(0, 8)]
  );
  const schoolId = school.rows[0].id;

  const pendingSchool = await database.query(
    `INSERT INTO public.school (name, school_type, status)
     VALUES ($1, 'PUBLIC', 'PENDING')
     RETURNING id`,
    [registrationSchoolName]
  );
  const pendingSchoolId = pendingSchool.rows[0].id;
  const schoolAdminProfile = await database.query(
    `INSERT INTO public.app_user (auth_user_id, display_name, email_snapshot, status, updated_at)
     VALUES ($1, 'Disposable Registration Administrator', $2, 'ACTIVE', now())
     RETURNING id`,
    [registrationAdminId, registrationAdminEmail]
  );
  const schoolAdminRole = await database.query("SELECT id FROM public.role WHERE code = 'SCHOOL_ADMIN'");
  assert.equal(schoolAdminRole.rowCount, 1);
  const initialSchoolAdminMembership = await database.query(
    `INSERT INTO public.membership (app_user_id, scope, school_id, status)
     VALUES ($1, 'SCHOOL', $2, 'INVITED')
     RETURNING id`,
    [schoolAdminProfile.rows[0].id, pendingSchoolId]
  );
  await database.query(
    `INSERT INTO public.membership_role (membership_id, role_id) VALUES ($1, $2)`,
    [initialSchoolAdminMembership.rows[0].id, schoolAdminRole.rows[0].id]
  );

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
  await database.query(
    `INSERT INTO public.app_user (auth_user_id, display_name, email_snapshot, status, updated_at)
     VALUES ($1, $2, $3, 'ACTIVE', now())`,
    [targetId, targetName, targetEmail]
  );


  browser = await chromium.launch({ headless: true });
  const recoveryPage = await browser.newPage();
  let recoveryActionResponse;
  recoveryPage.on("response", (response) => {
    if (
      response.request().method() === "POST" &&
      new URL(response.url()).origin === new URL(baseUrl).origin
    ) {
      recoveryActionResponse = response;
    }
  });
  await recoveryPage.goto(`${baseUrl}/forgot-password`);
  await recoveryPage.waitForLoadState("networkidle");
  await recoveryPage.locator("#email").fill("not-an-email");
  await recoveryPage.locator("form").evaluate((form) => {
    // Dispatch directly to bypass native email validation and exercise the
    // hydrated React handler. The server rejects this value before Supabase.
    form.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
  });
  await recoveryPage.getByRole("alert").filter({ hasText: /could not submit your recovery request/i }).waitFor();
  assert.ok(recoveryActionResponse, "forgot-password submits to its Server Action");
  assert.equal(recoveryActionResponse.status(), 200, "the Server Action handles invalid input without contacting Supabase");
  await recoveryPage.close();

  const anonymous = await browser.newPage();
  const anonymousWorkspaceResponse = await anonymous.goto(`${baseUrl}/workspace`);
  assert.ok(anonymousWorkspaceResponse);
  assert.ok([301, 302, 303, 307, 308].includes(anonymousWorkspaceResponse.status()) || anonymous.url().includes("/login"),
    `unauthenticated workspace request redirects to sign-in (status=${anonymousWorkspaceResponse.status()}, url=${anonymous.url()})`);
  assert.ok(anonymous.url().includes("/login"), "unauthenticated user is redirected from workspace to login");

  const anonymousResponse = await anonymous.goto(`${baseUrl}/workspace/platform`);
  assert.ok(anonymousResponse);
  assert.ok([301, 302, 303, 307, 308].includes(anonymousResponse.status()) || anonymous.url().includes("/login"),
    `unauthenticated platform workspace request redirects to sign-in (status=${anonymousResponse.status()}, url=${anonymous.url()})`);
  assert.ok(anonymous.url().includes("/login"), "unauthenticated user is redirected to login");

  // A custom Send Email Hook link must not consume its token merely because
  // an email security scanner opened the URL. Verification happens only
  // after the recipient explicitly presses the accept button.
  await anonymous.goto(`${baseUrl}/auth/accept-invite?token_hash=invalid-token-value-1234567890&type=invite&next=/reset-password`);
  await anonymous.getByRole("heading", { name: "Accept your invitation" }).waitFor();
  assert.ok(anonymous.url().includes("/auth/accept-invite"), "the token-hash link remains on the confirmation page before user action");
  await anonymous.getByRole("button", { name: "Accept invitation" }).click();
  await anonymous.getByRole("alert").filter({ hasText: /invalid, expired or has already been used/i }).waitFor();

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

  await actorPage.locator("#newCouncilName").fill(workflowCouncilName);
  await actorPage.getByRole("button", { name: "Create council" }).click();
  await actorPage.getByRole("status").filter({ hasText: "Council created. You can now link schools and appoint its administrator." }).waitFor();
  const workflowCouncil = await database.query(
    "SELECT id FROM public.council WHERE name = $1",
    [workflowCouncilName]
  );
  assert.equal(workflowCouncil.rowCount, 1, "platform action creates the council");
  const workflowCouncilId = workflowCouncil.rows[0].id;
  const councilCreatedAudit = await database.query(
    "SELECT count(*)::int AS count FROM public.audit_event WHERE resource_id = $1 AND action = 'COUNCIL_CREATED'",
    [workflowCouncilId]
  );
  assert.equal(councilCreatedAudit.rows[0].count, 1, "council creation is audited atomically");

  await actorPage.locator("#affiliationCouncilId").selectOption(workflowCouncilId);
  await actorPage.locator("#affiliationSchoolId").selectOption(schoolId);
  await actorPage.getByRole("button", { name: "Link school to council" }).click();
  await actorPage.getByRole("status").filter({ hasText: "School linked to the council." }).waitFor();
  const workflowAffiliation = await database.query(
    "SELECT id FROM public.council_school WHERE council_id = $1 AND school_id = $2 AND status = 'ACTIVE'",
    [workflowCouncilId, schoolId]
  );
  assert.equal(workflowAffiliation.rowCount, 1, "platform action creates the council-school affiliation");
  const affiliationAudit = await database.query(
    "SELECT count(*)::int AS count FROM public.audit_event WHERE resource_id = $1 AND action = 'SCHOOL_AFFILIATED_TO_COUNCIL'",
    [workflowAffiliation.rows[0].id]
  );
  assert.equal(affiliationAudit.rows[0].count, 1, "council-school affiliation is audited atomically");

  const pendingSearch = actorPage.locator("#pendingSchoolSearch");
  await pendingSearch.fill(registrationSchoolName);
  await actorPage.getByRole("button", { name: "Search", exact: true }).first().click();
  const pendingSchoolRow = actorPage.getByRole("row").filter({ hasText: registrationSchoolName });
  await pendingSchoolRow.getByRole("button", { name: "Approve school" }).click();
  await actorPage.waitForURL(/schoolApproved=1/);
  const approvedSchoolState = await database.query(
    `SELECT s.status AS school_status, m.status AS membership_status
     FROM public.school s JOIN public.membership m ON m.school_id = s.id
     WHERE s.id = $1 AND m.id = $2`,
    [pendingSchoolId, initialSchoolAdminMembership.rows[0].id]
  );
  assert.equal(approvedSchoolState.rowCount, 1);
  assert.equal(approvedSchoolState.rows[0].school_status, "ACTIVE", "school approval activates the school");
  assert.equal(approvedSchoolState.rows[0].membership_status, "ACTIVE", "school approval activates the initial administrator membership");
  const schoolApprovalAudit = await database.query(
    "SELECT count(*)::int AS count FROM public.audit_event WHERE resource_id = $1 AND action = 'SCHOOL_REGISTRATION_APPROVED'",
    [pendingSchoolId]
  );
  assert.equal(schoolApprovalAudit.rows[0].count, 1, "school approval is audited atomically");

  // The searchable geography combobox must show the chosen value in its input
  // and enable each dependent level only after its parent is selected.
  const geographyPage = await actorContext.newPage();
  await geographyPage.goto(`${baseUrl}/workspace/platform/geography`);
  await geographyPage.getByRole("heading", { name: "Administrative geography" }).waitFor();
  const regionInput = geographyPage.locator("#manual-region");
  await regionInput.fill("Nyanza");
  await geographyPage.getByRole("option", { name: "Nyanza" }).click();
  assert.equal(await regionInput.inputValue(), "Nyanza", "selecting a region fills its input");
  const countyInput = geographyPage.locator("#manual-county");
  assert.equal(await countyInput.isEnabled(), true, "county becomes enabled after a region is selected");
  await countyInput.fill("Kisii");
  await geographyPage.getByRole("option", { name: "Kisii (045)" }).click();
  assert.equal(await countyInput.inputValue(), "Kisii (045)", "selecting a county fills its input");
  const subcountyInput = geographyPage.locator("#manual-subcounty");
  assert.equal(await subcountyInput.isEnabled(), true, "subcounty becomes enabled after a county is selected");
  await regionInput.fill("Western");
  await geographyPage.getByRole("option", { name: "Western" }).click();
  assert.equal(await countyInput.inputValue(), "", "changing region clears the previous county selection");
  await countyInput.fill("Kakamega");
  await geographyPage.getByRole("option", { name: "Kakamega (037)" }).click();
  await subcountyInput.fill("Navakholo");
  await geographyPage.getByRole("option", { name: "Navakholo" }).click();
  assert.equal(await subcountyInput.inputValue(), "Navakholo", "selecting a subcounty fills its input");
  await geographyPage.close();
  const councilAdministratorPanel = actorPage.getByRole("heading", { name: "Council administrator" }).locator("xpath=..");
  await actorPage.locator("#councilInviteOrganisationId").selectOption(councilId);
  await actorPage.locator("#councilInviteName").fill(targetName);
  await actorPage.locator("#councilInviteEmail").fill(targetEmail);
  await actorPage.locator("#councilInviteReason").fill("Disposable authenticated application E2E verification");
  await actorPage.getByRole("button", { name: "Assign or invite council administrator" }).click();
  await councilAdministratorPanel.getByRole("status").filter({ hasText: "Existing account assigned. Access is available on the next sign-in." }).waitFor();
  assert.equal(await actorPage.locator("#councilInviteEmail").inputValue(), "", "successful council administrator assignment clears the form");

  await actorPage.locator("#councilInviteOrganisationId").selectOption(councilId);
  await actorPage.locator("#councilInviteName").fill("Disposable Invited User");
  await actorPage.locator("#councilInviteEmail").fill(inviteeEmail);
  await actorPage.locator("#councilInviteReason").fill("Disposable invitation lifecycle E2E verification");
  await actorPage.getByRole("button", { name: "Assign or invite council administrator" }).click();
  await councilAdministratorPanel.getByRole("status").filter({ hasText: "The email service accepted the invitation request. This does not confirm delivery to the recipient's inbox." }).waitFor();

  const inviteRecord = await database.query(
    `SELECT i.id AS invitation_id, i.auth_user_id, i.membership_id, m.status
     FROM public.identity_invitation i
     JOIN public.membership m ON m.id = i.membership_id
     WHERE i.normalized_email = $1 AND i.council_id = $2 AND i.status = 'PENDING'
     ORDER BY i.created_at DESC LIMIT 1`,
    [inviteeEmail.toLowerCase(), councilId]
  );
  assert.equal(inviteRecord.rowCount, 1, "the invitation action creates one pending invitation and membership");
  assert.equal(inviteRecord.rows[0].status, "INVITED", "an invited membership is not active before password setup");
  const invitationSentAudit = await database.query(
    "SELECT count(*)::int AS count FROM public.audit_event WHERE resource_id = $1 AND action = 'IDENTITY_INVITATION_SENT'",
    [inviteRecord.rows[0].invitation_id]
  );
  assert.equal(invitationSentAudit.rows[0].count, 1, "sending the invitation is audited");
  const inviteeId = inviteRecord.rows[0].auth_user_id;
  const inviteeMembershipId = inviteRecord.rows[0].membership_id;
  authUserIds.push(inviteeId);
  const firstInviteLink = await waitForInvitationLink(inviteeEmail);
  await actorPage.locator("#councilInviteOrganisationId").selectOption(councilId);
  await actorPage.locator("#councilInviteName").fill("Disposable Invited User");
  await actorPage.locator("#councilInviteEmail").fill(inviteeEmail);
  await actorPage.locator("#councilInviteReason").fill("Resend the pending council administrator setup link.");
  await actorPage.getByRole("button", { name: "Assign or invite council administrator" }).click();
  await councilAdministratorPanel.getByRole("status").filter({ hasText: "A fresh setup link has been requested for the existing invitation." }).waitFor();
  const councilInvitationCount = await database.query(
    "SELECT count(*)::int AS count FROM public.identity_invitation WHERE normalized_email = $1 AND council_id = $2 AND scope = 'COUNCIL'",
    [inviteeEmail.toLowerCase(), councilId]
  );
  assert.equal(councilInvitationCount.rows[0].count, 1, "resending does not create another council invitation or membership");
  const councilReissueAudit = await database.query(
    "SELECT count(*)::int AS count FROM public.audit_event WHERE resource_id = $1 AND action = 'COUNCIL_ADMIN_INVITATION_REISSUED'",
    [inviteRecord.rows[0].membership_id]
  );
  assert.equal(councilReissueAudit.rows[0].count, 1, "council invitation resend is audited");
  const inviteLink = await waitForInvitationLink(inviteeEmail, firstInviteLink);
  assert.notEqual(inviteLink, firstInviteLink, "resending generates a fresh council invitation token");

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
       AND action = 'ORGANISATION_ADMINISTRATOR_ASSIGNED'`,
    [provisioned.rows[0].membership_id, councilId]
  );
  assert.equal(audit.rows[0].count, 1, "Server Action writes the council-scoped audit event");

  // The last active administrator for an organisation cannot be suspended.
  await actorPage.goto(`${baseUrl}/workspace/platform?userSearch=${encodeURIComponent(targetEmail)}`);
  const soleCouncilAdminRow = actorPage.getByRole("row").filter({ hasText: targetEmail });
  await soleCouncilAdminRow.getByLabel("Access action").selectOption("SUSPEND");
  await soleCouncilAdminRow.locator('input[name="reason"]').last().fill(
    "Attempt to suspend the only council administrator must be blocked."
  );
  await soleCouncilAdminRow.getByRole("button", { name: "Apply access change" }).click();
  await soleCouncilAdminRow.getByRole("alert").filter({ hasText: "last active administrator for the organisation" }).waitFor();
  const protectedAdminMembership = await database.query(
    "SELECT status FROM public.membership WHERE id = $1",
    [provisioned.rows[0].membership_id]
  );
  assert.deepEqual(protectedAdminMembership.rows, [{ status: "ACTIVE" }], "last active organisation administrator retains access");
  // Account-level suspension must preserve the last effective organisation admin too.
  const soleCouncilAccountControl = soleCouncilAdminRow.locator("td").nth(0);
  await soleCouncilAccountControl.getByLabel("Account action").selectOption("SUSPEND");
  await soleCouncilAccountControl.locator('input[name="reason"]').fill(
    "Attempt to suspend the only council administrator account must be blocked."
  );
  await soleCouncilAccountControl.getByRole("button", { name: "Apply account change" }).click();
  await soleCouncilAccountControl.getByRole("alert")
    .filter({ hasText: "last active administrator for the organisation" }).waitFor();
  const protectedAdminAccount = await database.query(
    `SELECT u.status AS account_status, m.status AS membership_status
     FROM public.app_user u JOIN public.membership m ON m.app_user_id = u.id
     WHERE u.id = $1 AND m.id = $2`,
    [provisioned.rows[0].app_user_id, provisioned.rows[0].membership_id]
  );
  assert.deepEqual(protectedAdminAccount.rows, [
    { account_status: "ACTIVE", membership_status: "ACTIVE" }
  ], "account suspension cannot strand an organisation without an effective administrator");

  const soleCouncilAdminAccount = soleCouncilAdminRow.locator("td").nth(0);
  await soleCouncilAdminAccount.getByLabel("Account action").selectOption("OFFBOARD");
  await soleCouncilAdminAccount.locator('input[name="reason"]').fill(
    "Permanent offboarding must be blocked while this person is the only council administrator."
  );
  await soleCouncilAdminAccount.locator('input[name="confirmation"]').fill("OFFBOARD");
  actorPage.once("dialog", (dialog) => dialog.accept());
  await soleCouncilAdminAccount.getByRole("button", { name: "Apply account change" }).click();
  await soleCouncilAdminAccount.getByRole("alert").filter({ hasText: "last active administrator for the organisation" }).waitFor();
  const protectedAdminOffboardingAccount = await database.query(
    "SELECT status FROM public.app_user WHERE auth_user_id = $1",
    [targetAuthUserId]
  );
  assert.deepEqual(protectedAdminOffboardingAccount.rows, [{ status: "ACTIVE" }], "last active administrator account cannot be offboarded");

  const targetContext = await browser.newContext();
  const targetPage = await targetContext.newPage();
  await targetPage.goto(`${baseUrl}/login`);
  await targetPage.locator("#email").fill(targetEmail);
  await targetPage.locator("#password").fill(targetPassword);
  await targetPage.getByRole("button", { name: "Sign in" }).click();
  await targetPage.waitForURL("**/workspace");
  await targetPage.getByText(councilName, { exact: true }).waitFor();
  await targetPage.getByRole("link", { name: "Open council workspace" }).waitFor();

  // Email security scanners may open the invitation URL. A page GET must not
  // consume the one-time token; only the recipient's explicit form submission may do so.
  const scannerContext = await browser.newContext({ javaScriptEnabled: false });
  const scannerPage = await scannerContext.newPage();
  await scannerPage.goto(inviteLink);
  await scannerPage.getByRole("button", { name: "Accept invitation" }).waitFor();
  await scannerContext.close();

  const inviteeContext = await browser.newContext();
  const inviteePage = await inviteeContext.newPage();
  await inviteePage.goto(inviteLink);
  await inviteePage.getByRole("heading", { name: "Accept your invitation" }).waitFor();
  await inviteePage.getByRole("button", { name: "Accept invitation" }).click();
  await inviteePage.waitForURL("**/reset-password**");
  await inviteePage.getByLabel("New password", { exact: true }).waitFor();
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
    [inviteeMembershipId]
  );
  assert.equal(accepted.rowCount, 1);
  assert.equal(accepted.rows[0].membership_status, "ACTIVE", "membership activates after the invitee sets a password");
  assert.equal(accepted.rows[0].invitation_status, "ACCEPTED", "invitation is marked accepted after password setup");
  assert.ok(accepted.rows[0].accepted_at, "acceptance timestamp is recorded");
  const invitationAudit = await database.query(
    "SELECT count(*)::int AS count FROM public.audit_event WHERE resource_id = $1 AND action = 'IDENTITY_INVITATION_ACCEPTED'",
    [inviteeMembershipId]
  );
  assert.equal(invitationAudit.rows[0].count, 1, "invitation acceptance is audited");
  await inviteeContext.close();

  await actorPage.locator("#schoolInviteOrganisationId").selectOption(schoolId);
  await actorPage.locator("#schoolInviteName").fill(schoolInviteeName);
  await actorPage.locator("#schoolInviteEmail").fill(schoolInviteeEmail);
  await actorPage.locator("#schoolInviteReason").fill("Disposable school administrator invitation lifecycle E2E.");
  const schoolAdministratorPanel = actorPage.getByRole("heading", { name: "School administrator" }).locator("xpath=..");
  await actorPage.getByRole("button", { name: "Assign or invite school administrator" }).click();
  await schoolAdministratorPanel.getByRole("status").filter({ hasText: "The email service accepted the invitation request. This does not confirm delivery to the recipient's inbox." }).waitFor();

  const schoolInviteDiagnostics = await database.query(
    `SELECT i.id AS invitation_id, i.auth_user_id, i.scope, i.school_id, i.council_id, i.status AS invitation_status,
            i.membership_id, m.status AS membership_status
     FROM public.identity_invitation i
     LEFT JOIN public.membership m ON m.id = i.membership_id
     WHERE i.normalized_email = $1
     ORDER BY i.created_at DESC`,
    [schoolInviteeEmail.toLowerCase()]
  );
  const schoolInviteRecord = {
    rowCount: schoolInviteDiagnostics.rows.filter((row) =>
      row.scope === "SCHOOL" && row.school_id === schoolId && row.invitation_status === "PENDING" && row.membership_id
    ).length,
    rows: schoolInviteDiagnostics.rows.filter((row) =>
      row.scope === "SCHOOL" && row.school_id === schoolId && row.invitation_status === "PENDING" && row.membership_id
    )
  };
  assert.equal(
    schoolInviteRecord.rowCount,
    1,
    "the school invitation action creates one pending invitation and membership; observed records: " + JSON.stringify(schoolInviteDiagnostics.rows)
  );
  assert.equal(schoolInviteRecord.rows[0].membership_status, "INVITED");
  const schoolInvitationSentAudit = await database.query(
    "SELECT count(*)::int AS count FROM public.audit_event WHERE resource_id = $1 AND action = 'IDENTITY_INVITATION_SENT'",
    [schoolInviteRecord.rows[0].invitation_id]
  );
  assert.equal(schoolInvitationSentAudit.rows[0].count, 1, "school invitation sending is audited");
  const schoolInviteeId = schoolInviteRecord.rows[0].auth_user_id;
  const schoolInviteeMembershipId = schoolInviteRecord.rows[0].membership_id;
  authUserIds.push(schoolInviteeId);
  const firstSchoolInviteLink = await waitForInvitationLink(schoolInviteeEmail);
  // Simulate a recipient who verified the original invitation but lost the
  // browser session before completing password setup.
  const preacceptContext = await browser.newContext({ javaScriptEnabled: false });
  const preacceptPage = await preacceptContext.newPage();
  await preacceptPage.goto(firstSchoolInviteLink);
  await preacceptPage.getByRole("button", { name: "Accept invitation" }).click();
  await preacceptPage.waitForURL("**/reset-password");
  await preacceptContext.close();

  await actorPage.locator("#schoolInviteOrganisationId").selectOption(schoolId);
  await actorPage.locator("#schoolInviteName").fill(schoolInviteeName);
  await actorPage.locator("#schoolInviteEmail").fill(schoolInviteeEmail);
  await actorPage.locator("#schoolInviteReason").fill("Resend the pending school administrator setup link.");
  await actorPage.getByRole("button", { name: "Assign or invite school administrator" }).click();
  await schoolAdministratorPanel.getByRole("status").filter({ hasText: "A fresh setup link has been requested for the existing invitation." }).waitFor();
  const schoolInvitationCount = await database.query(
    "SELECT count(*)::int AS count FROM public.identity_invitation WHERE normalized_email = $1 AND school_id = $2 AND scope = 'SCHOOL'",
    [schoolInviteeEmail.toLowerCase(), schoolId]
  );
  assert.equal(schoolInvitationCount.rows[0].count, 1, "resending does not create another school invitation or membership");
  const schoolReissueAudit = await database.query(
    "SELECT count(*)::int AS count FROM public.audit_event WHERE resource_id = $1 AND action = 'SCHOOL_ADMIN_INVITATION_REISSUED'",
    [schoolInviteRecord.rows[0].membership_id]
  );
  assert.equal(schoolReissueAudit.rows[0].count, 1, "school invitation resend is audited");
  const schoolInviteLink = await waitForInvitationLink(schoolInviteeEmail, firstSchoolInviteLink);
  assert.notEqual(schoolInviteLink, firstSchoolInviteLink, "resending generates a fresh school account setup token");
  assert.ok(schoolInviteLink.includes("type=recovery"), "a previously verified pending account receives a password setup link");

  const schoolInviteeContext = await browser.newContext();
  const schoolInviteePage = await schoolInviteeContext.newPage();
  await schoolInviteePage.goto(schoolInviteLink);
  await schoolInviteePage.getByRole("heading", { name: "Continue password setup" }).waitFor();
  await schoolInviteePage.getByRole("button", { name: "Continue to password setup" }).click();
  await schoolInviteePage.waitForURL("**/reset-password**");
  await schoolInviteePage.getByLabel("New password", { exact: true }).waitFor();
  await schoolInviteePage.getByLabel("New password", { exact: true }).fill(schoolInviteePassword);
  await schoolInviteePage.getByLabel("Confirm new password", { exact: true }).fill(schoolInviteePassword);
  await schoolInviteePage.getByRole("button", { name: "Save password" }).click();
  await schoolInviteePage.waitForURL("**/workspace");
  await schoolInviteePage.getByRole("link", { name: "Open school workspace" }).waitFor();

  const acceptedSchoolInvitation = await database.query(
    `SELECT m.status AS membership_status, i.status AS invitation_status, i.accepted_at,
            r.code AS role_code, m.scope, m.school_id
     FROM public.membership m
     JOIN public.identity_invitation i ON i.membership_id = m.id
     JOIN public.membership_role mr ON mr.membership_id = m.id
     JOIN public.role r ON r.id = mr.role_id
     WHERE m.id = $1`,
    [schoolInviteeMembershipId]
  );
  assert.equal(acceptedSchoolInvitation.rowCount, 1);
  assert.equal(acceptedSchoolInvitation.rows[0].membership_status, "ACTIVE");
  assert.equal(acceptedSchoolInvitation.rows[0].invitation_status, "ACCEPTED");
  assert.equal(acceptedSchoolInvitation.rows[0].role_code, "SCHOOL_ADMIN");
  assert.equal(acceptedSchoolInvitation.rows[0].scope, "SCHOOL");
  assert.equal(acceptedSchoolInvitation.rows[0].school_id, schoolId);
  assert.ok(acceptedSchoolInvitation.rows[0].accepted_at);
  const schoolInvitationAcceptedAudit = await database.query(
    "SELECT count(*)::int AS count FROM public.audit_event WHERE resource_id = $1 AND action = 'IDENTITY_INVITATION_ACCEPTED'",
    [schoolInviteeMembershipId]
  );
  assert.equal(schoolInvitationAcceptedAudit.rows[0].count, 1, "school invitation acceptance is audited");
  // Exercise the actual school-admin-to-teacher invitation journey. Teacher
  // invitations must use the same token-aware acceptance page as admin invites.
  await schoolInviteePage.goto(`${baseUrl}/workspace/schools/${schoolId}/staff`);
  await schoolInviteePage.getByRole("heading", { name: "Staff and teachers" }).waitFor();
  await schoolInviteePage.locator("#teacherName").fill(teacherName);
  await schoolInviteePage.locator("#teacherEmail").fill(teacherEmail);
  await schoolInviteePage.getByRole("button", { name: "Add teacher" }).click();
  await schoolInviteePage.waitForURL(`**/workspace/schools/${schoolId}/staff?result=invited`);
  await schoolInviteePage.getByRole("status").filter({ hasText: /teacher invitation request submitted/i }).waitFor();

  const teacherRecord = await database.query(
    `SELECT i.auth_user_id, i.membership_id, m.status
     FROM public.identity_invitation i
     JOIN public.membership m ON m.id = i.membership_id
     WHERE i.normalized_email = $1 AND i.school_id = $2 AND i.status = 'PENDING'
     ORDER BY i.created_at DESC LIMIT 1`,
    [teacherEmail.toLowerCase(), schoolId]
  );
  assert.equal(teacherRecord.rowCount, 1, "teacher invitation creates a pending school membership");
  assert.equal(teacherRecord.rows[0].status, "INVITED");
  const teacherAuthUserId = teacherRecord.rows[0].auth_user_id;
  const teacherMembershipId = teacherRecord.rows[0].membership_id;
  authUserIds.push(teacherAuthUserId);

  await schoolInviteePage.getByRole("heading", { name: "Teacher invitations" }).waitFor();
  await schoolInviteePage.getByRole("row").filter({ hasText: teacherEmail }).waitFor();
  await schoolInviteePage.getByRole("button", { name: "Send a new invitation" }).waitFor();
  const firstTeacherInviteLink = await waitForInvitationLink(teacherEmail);
  const teacherPreacceptContext = await browser.newContext({ javaScriptEnabled: false });
  const teacherPreacceptPage = await teacherPreacceptContext.newPage();
  await teacherPreacceptPage.goto(firstTeacherInviteLink);
  await teacherPreacceptPage.getByRole("button", { name: "Accept invitation" }).click();
  await teacherPreacceptPage.waitForURL("**/reset-password");
  await teacherPreacceptContext.close();

  await schoolInviteePage.getByRole("button", { name: "Send a new invitation" }).click();
  await schoolInviteePage.waitForURL(`**/workspace/schools/${schoolId}/staff?result=reissued`);
  await schoolInviteePage.getByRole("status").filter({ hasText: /fresh teacher invitation link sent/i }).waitFor();
  const teacherInvitationCount = await database.query(
    "SELECT count(*)::int AS count FROM public.identity_invitation WHERE normalized_email = $1 AND school_id = $2 AND scope = 'SCHOOL'",
    [teacherEmail.toLowerCase(), schoolId]
  );
  assert.equal(teacherInvitationCount.rows[0].count, 1, "resending does not create another teacher invitation or membership");
  const teacherReissueAudit = await database.query(
    "SELECT count(*)::int AS count FROM public.audit_event WHERE resource_id = $1 AND action = 'SCHOOL_TEACHER_INVITATION_REISSUED'",
    [teacherMembershipId]
  );
  assert.equal(teacherReissueAudit.rows[0].count, 1, "teacher invitation resend is audited");
  const teacherInviteLink = await waitForInvitationLink(teacherEmail, firstTeacherInviteLink);
  assert.notEqual(teacherInviteLink, firstTeacherInviteLink, "resending generates a fresh teacher account setup token");
  assert.ok(teacherInviteLink.includes("type=recovery"), "a previously verified pending teacher receives a password setup link");
  const teacherContext = await browser.newContext();
  const teacherPage = await teacherContext.newPage();
  await teacherPage.goto(teacherInviteLink);
  await teacherPage.getByRole("heading", { name: "Continue password setup" }).waitFor();
  await teacherPage.getByRole("button", { name: "Continue to password setup" }).click();
  await teacherPage.waitForURL("**/reset-password**");
  await teacherPage.getByLabel("New password", { exact: true }).fill(teacherPassword);
  await teacherPage.getByLabel("Confirm new password", { exact: true }).fill(teacherPassword);
  await teacherPage.getByRole("button", { name: "Save password" }).click();
  await teacherPage.waitForURL("**/workspace");
  await teacherPage.getByRole("link", { name: "Open school workspace" }).waitFor();

  const acceptedTeacher = await database.query(
    `SELECT m.status AS membership_status, i.status AS invitation_status,
            r.code AS role_code, m.school_id
     FROM public.membership m
     JOIN public.identity_invitation i ON i.membership_id = m.id
     JOIN public.membership_role mr ON mr.membership_id = m.id
     JOIN public.role r ON r.id = mr.role_id
     WHERE m.id = $1`,
    [teacherMembershipId]
  );
  assert.equal(acceptedTeacher.rowCount, 1);
  assert.equal(acceptedTeacher.rows[0].membership_status, "ACTIVE");
  assert.equal(acceptedTeacher.rows[0].invitation_status, "ACCEPTED");
  assert.equal(acceptedTeacher.rows[0].role_code, "SCHOOL_TEACHER");
  assert.equal(acceptedTeacher.rows[0].school_id, schoolId);

  // Verify the new teacher can subsequently sign in with the password they set.
  await teacherContext.close();
  const teacherLoginContext = await browser.newContext();
  const teacherLoginPage = await teacherLoginContext.newPage();
  await teacherLoginPage.goto(`${baseUrl}/login`);
  await teacherLoginPage.locator("#email").fill(teacherEmail);
  await teacherLoginPage.locator("#password").fill(teacherPassword);
  await teacherLoginPage.getByRole("button", { name: "Sign in" }).click();
  await teacherLoginPage.waitForURL("**/workspace");
  await teacherLoginPage.getByRole("link", { name: "Open school workspace" }).waitFor();

  const teacherAppUser = await database.query(
    "SELECT id, status FROM public.app_user WHERE auth_user_id = $1",
    [teacherAuthUserId]
  );
  assert.equal(teacherAppUser.rowCount, 1, "the accepted teacher has one application profile");

  // Platform administrators can suspend and restore a scoped membership.
  await actorPage.goto(`${baseUrl}/workspace/platform?userSearch=${encodeURIComponent(teacherEmail)}`);
  const teacherProfileRow = actorPage.getByRole("row").filter({ hasText: teacherEmail });
  await teacherProfileRow.getByLabel("Access action").selectOption("SUSPEND");
  await teacherProfileRow.locator('input[name="reason"]').last().fill(
    "Temporarily suspend this teacher while the school reviews access."
  );
  await teacherProfileRow.getByRole("button", { name: "Apply access change" }).click();
  await teacherProfileRow.getByRole("status").filter({ hasText: "Membership suspended." }).waitFor();
  const suspendedMembership = await database.query(
    "SELECT status FROM public.membership WHERE id = $1",
    [teacherMembershipId]
  );
  assert.deepEqual(suspendedMembership.rows, [{ status: "SUSPENDED" }]);
  const suspensionAudit = await database.query(
    "SELECT action, reason FROM public.audit_event WHERE resource_type = 'MEMBERSHIP' AND resource_id = $1 AND action = 'MEMBERSHIP_SUSPENDED'",
    [teacherMembershipId]
  );
  assert.equal(suspensionAudit.rowCount, 1, "membership suspension is audited with its reason");

  await teacherProfileRow.getByLabel("Access action").selectOption("REACTIVATE");
  await teacherProfileRow.locator('input[name="reason"]').last().fill(
    "The school completed its review and restored this teacher's access."
  );
  await teacherProfileRow.getByRole("button", { name: "Apply access change" }).click();
  await teacherProfileRow.getByRole("status").filter({ hasText: "Membership reactivated." }).waitFor();
  const restoredMembership = await database.query(
    "SELECT status FROM public.membership WHERE id = $1",
    [teacherMembershipId]
  );
  assert.deepEqual(restoredMembership.rows, [{ status: "ACTIVE" }]);
  const restorationAudit = await database.query(
    "SELECT action, reason FROM public.audit_event WHERE resource_type = 'MEMBERSHIP' AND resource_id = $1 AND action = 'MEMBERSHIP_REACTIVATED'",
    [teacherMembershipId]
  );
  assert.equal(restorationAudit.rowCount, 1, "membership restoration is audited with its reason");

  // Account suspension blocks every application scope but preserves membership history.
  const accountControl = teacherProfileRow.locator("td").nth(1);
  await accountControl.getByLabel("Account action").selectOption("SUSPEND");
  await accountControl.locator('input[name="reason"]').fill(
    "Suspend this application account pending a platform security review."
  );
  await accountControl.getByRole("button", { name: "Apply account change" }).click();
  await teacherProfileRow.getByRole("status").filter({ hasText: "Application account suspended." }).waitFor();
  const suspendedAccount = await database.query(
    `SELECT u.status AS account_status, m.status AS membership_status
     FROM public.app_user u JOIN public.membership m ON m.app_user_id = u.id
     WHERE u.id = $1 AND m.id = $2`,
    [teacherAppUser.rows[0].id, teacherMembershipId]
  );
  assert.deepEqual(suspendedAccount.rows, [
    { account_status: "SUSPENDED", membership_status: "ACTIVE" }
  ], "account suspension blocks the whole account without rewriting membership history");
  const accountSuspensionAudit = await database.query(
    "SELECT action, reason FROM public.audit_event WHERE resource_type = 'APP_USER' AND resource_id = $1 AND action = 'APPLICATION_ACCOUNT_SUSPENDED'",
    [teacherAppUser.rows[0].id]
  );
  assert.equal(accountSuspensionAudit.rowCount, 1, "account suspension is audited with its reason");

  await accountControl.getByLabel("Account action").selectOption("REACTIVATE");
  await accountControl.locator('input[name="reason"]').fill(
    "The platform security review is complete; restore the account."
  );
  await accountControl.getByRole("button", { name: "Apply account change" }).click();
  await teacherProfileRow.getByRole("status").filter({ hasText: "Application account reactivated." }).waitFor();
  const restoredAccount = await database.query(
    "SELECT status FROM public.app_user WHERE id = $1",
    [teacherAppUser.rows[0].id]
  );
  assert.deepEqual(restoredAccount.rows, [{ status: "ACTIVE" }]);
  const accountRestorationAudit = await database.query(
    "SELECT action, reason FROM public.audit_event WHERE resource_type = 'APP_USER' AND resource_id = $1 AND action = 'APPLICATION_ACCOUNT_REACTIVATED'",
    [teacherAppUser.rows[0].id]
  );
  assert.equal(accountRestorationAudit.rowCount, 1, "account reactivation is audited with its reason");

  await teacherLoginPage.reload();
  await teacherLoginPage.getByRole("link", { name: "Open school workspace" }).waitFor();

  // Permanent offboarding revokes every live membership and pending invitation,
  // but retains the identity and audit history.
  await accountControl.getByLabel("Account action").selectOption("OFFBOARD");
  await accountControl.locator('input[name="reason"]').fill(
    "The teacher has left the organisation and must be permanently offboarded."
  );
  await accountControl.locator('input[name="confirmation"]').fill("OFFBOARD");
  actorPage.once("dialog", (dialog) => dialog.accept());
  await accountControl.getByRole("button", { name: "Apply account change" }).click();
  await teacherProfileRow.getByRole("status").filter({ hasText: "Application account permanently offboarded." }).waitFor();
  const offboardedAccount = await database.query(
    `SELECT u.status AS account_status, m.status AS membership_status, i.status AS invitation_status
     FROM public.app_user u
     JOIN public.membership m ON m.app_user_id = u.id
     JOIN public.identity_invitation i ON i.membership_id = m.id
     WHERE u.id = $1 AND m.id = $2`,
    [teacherAppUser.rows[0].id, teacherMembershipId]
  );
  assert.deepEqual(offboardedAccount.rows, [
    { account_status: "INACTIVE", membership_status: "REVOKED", invitation_status: "ACCEPTED" }
  ], "offboarding permanently blocks the account and revokes its membership without deleting its accepted invitation history");
  const offboardingAudit = await database.query(
    "SELECT action, reason FROM public.audit_event WHERE resource_type = 'APP_USER' AND resource_id = $1 AND action = 'APPLICATION_ACCOUNT_OFFBOARDED'",
    [teacherAppUser.rows[0].id]
  );
  assert.equal(offboardingAudit.rowCount, 1, "permanent offboarding is audited with its reason");
  const retainedIdentity = await admin.auth.admin.getUserById(teacherAuthUserId);
  assert.ok(retainedIdentity.data.user, "offboarding retains the identity-provider user for audit and recovery records");

  await teacherLoginPage.reload();
  assert.equal(await teacherLoginPage.getByRole("link", { name: "Open school workspace" }).count(), 0,
    "an existing session cannot access the application after permanent offboarding");
  await teacherLoginContext.close();

  await schoolInviteeContext.close();

  const outsiderContext = await browser.newContext();
  const outsiderPage = await outsiderContext.newPage();
  await outsiderPage.goto(`${baseUrl}/login`);
  await outsiderPage.locator("#email").fill(outsiderEmail);
  await outsiderPage.locator("#password").fill(outsiderPassword);
  await outsiderPage.getByRole("button", { name: "Sign in" }).click();
  await outsiderPage.waitForURL("**/workspace");
  const forbiddenResponse = await outsiderPage.goto(`${baseUrl}/workspace/platform`);
  assert.ok(forbiddenResponse, "platform workspace request returns a response");
  // Vinext may stream a not-found boundary with HTTP 200. The security invariant
  // is that the protected workspace is never rendered to an unauthorised user.
  await outsiderPage.getByRole("heading", { name: "This workspace page isn’t available" }).waitFor();
  const forbiddenPageText = await outsiderPage.locator("body").innerText();
  assert.ok(
    !forbiddenPageText.includes("Create a council") &&
    !forbiddenPageText.includes("School registrations awaiting approval") &&
    !forbiddenPageText.includes("Assign or invite administrators"),
    `authenticated user without platform membership sees only the not-found page (status=${forbiddenResponse.status()}, url=${outsiderPage.url()})`
  );

  process.stdout.write("PASS: GoTrue login, SSR sessions, administrator and teacher invitation resends, scanner-safe invitation and recovery acceptance, password setup, scoped membership activation, audit and outsider denial.\n");
} finally {
  if (browser) await browser.close().catch(() => undefined);
  for (const id of authUserIds.reverse()) {
    const removed = await admin.auth.admin.deleteUser(id);
    assert.ifError(removed.error);
  }
  await database.end().catch(() => undefined);
}
