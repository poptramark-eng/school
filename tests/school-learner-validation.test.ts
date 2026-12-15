import assert from "node:assert/strict";
import test from "node:test";
import { parseSchoolLearnerInput } from "../lib/schools/validation.ts";

const valid = { learnerIdentifier: "  123 456 ", displayName: "  Amina   Otieno " };

test("normalises learner identity and accepts a verified gender value", () => {
  assert.deepEqual(parseSchoolLearnerInput({ ...valid, genderCode: "female" }), {
    learnerIdentifier: "123 456",
    displayName: "Amina Otieno",
    genderCode: "FEMALE"
  });
});

test("keeps gender unrecorded when it is not supplied", () => {
  assert.deepEqual(parseSchoolLearnerInput(valid), {
    learnerIdentifier: "123 456",
    displayName: "Amina Otieno",
    genderCode: null
  });
});

test("accepts the supported other category", () => {
  assert.equal(parseSchoolLearnerInput({ ...valid, genderCode: "OTHER" })?.genderCode, "OTHER");
});

test("rejects unsupported gender values and invalid learner identity", () => {
  assert.equal(parseSchoolLearnerInput({ ...valid, genderCode: "UNKNOWN" }), null);
  assert.equal(parseSchoolLearnerInput({ ...valid, learnerIdentifier: "" }), null);
  assert.equal(parseSchoolLearnerInput({ ...valid, displayName: "A" }), null);
});

test("matches learner display names after whitespace and case normalisation", async () => {
  const { learnerNamesMatch } = await import("../lib/modules/learner-registry/index.ts");
  assert.equal(learnerNamesMatch("  AMINA   OTIENO ", "Amina Otieno"), true);
  assert.equal(learnerNamesMatch("Amina Otieno", "Amina Atieno"), false);
});
