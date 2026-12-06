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

test("invitation emails lead to explicit server-verified acceptance", () => {
  assert.match(source, /if \(actionType === "invite" \|\| invitationRecovery\)/);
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

test("verified invited accounts receive scanner-safe recovery links", () => {
  assert.match(source, /const invitationRecovery = actionType === "recovery"/);
  assert.match(source, /typeof userMetadata\?\.organisation_name === "string"/);
  assert.match(source, /typeof userMetadata\?\.role_name === "string"/);
  assert.match(source, /actionUrl\(email\.token_hash, actionType, redirectTo, siteUrl, user\.user_metadata\)/);
  assert.match(source, /const url = new URL\(`https:\/\/\$\{PROJECT_REF\}\.supabase\.co\/auth\/v1\/verify`\)/);
});
