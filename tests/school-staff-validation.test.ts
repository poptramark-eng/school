import assert from "node:assert/strict";
import test from "node:test";
import { parseSchoolTeacherInput } from "../lib/schools/staff-validation.ts";

test("normalises teacher name and email", () => {
  assert.deepEqual(parseSchoolTeacherInput({ displayName: "  Alex   Teacher ", email: " ALEX@EXAMPLE.ORG " }), {
    displayName: "Alex Teacher",
    email: "alex@example.org"
  });
});

test("rejects invalid teacher details", () => {
  assert.equal(parseSchoolTeacherInput({ displayName: "A", email: "alex@example.org" }), null);
  assert.equal(parseSchoolTeacherInput({ displayName: "Alex Teacher", email: "not-an-email" }), null);
  assert.equal(parseSchoolTeacherInput({ displayName: "N".repeat(121), email: "alex@example.org" }), null);
});
