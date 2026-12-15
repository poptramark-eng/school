import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const source = await readFile(
  new URL("../supabase/functions/send-email/index.ts", import.meta.url),
  "utf8",
);
const supabaseConfig = await readFile(
  new URL("../supabase/config.toml", import.meta.url),
  "utf8",
);
const releaseWorkflow = await readFile(
  new URL("../.github/workflows/deploy-send-email.yml", import.meta.url),
  "utf8",
);

test("successful Supabase Send Email Hook responses include JSON Content-Type", () => {
  assert.match(
    source,
    /headers:\s*\{\s*"content-type":\s*"application\/json"/,
    "the JSON response helper must set the content type required by Supabase Auth",
  );
  assert.match(
    source,
    /return json\(\{\},\s*200\);/,
    "successful email delivery must return the JSON response helper",
  );
  assert.doesNotMatch(
    source,
    /return new Response\(null,\s*\{\s*status:\s*200\s*\}\)/,
    "a bare empty response is rejected by Supabase Auth after delivery",
  );
});

test("invitation and password recovery emails lead to explicit server-verified acceptance", () => {
  assert.match(source, /if \(actionType === "invite" \|\| actionType === "recovery"\)/);
  assert.match(source, /new URL\("\/auth\/accept-invite", target\.origin\)/);
  assert.match(source, /invitationPage\.searchParams\.set\("token_hash", tokenHash\)/);
  assert.match(source, /invitationPage\.searchParams\.set\("type", actionType\)/);
  assert.match(source, /invitationPage\.searchParams\.set\("next", safeNextPath\(target\.searchParams\.get\("next"\)\)\)/);
});

test("organisation-specific invitation IDs survive the email link rewrite", () => {
  assert.ok(source.includes('const invitationId = target.searchParams.get("invitation_id")'));
  assert.ok(source.includes('invitationPage.searchParams.set("invitation_id", invitationId)'));
  assert.ok(source.includes("/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(invitationId)"));
});

test("invitation redirect rejects unsafe next paths", () => {
  assert.match(source, /value\.startsWith\("\/\/"\)/);
  assert.match(source, /value\.includes\(/);
  assert.match(source, /return "\/reset-password";/);
});

test("password recovery links use token-hash verification without a GET side effect", () => {
  assert.match(source, /actionUrl\(email\.token_hash, actionType, redirectTo, siteUrl\)/);
  assert.match(source, /invitationPage\.searchParams\.set\("type", actionType\)/);
  assert.match(source, /const url = new URL\(`https:\/\/\$\{PROJECT_REF\}\.supabase\.co\/auth\/v1\/verify`\)/);
});

test("invitation emails use the organisation and role supplied by the provisioning workflow", () => {
  assert.ok(source.includes("function invitationDetails(user: AuthUser)"));
  assert.ok(source.includes('["organisation_name", "organization_name", "organisationName", "organizationName"]'));
  assert.ok(source.includes('["role_name", "roleName"]'));
  assert.ok(source.includes("vars.organisation_name = invitation.organisationName"));
  assert.ok(source.includes("vars.role_name = invitation.roleName"));
  assert.ok(!source.includes('vars.organisation_name = "your organisation"'));
  assert.ok(!source.includes('vars.role_name = "invited member"'));
});

test("send-email retains its webhook-owned authentication configuration", () => {
  assert.match(supabaseConfig, /\[functions\.send-email\]\s+verify_jwt = false/);
});

test("production release is manually confirmed and deploys only send-email", () => {
  assert.match(releaseWorkflow, /workflow_dispatch:/);
  assert.match(releaseWorkflow, /confirm_production_deploy/);
  assert.match(releaseWorkflow, /inputs\.confirm_production_deploy == 'yes'/);
  assert.match(releaseWorkflow, /functions deploy send-email --project-ref/);
  assert.doesNotMatch(releaseWorkflow, /functions deploy\s+--project-ref/);
  assert.match(releaseWorkflow, /SUPABASE_ACCESS_TOKEN/);
});
