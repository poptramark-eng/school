import assert from "node:assert/strict";
import test from "node:test";
import { getInvitationFailureCode } from "../lib/auth/invitation-errors.ts";

test("classifies Supabase email rate-limit responses separately", () => {
  assert.equal(
    getInvitationFailureCode({ status: 429, code: "over_email_send_rate_limit", message: "email rate limit exceeded" }),
    "email_rate_limited"
  );
  assert.equal(
    getInvitationFailureCode({ code: "over_email_send_rate_limit", message: "Too many emails" }),
    "email_rate_limited"
  );
});

test("keeps unrelated invitation errors generic", () => {
  assert.equal(getInvitationFailureCode({ status: 400, code: "email_address_invalid" }), "invite_failed");
  assert.equal(getInvitationFailureCode(new Error("network unavailable")), "invite_failed");
  assert.equal(getInvitationFailureCode(null), "invite_failed");
});
