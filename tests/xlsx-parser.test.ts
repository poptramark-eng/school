import assert from "node:assert/strict";
import test from "node:test";
import { strToU8, zipSync } from "fflate";
import { parseXlsxWorkbook, WorkbookParseError } from "../lib/imports/xlsx.ts";

function workbookArchive(sheetXml: string, sheetCount = 1) {
  const sheetDefinitions = Array.from({ length: sheetCount }, (_, index) =>
    `<sheet name="Sheet${index + 1}" sheetId="${index + 1}" r:id="rId${index + 1}"/>`
  ).join("");
  const relationships = sheetCount === 1
    ? '<Relationship Id="rId1" Target="worksheets/sheet1.xml"/>'
    : "";
  return zipSync({
    "xl/workbook.xml": strToU8(`<workbook xmlns:r="r"><sheets>${sheetDefinitions}</sheets></workbook>`),
    "xl/_rels/workbook.xml.rels": strToU8(`<Relationships>${relationships}</Relationships>`),
    "xl/worksheets/sheet1.xml": strToU8(sheetXml)
  });
}

function excelColumn(number: number): string {
  let result = "";
  while (number > 0) {
    const remainder = (number - 1) % 26;
    result = String.fromCharCode(65 + remainder) + result;
    number = Math.floor((number - 1) / 26);
  }
  return result;
}

function fixture() {
  return zipSync({
    "[Content_Types].xml": strToU8('<?xml version="1.0"?><Types/>'),
    "xl/workbook.xml": strToU8('<workbook xmlns:r="r"><sheets><sheet name="Results &amp; Summary" sheetId="1" r:id="rId1"/><sheet name="Hidden" sheetId="2" state="hidden" r:id="rId2"/></sheets></workbook>'),
    "xl/_rels/workbook.xml.rels": strToU8('<Relationships><Relationship Id="rId1" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Target="worksheets/sheet2.xml"/></Relationships>'),
    "xl/sharedStrings.xml": strToU8('<sst><si><t>AB123</t></si><si><r><t>Amina </t></r><r><t>Wanjiru</t></r></si></sst>'),
    "xl/worksheets/sheet1.xml": strToU8('<worksheet><sheetData><row r="1"><c r="A1" t="s"><v>0</v></c><c r="B1" t="s"><v>1</v></c></row><row r="2"><c r="A2"><v>0</v></c><c r="B2"><f>SUM(C2:D2)</f><v>87.5</v></c><c r="C2" t="inlineStr"><is><t>Present</t></is></c></row></sheetData></worksheet>'),
    "xl/worksheets/sheet2.xml": strToU8('<worksheet><sheetData><row r="1"><c r="A1" t="b"><v>1</v></c></row></sheetData></worksheet>')
  });
}

test("reads worksheet names, visibility, shared strings, numbers and formulas", () => {
  const workbook = parseXlsxWorkbook(fixture());
  assert.equal(workbook.sheets.length, 2);
  assert.equal(workbook.sheets[0].name, "Results & Summary");
  assert.equal(workbook.sheets[1].hidden, true);
  assert.deepEqual(workbook.sheets[0].rows[0].cells.map((cell) => cell.rawText), ["AB123", "Amina Wanjiru"]);
  assert.equal(workbook.sheets[0].rows[1].cells[0].rawText, "0");
  assert.equal(workbook.sheets[0].rows[1].cells[1].formulaText, "SUM(C2:D2)");
  assert.equal(workbook.sheets[0].rows[1].cells[1].cachedValueText, "87.5");
  assert.equal(workbook.sheets[0].rows[1].cells[2].rawText, "Present");
});

test("rejects non-ZIP and oversized workbooks before decompression", () => {
  assert.throws(() => parseXlsxWorkbook(new Uint8Array([1, 2, 3])), (error) => error instanceof WorkbookParseError && error.code === "FILE_SIZE");
  assert.throws(() => parseXlsxWorkbook(new Uint8Array(8 * 1024 * 1024 + 1)), (error) => error instanceof WorkbookParseError && error.code === "FILE_SIZE");
});

test("rejects macro-enabled workbooks", () => {
  const macro = zipSync({
    "[Content_Types].xml": strToU8("<Types/>"),
    "xl/vbaProject.bin": new Uint8Array([1, 2, 3]),
    "xl/workbook.xml": strToU8("<workbook/>")
  });
  assert.throws(() => parseXlsxWorkbook(macro), (error) => error instanceof WorkbookParseError && error.code === "MACRO_OR_EXTERNAL_LINK");
});

test("rejects archive expansion beyond the processing limit", () => {
  const large = zipSync({
    "large.txt": strToU8("A".repeat(33 * 1024 * 1024))
  }, { level: 6 });
  assert.throws(() => parseXlsxWorkbook(large), (error) => error instanceof WorkbookParseError && error.code === "ARCHIVE_LIMIT");
});

test("rejects workbooks above the worksheet-count limit", () => {
  const workbook = workbookArchive("<worksheet/>", 51);
  assert.throws(() => parseXlsxWorkbook(workbook), (error) => error instanceof WorkbookParseError && error.code === "SHEET_LIMIT");
});

test("rejects worksheets above the row-count limit", () => {
  const rows = Array.from({ length: 10_001 }, (_, index) => `<row r="${index + 1}"></row>`).join("");
  const workbook = workbookArchive(`<worksheet><sheetData>${rows}</sheetData></worksheet>`);
  assert.throws(() => parseXlsxWorkbook(workbook), (error) => error instanceof WorkbookParseError && error.code === "ROW_LIMIT");
});

test("rejects workbooks above the total cell-count limit", () => {
  const rows = Array.from({ length: 501 }, (_, rowIndex) => {
    const rowNumber = rowIndex + 1;
    const cells = Array.from({ length: 200 }, (_, columnIndex) =>
      `<c r="${excelColumn(columnIndex + 1)}${rowNumber}"><v>1</v></c>`
    ).join("");
    return `<row r="${rowNumber}">${cells}</row>`;
  }).join("");
  const workbook = workbookArchive(`<worksheet><sheetData>${rows}</sheetData></worksheet>`);
  assert.throws(() => parseXlsxWorkbook(workbook), (error) => error instanceof WorkbookParseError && error.code === "CELL_LIMIT");
});
