export type WorkbookPreviewSheet = {
  rows: Array<{
    rowNumber: number;
    cells: Array<{ reference: string; value: string; type: string }>;
  }>;
};

export type WorkbookMappingSuggestion = {
  headerRow: number;
  dataStartRow: number;
  dataEndRow: number | "";
  identifierColumn: string;
  learnerNameColumn: string;
};

function columnLabel(reference: string): string {
  return reference.replace(/[0-9]/g, "").toUpperCase();
}

const GENDER_VALUES = new Set(["B", "G", "M", "F", "BOY", "GIRL", "MALE", "FEMALE"]);

export function suggestWorkbookSheetMapping(sheet: WorkbookPreviewSheet): WorkbookMappingSuggestion {
  const rows = sheet.rows;
  const headerPattern = /student\s*name|learner\s*name|candidate\s*name|admission|\bupi\b|student\s*id|candidate\s*(?:id|no|number)|learning\s*area|subject|math|english|kisw|science|total|s\s*\/\s*n/i;
  const headerCandidates = rows.filter((row) => row.rowNumber <= 20);
  const scored = headerCandidates.map((row) => ({
    row,
    score: row.cells.filter((cell) => cell.value.trim() && headerPattern.test(cell.value.trim())).length
  })).sort((a, b) => b.score - a.score || a.row.rowNumber - b.row.rowNumber);
  const headerRow = scored[0]?.score ? scored[0].row : rows[0];
  const firstRowNumber = headerRow?.rowNumber ?? 1;
  const headers = headerRow?.cells ?? [];
  const findHeaderColumn = (pattern: RegExp) => {
    const match = headers.find((cell) => pattern.test(cell.value.trim()));
    return match ? columnLabel(match.reference) : "";
  };
  const learnerNameColumn = findHeaderColumn(/student\s*name|learner\s*name|candidate\s*name|^name$/i);
  const identifierColumn = findHeaderColumn(/\bupi\b|learner\s*(?:id|no)|student\s*(?:id|no)|admission|candidate\s*(?:id|no|number)|registration\s*(?:no|number)/i);
  // Some legacy sheets have no labelled learner ID. A repeated B/G-style column is used only as a transient row-boundary marker; it is never returned or persisted.
  let genderColumn = findHeaderColumn(/gender|sex|b\s*\/\s*g|boys?\s*\/\s*girls?/i);
  if (!genderColumn) {
    const columns = [...new Set(rows.flatMap((row) => row.cells.map((cell) => columnLabel(cell.reference))))];
    const likely = columns.filter((column) => {
      const values = rows.filter((row) => row.rowNumber > firstRowNumber && row.rowNumber <= firstRowNumber + 40)
        .map((row) => row.cells.find((cell) => columnLabel(cell.reference) === column)?.value.trim().toUpperCase() ?? "")
        .filter(Boolean);
      const matches = values.filter((value) => GENDER_VALUES.has(value)).length;
      return matches >= 3 && matches / values.length >= 0.8;
    });
    if (likely.length === 1) genderColumn = likely[0];
  }
  const dataStartRow = rows.find((row) => {
    if (row.rowNumber <= firstRowNumber) return false;
    const name = learnerNameColumn ? row.cells.find((cell) => columnLabel(cell.reference) === learnerNameColumn)?.value.trim() ?? "" : "";
    const gender = genderColumn ? row.cells.find((cell) => columnLabel(cell.reference) === genderColumn)?.value.trim().toUpperCase() ?? "" : "";
    const hasMark = row.cells.some((cell) => cell.type === "number" && columnLabel(cell.reference) !== learnerNameColumn);
    return !!name && hasMark && (!genderColumn || GENDER_VALUES.has(gender));
  })?.rowNumber ?? firstRowNumber + 1;
  const dataEndRow = genderColumn
    ? rows.filter((row) => {
        if (row.rowNumber < dataStartRow) return false;
        const name = learnerNameColumn ? row.cells.find((cell) => columnLabel(cell.reference) === learnerNameColumn)?.value.trim() ?? "" : "";
        const gender = row.cells.find((cell) => columnLabel(cell.reference) === genderColumn)?.value.trim().toUpperCase() ?? "";
        const hasMark = row.cells.some((cell) => cell.type === "number" && columnLabel(cell.reference) !== learnerNameColumn);
        return !!name && hasMark && GENDER_VALUES.has(gender);
      }).at(-1)?.rowNumber ?? ""
    : "";
  return {
    headerRow: firstRowNumber,
    dataStartRow,
    dataEndRow,
    identifierColumn,
    learnerNameColumn: learnerNameColumn || "B"
  };
}
