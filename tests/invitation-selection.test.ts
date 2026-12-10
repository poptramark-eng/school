import assert from "node:assert/strict";
import test from "node:test";
import { selectIdentityInvitation } from "../lib/auth/identity-invitation-selection.ts";

const first = { id: "invitation-a", scope: "SCHOOL" };
const second = { id: "invitation-b", scope: "COUNCIL" };

test("an invitation link selects only its exact organisation invitation", () => {
  assert.deepEqual(selectIdentityInvitation([first, second], "invitation-a"), {
    kind: "selected",
    invitation: first
  });
});

test("legacy links remain compatible when exactly one pending invitation exists", () => {
  assert.deepEqual(selectIdentityInvitation([first]), {
    kind: "selected",
    invitation: first
  });
});

test("legacy links cannot arbitrarily activate one of multiple pending invitations", () => {
  assert.deepEqual(selectIdentityInvitation([first, second]), { kind: "ambiguous" });
});

test("unknown invitation identifiers fail closed", () => {
  assert.deepEqual(selectIdentityInvitation([first], "invitation-missing"), { kind: "mismatch" });
  assert.deepEqual(selectIdentityInvitation([]), { kind: "none" });
});
