import assert from "node:assert/strict";
import test from "node:test";
import { parseWorkbookMark } from "../lib/modules/intake-imports/index.ts";
import type { WorkbookCell } from "../lib/modules/intake-imports/index.ts";

function cell(type: WorkbookCell["type"], rawText: string | null, formulaText: string | null = null, cachedValueText: string | null = null): WorkbookCell {
  return { reference: "C2", type, rawText, formulaText, cachedValueText };
}

test("keeps numeric zero as a recorded mark", () => {
  assert.deepEqual(parseWorkbookMark(cell("number", "0"), "100"), { markState: "RECORDED", numericMark: "0" });
});

test("uses cached formula results and rejects formulas without cached values", () => {
  assert.deepEqual(parseWorkbookMark(cell("formula", "87.5", "SUM(A1:B1)", "87.5"), "100"), { markState: "RECORDED", numericMark: "87.5" });
  assert.deepEqual(parseWorkbookMark(cell("formula", null, "SUM(A1:B1)", null), "100"), { markState: "INVALID", numericMark: null });
});

test("preserves non-numeric result states", () => {
  assert.deepEqual(parseWorkbookMark(cell("text", "EXEMPT"), "100"), { markState: "EXEMPT", numericMark: null });
  assert.deepEqual(parseWorkbookMark(cell("text", "not assessed"), "100"), { markState: "NOT_ASSESSED", numericMark: null });
  assert.deepEqual(parseWorkbookMark(cell("text", "MISSING"), "100"), { markState: "MISSING", numericMark: null });
  assert.deepEqual(parseWorkbookMark(cell("blank", null), "100"), { markState: "MISSING", numericMark: null });
});

test("rejects malformed, negative, excessive precision and over-maximum marks", () => {
  for (const raw of ["abc", "-1", "100.001", "1.2345"]) {
    assert.deepEqual(parseWorkbookMark(cell("text", raw), "100"), { markState: "INVALID", numericMark: null });
  }
  assert.deepEqual(parseWorkbookMark(cell("error", "#VALUE!"), "100"), { markState: "INVALID", numericMark: null });
});
