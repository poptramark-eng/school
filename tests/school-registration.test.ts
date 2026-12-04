import assert from "node:assert/strict";
import test from "node:test";
import { parseSchoolRegistrationInput, slugifyCouncilName } from "../lib/schools/registration.ts";

const valid = {
  schoolName: "Lutaso Junior Secondary",
  schoolType: "PUBLIC",
  officialCode: " 123-456 ",
  displayName: "Jane Administrator",
  email: " JANE@EXAMPLE.ORG ",
  password: "a-long-test-password"
};

test("normalises school registration details", () => {
  assert.deepEqual(parseSchoolRegistrationInput(valid), {
    schoolName: "Lutaso Junior Secondary",
    schoolType: "PUBLIC",
    officialCode: "123-456",
    displayName: "Jane Administrator",
    email: "jane@example.org",
    password: "a-long-test-password"
  });
});

test("rejects incomplete or invalid school registration", () => {
  assert.equal(parseSchoolRegistrationInput({ ...valid, schoolName: "AB" }), null);
  assert.equal(parseSchoolRegistrationInput({ ...valid, schoolType: "OTHER" }), null);
  assert.equal(parseSchoolRegistrationInput({ ...valid, email: "not-an-email" }), null);
  assert.equal(parseSchoolRegistrationInput({ ...valid, password: "short" }), null);
  assert.equal(parseSchoolRegistrationInput({ ...valid, officialCode: "###" }), null);
});

test("creates a readable council slug", () => {
  assert.equal(slugifyCouncilName("Navakholo Exam Council"), "navakholo-exam-council");
  assert.equal(slugifyCouncilName("  Kisii & Nyamira  "), "kisii-nyamira");
});
