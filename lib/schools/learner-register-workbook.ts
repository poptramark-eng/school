import { parseXlsxWorkbook, WorkbookParseError, type WorkbookCell } from "../modules/intake-imports/index.ts";
import { strToU8, zipSync } from "fflate";
import { LEARNER_REGISTER_IMPORT_MAX_ROWS, type LearnerRegisterImportRowInput } from "../modules/learner-registry/index.ts";

export class LearnerRegisterWorkbookError extends Error {
  readonly code: string;
  constructor(code: string, message: string) {
    super(message);
    this.name = "LearnerRegisterWorkbookError";
    this.code = code;
  }
}

function columnNumber(reference: string): number {
  const letters = reference.replace(/[0-9]/g, "").toUpperCase();
  let result = 0;
  for (const letter of letters) result = result * 26 + letter.charCodeAt(0) - 64;
  return result;
}

function headerKey(value: string): string {
  return value.trim().toLowerCase().replace(/[^a-z0-9]/g, "");
}

function cellText(cell: WorkbookCell | undefined): string {
  if (!cell || cell.type === "blank") return "";
  if (cell.type === "formula") {
    throw new LearnerRegisterWorkbookError("FORMULA_CELL", "Formula cells are not accepted in learner register columns. Replace them with plain values.");
  }
  if (cell.type === "error" || cell.type === "boolean") {
    throw new LearnerRegisterWorkbookError("INVALID_CELL", "Learner register columns must contain plain text values.");
  }
  return cell.rawText ?? "";
}

export function parseLearnerRegisterWorkbook(bytes: Uint8Array): LearnerRegisterImportRowInput[] {
  let workbook;
  try {
    workbook = parseXlsxWorkbook(bytes);
  } catch (error) {
    if (error instanceof WorkbookParseError) {
      throw new LearnerRegisterWorkbookError(error.code, error.message);
    }
    throw new LearnerRegisterWorkbookError("INVALID_WORKBOOK", "The workbook could not be read.");
  }
  const sheet = workbook.sheets.find((item) => !item.hidden);
  if (!sheet) throw new LearnerRegisterWorkbookError("NO_VISIBLE_SHEET", "The workbook must contain a visible worksheet.");

  const headerRow = sheet.rows.find((row) => row.cells.some((cell) => cell.type !== "blank" && cell.rawText?.trim()));
  if (!headerRow) throw new LearnerRegisterWorkbookError("MISSING_HEADERS", "The first visible worksheet must contain a header row.");

  const headerCells = new Map<string, number>();
  for (const cell of headerRow.cells) {
    const key = headerKey(cellText(cell));
    if (!key) continue;
    if (headerCells.has(key)) throw new LearnerRegisterWorkbookError("DUPLICATE_HEADERS", "The worksheet contains duplicate column headings.");
    headerCells.set(key, columnNumber(cell.reference));
  }
  const identifierColumn = headerCells.get("learneridentifier") ?? headerCells.get("identifier") ?? headerCells.get("admissionnumber");
  const nameColumn = headerCells.get("learnername") ?? headerCells.get("displayname") ?? headerCells.get("fullname");
  const genderColumn = headerCells.get("gender") ?? headerCells.get("genderoptional");
  if (!identifierColumn || !nameColumn) {
    throw new LearnerRegisterWorkbookError("MISSING_REQUIRED_COLUMNS", "Required columns: Learner Identifier and Learner Name. Optional column: Gender.");
  }

  const rows: LearnerRegisterImportRowInput[] = [];
  for (const row of sheet.rows) {
    if (row.rowNumber <= headerRow.rowNumber) continue;
    const byColumn = new Map(row.cells.map((cell) => [columnNumber(cell.reference), cell]));
    const learnerIdentifier = cellText(byColumn.get(identifierColumn));
    const displayName = cellText(byColumn.get(nameColumn));
    const genderCode = genderColumn ? cellText(byColumn.get(genderColumn)) : "";
    if (!learnerIdentifier.trim() && !displayName.trim() && !genderCode.trim()) continue;
    rows.push({ rowNumber: row.rowNumber, learnerIdentifier, displayName, genderCode: genderCode || null });
    if (rows.length > LEARNER_REGISTER_IMPORT_MAX_ROWS) {
      throw new LearnerRegisterWorkbookError("ROW_LIMIT", "A learner register import may contain at most 1,000 non-empty rows.");
    }
  }
  if (!rows.length) throw new LearnerRegisterWorkbookError("EMPTY_REGISTER", "The worksheet has headers but no learner rows.");
  return rows;
}

export function createLearnerRegisterTemplate(): Uint8Array {
  const columns = ["Learner Identifier", "Learner Name", "Gender (optional)"];
  const cells = columns.map((value, index) => {
    const column = String.fromCharCode(65 + index);
    const escaped = value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
    return `<c r="${column}1" t="inlineStr"><is><t>${escaped}</t></is></c>`;
  }).join("");
  return zipSync({
    "_rels/.rels": strToU8('<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>'),
    "[Content_Types].xml": strToU8('<?xml version="1.0" encoding="UTF-8"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>'),
    "xl/workbook.xml": strToU8('<?xml version="1.0" encoding="UTF-8"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="Learner Register" sheetId="1" r:id="rId1"/></sheets></workbook>'),
    "xl/_rels/workbook.xml.rels": strToU8('<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>'),
    "xl/worksheets/sheet1.xml": strToU8('<?xml version="1.0" encoding="UTF-8"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><cols><col min="1" max="3" style="1"/></cols><sheetData><row r="1">' + cells + '</row></sheetData></worksheet>'),
    "xl/styles.xml": strToU8('<?xml version="1.0" encoding="UTF-8"?><styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><numFmts count="1"><numFmt numFmtId="164" formatCode="@"/></numFmts><fonts count="1"><font><sz val="11"/><name val="Calibri"/></font></fonts><fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills><borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="2"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="164" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/></cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>')
  }, { level: 6 });
}
