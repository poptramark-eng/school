import assert from "node:assert/strict";
import test from "node:test";
import { parseCouncilAdminProvisionInput } from "../lib/admin/validation.ts";

const valid = {
  authUserId: "550e8400-e29b-41d4-a716-446655440000",
  displayName: "A Council Administrator",
  email: "admin@example.org",
  councilId: "550e8400-e29b-41d4-a716-446655440001",
  reason: "Approved appointment for the council administration team"
};

test("accepts a valid existing identity and council assignment", () => {
  assert.deepEqual(parseCouncilAdminProvisionInput(valid), valid);
});

test("rejects malformed identity identifiers and weak reasons", () => {
  assert.equal(parseCouncilAdminProvisionInput({ ...valid, authUserId: "not-a-uuid" }), null);
  assert.equal(parseCouncilAdminProvisionInput({ ...valid, reason: "because" }), null);
});

test("normalises name and email", () => {
  const parsed = parseCouncilAdminProvisionInput({ ...valid, displayName: "  Jane   Doe ", email: " JANE@EXAMPLE.ORG " });
  assert.equal(parsed?.displayName, "Jane Doe");
  assert.equal(parsed?.email, "jane@example.org");
});