import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { actionUrl } from "../supabase/functions/send-email/action-url.ts";

const source = await readFile(
  new URL("../supabase/functions/send-email/index.ts", import.meta.url),
  "utf8",
);
const actionUrlSource = await readFile(
  new URL("../supabase/functions/send-email/action-url.ts", import.meta.url),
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

test("invite and recovery URLs are rewritten to the explicit acceptance page", () => {
  for (const type of ["invite", "recovery"]) {
    const url = new URL(actionUrl("opaque-token-hash", type, "https://school.poptramark.workers.dev/auth/callback?next=%2Fworkspace"));
    assert.equal(url.origin, "https://school.poptramark.workers.dev");
    assert.equal(url.pathname, "/auth/accept-invite");
    assert.equal(url.searchParams.get("token_hash"), "opaque-token-hash");
    assert.equal(url.searchParams.get("type"), type);
    assert.equal(url.searchParams.get("next"), "/workspace");
  }
  assert.match(source, /actionUrl\(email\.token_hash, actionType, redirectTo, siteUrl\)/);
});

test("invite URL rewriting preserves only a valid organisation invitation UUID", () => {
  const invitationId = "550e8400-e29b-41d4-a716-446655440000";
  const valid = new URL(actionUrl("opaque-token-hash", "invite", `https://school.poptramark.workers.dev/?next=%2Fworkspace&invitation_id=${invitationId}`));
  assert.equal(valid.searchParams.get("invitation_id"), invitationId);

  const invalid = new URL(actionUrl("opaque-token-hash", "invite", "https://school.poptramark.workers.dev/?invitation_id=not-a-uuid"));
  assert.equal(invalid.searchParams.has("invitation_id"), false);
});

test("invite and recovery URLs replace unsafe next paths with the safe fallback", () => {
  for (const next of ["https://attacker.example", "//attacker.example", "/\\\\attacker.example"]) {
    const redirect = new URL("https://school.poptramark.workers.dev/");
    redirect.searchParams.set("next", next);
    const result = new URL(actionUrl("opaque-token-hash", "invite", redirect.toString()));
    assert.equal(result.searchParams.get("next"), "/reset-password");
  }
  assert.match(actionUrlSource, /value\.startsWith\("\/\/"\)/);
  assert.match(actionUrlSource, /value\.includes\(/);
});

test("non-invite auth actions retain Supabase token verification redirect behavior", () => {
  const url = new URL(actionUrl("opaque-token", "signup", "https://school.poptramark.workers.dev/welcome"));
  assert.equal(url.origin, "https://riairnyburqtgiyowubm.supabase.co");
  assert.equal(url.pathname, "/auth/v1/verify");
  assert.equal(url.searchParams.get("token"), "opaque-token");
  assert.equal(url.searchParams.get("type"), "signup");
  assert.equal(url.searchParams.get("redirect_to"), "https://school.poptramark.workers.dev/welcome");
});

test("invite redirects reject insecure non-local destinations", () => {
  assert.throws(
    () => actionUrl("opaque-token-hash", "invite", "http://school.poptramark.workers.dev/"),
    /Invitation redirect must use HTTPS/,
  );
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
