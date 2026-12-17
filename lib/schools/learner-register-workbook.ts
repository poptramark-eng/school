import { parseXlsxWorkbook, WorkbookParseError, type WorkbookCell } from "@/lib/modules/intake-imports";
import { LEARNER_REGISTER_IMPORT_MAX_ROWS, type LearnerRegisterImportRowInput } from "@/lib/modules/learner-registry";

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
