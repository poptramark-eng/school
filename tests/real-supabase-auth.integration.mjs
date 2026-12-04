import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { createClient } from "@supabase/supabase-js";
import { createServerClient } from "@supabase/ssr";

const url = process.env.SUPABASE_URL;
const publishableKey = process.env.SUPABASE_PUBLISHABLE_KEY ?? process.env.SUPABASE_ANON_KEY;
const secretKey = process.env.SUPABASE_SECRET_KEY ?? process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!url || !publishableKey || !secretKey) {
  throw new Error("Missing disposable local Supabase URL or API keys.");
}

const email = `auth-e2e-${randomUUID()}@example.test`;
const password = `E2e-${randomUUID()}-Aa9!`;
const admin = createClient(url, secretKey, { auth: { persistSession: false, autoRefreshToken: false } });
const client = createClient(url, publishableKey, { auth: { persistSession: false, autoRefreshToken: false } });
const cookieJar = new Map();

const cookies = {
  getAll() {
    return [...cookieJar.entries()].map(([name, value]) => ({ name, value }));
  },
  setAll(values) {
    for (const { name, value, options } of values) {
      if (options?.maxAge === 0) cookieJar.delete(name);
      else cookieJar.set(name, value);
    }
  }
};

let userId;
try {
  const created = await admin.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
    user_metadata: { test_fixture: true }
  });
  assert.ifError(created.error);
  assert.ok(created.data.user?.id, "GoTrue creates a confirmed synthetic identity");
  userId = created.data.user.id;

  const signedIn = await client.auth.signInWithPassword({ email, password });
  assert.ifError(signedIn.error);
  assert.equal(signedIn.data.user.id, userId);
  assert.ok(signedIn.data.session?.access_token);
  assert.ok(signedIn.data.session?.refresh_token);

  const validated = await client.auth.getUser(signedIn.data.session.access_token);
  assert.ifError(validated.error);
  assert.equal(validated.data.user.id, userId);

  const beforeRefresh = signedIn.data.session.refresh_token;
  const refreshed = await client.auth.refreshSession(signedIn.data.session);
  assert.ifError(refreshed.error);
  assert.equal(refreshed.data.user.id, userId);
  assert.ok(refreshed.data.session.access_token);
  assert.ok(refreshed.data.session.refresh_token);
  assert.notEqual(refreshed.data.session.refresh_token, beforeRefresh, "GoTrue rotates refresh tokens");

  const ssr = createServerClient(url, publishableKey, {
    cookies,
    auth: { autoRefreshToken: false, detectSessionInUrl: false }
  });
  const applied = await ssr.auth.setSession({
    access_token: refreshed.data.session.access_token,
    refresh_token: refreshed.data.session.refresh_token
  });
  assert.ifError(applied.error);
  assert.ok(cookieJar.size > 0, "SSR adapter persists the session as cookies");

  const subsequentRequest = createServerClient(url, publishableKey, {
    cookies,
    auth: { autoRefreshToken: false, detectSessionInUrl: false }
  });
  const requestIdentity = await subsequentRequest.auth.getUser();
  assert.ifError(requestIdentity.error);
  assert.equal(requestIdentity.data.user.id, userId, "a subsequent SSR request restores and validates the same identity");

  process.stdout.write("Real GoTrue sign-in, getUser, refresh-token rotation and SSR cookie round-trip passed.\n");
} finally {
  if (userId) {
    const removed = await admin.auth.admin.deleteUser(userId);
    assert.ifError(removed.error);
    const lookup = await admin.auth.admin.getUserById(userId);
    assert.ok(lookup.error || !lookup.data.user, "synthetic Auth identity is absent after cleanup");
  }
}
