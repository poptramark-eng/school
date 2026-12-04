import assert from "node:assert/strict";
import test from "node:test";
import { parseSchoolStreamInput } from "../lib/schools/stream-validation.ts";

test("normalises stream codes and names", () => {
  assert.deepEqual(parseSchoolStreamInput({ code: " g7e ", name: "  Grade   7 East " }), {
    code: "G7E",
    name: "Grade 7 East"
  });
});

test("accepts the maximum supported stream code length", () => {
  assert.deepEqual(parseSchoolStreamInput({ code: "A".repeat(20), name: "Grade 9 East" }), {
    code: "A".repeat(20),
    name: "Grade 9 East"
  });
});

test("rejects invalid stream codes and names", () => {
  assert.equal(parseSchoolStreamInput({ code: "", name: "Grade 7 East" }), null);
  assert.equal(parseSchoolStreamInput({ code: "G7 EAST", name: "Grade 7 East" }), null);
  assert.equal(parseSchoolStreamInput({ code: "G7E", name: "A" }), null);
  assert.equal(parseSchoolStreamInput({ code: "G".repeat(21), name: "Grade 7 East" }), null);
  assert.equal(parseSchoolStreamInput({ code: "G7E", name: "N".repeat(81) }), null);
});
