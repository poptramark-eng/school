import assert from "node:assert/strict";
import test from "node:test";
import { MAX_REPORT_NARRATIVE_CHARACTERS, validateReportNarrative } from "../lib/modules/reporting-publication/index.ts";

test("normalizes line endings and trims report narrative", () => {
  assert.deepEqual(validateReportNarrative("  Opening\r\n\r\nConclusion  "), {
    ok: true,
    content: "Opening\n\nConclusion"
  });
});

test("allows an empty narrative to clear the draft commentary", () => {
  assert.deepEqual(validateReportNarrative("  "), { ok: true, content: "" });
});

test("rejects non-string narrative input", () => {
  assert.deepEqual(validateReportNarrative(42), { ok: false, reason: "invalid_type" });
});

test("rejects narrative content beyond the documented limit", () => {
  assert.deepEqual(validateReportNarrative("x".repeat(MAX_REPORT_NARRATIVE_CHARACTERS + 1)), {
    ok: false,
    reason: "too_long"
  });
});
