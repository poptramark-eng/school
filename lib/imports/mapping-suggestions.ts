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

export function suggestWorkbookSheetMapping(sheet: WorkbookPreviewSheet): WorkbookMappingSuggestion {
  const rows = sheet.rows;
  const headerPattern = /student\\s*name|learner\\s*name|candidate\\s*name|admission|\\bupi\\b|student\\s*id|candidate\\s*(?:id|no|number)|learning\\s*area|subject|math|english|kisw|science|total|s\\s*\\/\\s*n/i;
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
  const learnerNameColumn = findHeaderColumn(/student\\s*name|learner\\s*name|candidate\\s*name|^name$/i);
  const identifierColumn = findHeaderColumn(/\\bupi\\b|learner\\s*(?:id|no)|student\\s*(?:id|no)|admission|candidate\\s*(?:id|no|number)|registration\\s*(?:no|number)/i);
  const dataStartRow = learnerNameColumn
    ? rows.find((row) => row.rowNumber > firstRowNumber &&
        !!row.cells.find((cell) => columnLabel(cell.reference) === learnerNameColumn)?.value.trim())?.rowNumber ?? firstRowNumber + 1
    : firstRowNumber + 1;

  // The end of a learner list is not inferred from gender, date of birth or
  // another sensitive attribute. The populated tail preview lets an operator
  // confirm the final learner row and exclude summaries explicitly.
  return {
    headerRow: firstRowNumber,
    dataStartRow,
    dataEndRow: "",
    identifierColumn,
    learnerNameColumn: learnerNameColumn || "B"
  };
}
