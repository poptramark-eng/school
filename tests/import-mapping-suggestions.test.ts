import assert from "node:assert/strict";
import test from "node:test";
import { suggestWorkbookSheetMapping, type WorkbookPreviewSheet } from "../lib/modules/intake-imports/index.ts";

const cell = (reference: string, value: string, type = "text") => ({ reference, value, type });

test("detects a multi-row marklist header and first learner row, leaving the end row for confirmation", () => {
  const sheet: WorkbookPreviewSheet = { rows: [
    { rowNumber: 1, cells: [cell("B1", "CHEBUYUSI SCHOOL")] },
    { rowNumber: 2, cells: [cell("A2", "ASSESSMENT TERM 2 GRADE 6 MARKLIST")] },
    { rowNumber: 3, cells: [
      cell("A3", "S/N"), cell("B3", "NAME"), cell("D3", "SCH"),
      cell("E3", "MATH"), cell("G3", "ENG"), cell("I3", "KISW"),
      cell("K3", "CA/ST/C.R.E"), cell("M3", "SCI & TECH"), cell("O3", "TOTAL")
    ] },
    { rowNumber: 4, cells: [cell("O4", "%")] },
    { rowNumber: 5, cells: [cell("E5", "%"), cell("F5", "PL")] },
    { rowNumber: 6, cells: [cell("B6", "Learner One")] },
    { rowNumber: 7, cells: [cell("B7", "Learner Two")] },
    { rowNumber: 8, cells: [cell("B8", "Learner Three")] },
    { rowNumber: 9, cells: [cell("B9", "AVERAGE"), cell("E9", "73.6", "number")] },
    { rowNumber: 10, cells: [cell("B10", "SUMMARY"), cell("E10", "221", "number")] }
  ] };
  assert.deepEqual(suggestWorkbookSheetMapping(sheet), {
    headerRow: 3,
    dataStartRow: 6,
    dataEndRow: "",
    identifierColumn: "",
    learnerNameColumn: "B"
  });
});

test("recognizes a permanent learner identifier when the header explicitly names one", () => {
  const sheet: WorkbookPreviewSheet = { rows: [
    { rowNumber: 1, cells: [cell("A1", "LEARNER ID"), cell("B1", "STUDENT NAME"), cell("C1", "MATH")] },
    { rowNumber: 2, cells: [cell("A2", "UPI-001"), cell("B2", "Learner One"), cell("C2", "80", "number")] }
  ] };
  const suggestion = suggestWorkbookSheetMapping(sheet);
  assert.equal(suggestion.headerRow, 1);
  assert.equal(suggestion.identifierColumn, "A");
  assert.equal(suggestion.learnerNameColumn, "B");
  assert.equal(suggestion.dataStartRow, 2);
  assert.equal(suggestion.dataEndRow, "");
});

test("leaves the end row unset when a worksheet has no reliable non-sensitive boundary", () => {
  const sheet: WorkbookPreviewSheet = { rows: [
    { rowNumber: 1, cells: [cell("A1", "STUDENT NAME"), cell("B1", "MATH")] },
    { rowNumber: 2, cells: [cell("A2", "Learner One"), cell("B2", "80", "number")] },
    { rowNumber: 3, cells: [cell("A3", "AVERAGE"), cell("B3", "80", "number")] }
  ] };
  assert.equal(suggestWorkbookSheetMapping(sheet).dataEndRow, "");
});
