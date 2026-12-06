import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const source = await readFile(
  new URL("../supabase/functions/send-email/index.ts", import.meta.url),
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
  assert.match(source, /function invitationDetails\\(user: AuthUser\\)/);
  assert.match(source, /metadataLabel\\(metadata, \\[\\"organisation_name\\", \\"organization_name\\", \\"organisationName\\", \\"organizationName\\"\\]/);
  assert.match(source, /metadataLabel\\(metadata, \\[\\"role_name\\", \\"roleName\\"\\]/);
  assert.match(source, /vars\\.organisation_name = invitation\\.organisationName/);
  assert.match(source, /vars\\.role_name = invitation\\.roleName/);
  assert.doesNotMatch(source, /vars\\.organisation_name = \\"your organisation\\"/);
  assert.doesNotMatch(source, /vars\\.role_name = \\"invited member\\"/);
});
