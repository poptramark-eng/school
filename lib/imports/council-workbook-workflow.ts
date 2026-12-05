export type CouncilWorkbookSheetMapping = {
  sheetIndex: number;
  participationId: string;
  gradeId: string;
  headerRow: number;
  dataStartRow: number;
  identifierColumn: string;
  learnerNameColumn?: string;
  gradeCodeColumn?: string;
  areas: Array<{ areaId: string; column: string }>;
};

export type CouncilWorkbookMappingPayload = {
  sheets: CouncilWorkbookSheetMapping[];
  ignoredSheetIndexes: number[];
};

export type CouncilWorkbookMappingValidation =
  | { ok: true; value: CouncilWorkbookMappingPayload }
  | { ok: false; reason: string };

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const COLUMN_PATTERN = /^[A-Z]{1,3}$/i;

export function validateCouncilWorkbookMappingPayload(
  mappingText: string,
  limits: { sheets: number; rowsPerSheet: number }
): CouncilWorkbookMappingValidation {
  if (typeof mappingText !== "string" || mappingText.length > 100_000) {
    return { ok: false, reason: "mapping_size" };
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(mappingText);
  } catch {
    return { ok: false, reason: "invalid_json" };
  }

  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    return { ok: false, reason: "invalid_payload" };
  }

  const payload = parsed as { sheets?: unknown; ignoredSheetIndexes?: unknown };
  if (!Array.isArray(payload.sheets) || payload.sheets.length === 0 || payload.sheets.length > limits.sheets) {
    return { ok: false, reason: "invalid_sheet_count" };
  }
  if (!Array.isArray(payload.ignoredSheetIndexes)) {
    return { ok: false, reason: "invalid_ignored_sheets" };
  }

  const ignored = payload.ignoredSheetIndexes;
  if (ignored.some((index) => !Number.isInteger(index) || (index as number) < 0 || (index as number) >= limits.sheets) ||
      new Set(ignored).size !== ignored.length) {
    return { ok: false, reason: "invalid_ignored_sheets" };
  }

  const mappings: CouncilWorkbookSheetMapping[] = [];
  const sheetIndexes = new Set<number>();
  for (const candidate of payload.sheets) {
    if (!candidate || typeof candidate !== "object" || Array.isArray(candidate)) {
      return { ok: false, reason: "invalid_sheet_mapping" };
    }
    const item = candidate as Record<string, unknown>;
    if (!Number.isInteger(item.sheetIndex) || (item.sheetIndex as number) < 0 ||
        (item.sheetIndex as number) >= limits.sheets ||
        !UUID_PATTERN.test(String(item.participationId ?? "")) ||
        !UUID_PATTERN.test(String(item.gradeId ?? "")) ||
        !Number.isInteger(item.headerRow) || (item.headerRow as number) < 1 ||
        (item.headerRow as number) > limits.rowsPerSheet ||
        !Number.isInteger(item.dataStartRow) || (item.dataStartRow as number) <= (item.headerRow as number) ||
        (item.dataStartRow as number) > limits.rowsPerSheet ||
        typeof item.identifierColumn !== "string" || !COLUMN_PATTERN.test(item.identifierColumn) ||
        (item.learnerNameColumn !== undefined && item.learnerNameColumn !== "" &&
          (typeof item.learnerNameColumn !== "string" || !COLUMN_PATTERN.test(item.learnerNameColumn))) ||
        (item.gradeCodeColumn !== undefined && item.gradeCodeColumn !== "" &&
          (typeof item.gradeCodeColumn !== "string" || !COLUMN_PATTERN.test(item.gradeCodeColumn))) ||
        !Array.isArray(item.areas) || item.areas.length > 100) {
      return { ok: false, reason: "invalid_sheet_mapping" };
    }

    const areas: Array<{ areaId: string; column: string }> = [];
    for (const area of item.areas) {
      if (!area || typeof area !== "object" || Array.isArray(area)) {
        return { ok: false, reason: "invalid_area_mapping" };
      }
      const value = area as Record<string, unknown>;
      if (!UUID_PATTERN.test(String(value.areaId ?? "")) ||
          typeof value.column !== "string" || !COLUMN_PATTERN.test(value.column)) {
        return { ok: false, reason: "invalid_area_mapping" };
      }
      areas.push({ areaId: value.areaId as string, column: value.column });
    }

    const index = item.sheetIndex as number;
    const mappedColumns = [
      item.identifierColumn,
      ...(typeof item.learnerNameColumn === "string" && item.learnerNameColumn.length > 0 ? [item.learnerNameColumn] : []),
      ...(typeof item.gradeCodeColumn === "string" && item.gradeCodeColumn.length > 0 ? [item.gradeCodeColumn] : []),
      ...areas.map((area) => area.column)
    ].map((column) => column.toUpperCase());
    const areaIds = areas.map((area) => area.areaId);
    if (sheetIndexes.has(index) || ignored.includes(index)) {
      return { ok: false, reason: "duplicate_or_conflicting_sheet_classification" };
    }
    if (new Set(mappedColumns).size !== mappedColumns.length || new Set(areaIds).size !== areaIds.length) {
      return { ok: false, reason: "duplicate_column_or_area_mapping" };
    }
    sheetIndexes.add(index);
    mappings.push({
      sheetIndex: index,
      participationId: item.participationId as string,
      gradeId: item.gradeId as string,
      headerRow: item.headerRow as number,
      dataStartRow: item.dataStartRow as number,
      identifierColumn: item.identifierColumn,
      ...(typeof item.learnerNameColumn === "string" && item.learnerNameColumn.length > 0 ? { learnerNameColumn: item.learnerNameColumn } : {}),
      ...(typeof item.gradeCodeColumn === "string" && item.gradeCodeColumn.length > 0 ? { gradeCodeColumn: item.gradeCodeColumn } : {}),
      areas
    });
  }

  return { ok: true, value: { sheets: mappings, ignoredSheetIndexes: [...ignored] as number[] } };
}

export type SourceCellLike = {
  reference: string;
  type: string;
  rawText: string | null;
  formulaText: string | null;
  cachedValueText: string | null;
};

export function snapshotCouncilSourceCell(
  cell: SourceCellLike | undefined,
  fallbackReference: string,
  mappedField: string
) {
  return {
    cellReference: cell?.reference ?? fallbackReference,
    rawType: cell?.type ?? "blank",
    rawText: cell?.rawText ?? null,
    formulaText: cell?.formulaText ?? null,
    cachedValueText: cell?.cachedValueText ?? null,
    mappedField
  };
}

export function councilWorkbookStagingLimitExceeded(
  counts: { mappedRows: number; mappedCells: number },
  limits: { mappedRows: number; mappedCells: number }
): "row_limit" | "cell_limit" | null {
  if (counts.mappedRows > limits.mappedRows) return "row_limit";
  if (counts.mappedCells > limits.mappedCells) return "cell_limit";
  return null;
}

export function isCouncilWorkbookCommitRetry(parent: {
  status: string;
  children: Array<{ hasCommit: boolean }>;
}): boolean {
  return parent.status === "COMMITTED" &&
    parent.children.length > 0 &&
    parent.children.every((child) => child.hasCommit);
}

export async function runAuthorizedCouncilImportTransaction<TTransaction, TAccess, TResult>(
  db: {
    $transaction: (
      operation: (transaction: TTransaction) => Promise<TResult>,
      options?: { isolationLevel?: "Serializable"; timeout?: number }
    ) => Promise<TResult>;
  },
  authorize: (transaction: TTransaction) => Promise<TAccess | null>,
  operation: (transaction: TTransaction, access: TAccess) => Promise<TResult>,
  deniedResult: TResult,
  options?: { isolationLevel?: "Serializable"; timeout?: number }
): Promise<TResult> {
  return db.$transaction(async (transaction) => {
    const access = await authorize(transaction);
    if (!access) return deniedResult;
    return operation(transaction, access);
  }, options);
}
