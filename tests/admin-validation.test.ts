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

import { parseSchoolAdminProvisionInput } from "../lib/admin/validation.ts";

const validSchool = {
  authUserId: "550e8400-e29b-41d4-a716-446655440000",
  displayName: "A School Administrator",
  email: "schooladmin@example.org",
  schoolId: "550e8400-e29b-41d4-a716-446655440002",
  reason: "Approved appointment as the initial school administrator"
};

test("accepts and normalises a valid school administrator assignment", () => {
  const parsed = parseSchoolAdminProvisionInput({ ...validSchool, displayName: "  School   Admin ", email: " ADMIN@EXAMPLE.ORG " });
  assert.equal(parsed?.displayName, "School Admin");
  assert.equal(parsed?.email, "admin@example.org");
  assert.equal(parsed?.schoolId, validSchool.schoolId);
});

test("rejects invalid school administrator identifiers and reasons", () => {
  assert.equal(parseSchoolAdminProvisionInput({ ...validSchool, schoolId: "invalid" }), null);
  assert.equal(parseSchoolAdminProvisionInput({ ...validSchool, reason: "short" }), null);
});
