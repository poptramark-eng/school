import assert from "node:assert/strict";
import test from "node:test";
import { strToU8, zipSync } from "fflate";
import { parseXlsxWorkbook } from "../lib/modules/intake-imports/index.ts";
import { createLearnerRegisterTemplate, LearnerRegisterWorkbookError, parseLearnerRegisterWorkbook } from "../lib/schools/learner-register-workbook.ts";

function workbook(sheet: string) {
  return zipSync({
    "xl/workbook.xml": strToU8('<workbook xmlns:r="r"><sheets><sheet name="Register" sheetId="1" r:id="rId1"/></sheets></workbook>'),
    "xl/_rels/workbook.xml.rels": strToU8('<Relationships><Relationship Id="rId1" Target="worksheets/sheet1.xml"/></Relationships>'),
    "xl/worksheets/sheet1.xml": strToU8(sheet)
  });
}

test("template is a valid XLSX with the documented required and optional columns", () => {
  const parsed = parseXlsxWorkbook(createLearnerRegisterTemplate());
  assert.deepEqual(parsed.sheets[0].rows[0].cells.map((cell) => cell.rawText), [
    "Learner Identifier", "Learner Name", "Gender (optional)"
  ]);
});

test("parses rows from the first visible worksheet and preserves worksheet row numbers", () => {
  const bytes = workbook('<worksheet><sheetData><row r="1"><c r="A1" t="inlineStr"><is><t>Learner Identifier</t></is></c><c r="B1" t="inlineStr"><is><t>Learner Name</t></is></c><c r="C1" t="inlineStr"><is><t>Gender (optional)</t></is></c></row><row r="2"><c r="A2" t="inlineStr"><is><t>AB123</t></is></c><c r="B2" t="inlineStr"><is><t>Amina Wanjiru</t></is></c><c r="C2" t="inlineStr"><is><t>FEMALE</t></is></c></row></sheetData></worksheet>');
  assert.deepEqual(parseLearnerRegisterWorkbook(bytes), [{
    rowNumber: 2, learnerIdentifier: "AB123", displayName: "Amina Wanjiru", genderCode: "FEMALE"
  }]);
});

test("rejects missing required headers and formula cells", () => {
  const missing = workbook('<worksheet><sheetData><row r="1"><c r="A1" t="inlineStr"><is><t>Name</t></is></c></row><row r="2"><c r="A2" t="inlineStr"><is><t>Amina</t></is></c></row></sheetData></worksheet>');
  assert.throws(() => parseLearnerRegisterWorkbook(missing), (error) =>
    error instanceof LearnerRegisterWorkbookError && error.code === "MISSING_REQUIRED_COLUMNS");

  const formula = workbook('<worksheet><sheetData><row r="1"><c r="A1" t="inlineStr"><is><t>Learner Identifier</t></is></c><c r="B1" t="inlineStr"><is><t>Learner Name</t></is></c></row><row r="2"><c r="A2"><f>1+1</f><v>2</v></c><c r="B2" t="inlineStr"><is><t>Amina Wanjiru</t></is></c></row></sheetData></worksheet>');
  assert.throws(() => parseLearnerRegisterWorkbook(formula), (error) =>
    error instanceof LearnerRegisterWorkbookError && error.code === "FORMULA_CELL");
});

test("rejects a truncated or invalid workbook before any learner rows are produced", () => {
  assert.throws(() => parseLearnerRegisterWorkbook(new Uint8Array([0x50, 0x4b, 0x03])), (error) =>
    error instanceof LearnerRegisterWorkbookError && error.code === "FILE_SIZE");
});
