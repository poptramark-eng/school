import { unzipSync } from "fflate";

export const XLSX_LIMITS = {
  compressedBytes: 8 * 1024 * 1024,
  uncompressedBytes: 32 * 1024 * 1024,
  entries: 1_000,
  sheets: 50,
  rowsPerSheet: 10_000,
  cellsPerWorkbook: 100_000,
  columnsPerRow: 200
} as const;

export type WorkbookCell = {
  reference: string;
  type: "text" | "number" | "boolean" | "error" | "formula" | "blank";
  rawText: string | null;
  formulaText: string | null;
  cachedValueText: string | null;
};

export type WorkbookRow = { rowNumber: number; cells: WorkbookCell[] };
export type WorkbookSheet = {
  name: string;
  index: number;
  hidden: boolean;
  rows: WorkbookRow[];
};
export type ParsedWorkbook = { sheets: WorkbookSheet[] };

export class WorkbookParseError extends Error {
  public readonly code: string;

  constructor(code: string, message: string) {
    super(message);
    this.code = code;
    this.name = "WorkbookParseError";
  }
}

function assertArchiveBounds(bytes: Uint8Array): void {
  if (bytes.byteLength < 22 || bytes.byteLength > XLSX_LIMITS.compressedBytes) {
    throw new WorkbookParseError("FILE_SIZE", "The workbook is empty or exceeds the 8 MiB upload limit.");
  }
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const min = Math.max(0, bytes.byteLength - 65_557);
  let endOffset = -1;
  for (let i = bytes.byteLength - 22; i >= min; i--) {
    if (view.getUint32(i, true) === 0x06054b50) { endOffset = i; break; }
  }
  if (endOffset < 0) throw new WorkbookParseError("INVALID_ZIP", "The file is not a valid XLSX archive.");
  const diskEntries = view.getUint16(endOffset + 8, true);
  const totalEntries = view.getUint16(endOffset + 10, true);
  const centralSize = view.getUint32(endOffset + 12, true);
  const centralOffset = view.getUint32(endOffset + 16, true);
  if (diskEntries !== totalEntries || totalEntries < 1 || totalEntries > XLSX_LIMITS.entries ||
      centralOffset + centralSize > endOffset) {
    throw new WorkbookParseError("ARCHIVE_LIMIT", "The workbook archive structure is invalid or exceeds its entry limit.");
  }

  let cursor = centralOffset;
  let expandedTotal = 0;
  const decoder = new TextDecoder();
  for (let index = 0; index < totalEntries; index++) {
    if (cursor + 46 > bytes.byteLength || view.getUint32(cursor, true) !== 0x02014b50) {
      throw new WorkbookParseError("INVALID_ZIP", "The workbook contains an invalid ZIP directory.");
    }
    const flags = view.getUint16(cursor + 8, true);
    const method = view.getUint16(cursor + 10, true);
    const compressed = view.getUint32(cursor + 20, true);
    const expanded = view.getUint32(cursor + 24, true);
    const nameLength = view.getUint16(cursor + 28, true);
    const extraLength = view.getUint16(cursor + 30, true);
    const commentLength = view.getUint16(cursor + 32, true);
    const nameStart = cursor + 46;
    const next = nameStart + nameLength + extraLength + commentLength;
    if (next > centralOffset + centralSize || compressed > bytes.byteLength || (flags & 1) !== 0 || ![0, 8].includes(method)) {
      throw new WorkbookParseError("UNSUPPORTED_ARCHIVE", "The workbook uses unsupported or encrypted ZIP features.");
    }
    const name = decoder.decode(bytes.subarray(nameStart, nameStart + nameLength)).replaceAll("\\", "/");
    if (name.startsWith("/") || name.split("/").includes("..")) {
      throw new WorkbookParseError("INVALID_PATH", "The workbook contains an unsafe archive path.");
    }
    if (/vbaProject\.bin$/i.test(name) || /xl\/externalLinks\//i.test(name)) {
      throw new WorkbookParseError("MACRO_OR_EXTERNAL_LINK", "Macro-enabled workbooks and external workbook links are not supported.");
    }
    expandedTotal += expanded;
    if (expanded > XLSX_LIMITS.uncompressedBytes || expandedTotal > XLSX_LIMITS.uncompressedBytes) {
      throw new WorkbookParseError("ARCHIVE_LIMIT", "The workbook expands beyond the 32 MiB processing limit.");
    }
    cursor = next;
  }
  if (cursor !== centralOffset + centralSize) {
    throw new WorkbookParseError("INVALID_ZIP", "The workbook ZIP directory is inconsistent.");
  }
}

function decodeXml(value: string): string {
  return value.replace(/&#x([0-9a-f]+);/gi, (_, hex: string) => String.fromCodePoint(parseInt(hex, 16)))
    .replace(/&#(\d+);/g, (_, decimal: string) => String.fromCodePoint(Number(decimal)))
    .replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'").replace(/&amp;/g, "&");
}

function attributes(source: string): Record<string, string> {
  const result: Record<string, string> = {};
  for (const match of source.matchAll(/([\w:.-]+)\s*=\s*("[^"]*"|'[^']*')/g)) {
    result[match[1]] = decodeXml(match[2].slice(1, -1));
  }
  return result;
}

function textContent(source: string): string {
  return [...source.matchAll(/<t(?:\s[^>]*)?>([\s\S]*?)<\/t>/g)]
    .map((match) => decodeXml(match[1].replace(/<[^>]+>/g, ""))).join("");
}

function resolveSheetPath(target: string): string {
  const parts: string[] = [];
  const path = target.startsWith("/") ? target.slice(1) : "xl/" + target;
  for (const part of path.split("/")) {
    if (!part || part === ".") continue;
    if (part === "..") parts.pop();
    else parts.push(part);
  }
  return parts.join("/");
}

function requiredText(files: Record<string, Uint8Array>, path: string): string {
  const file = files[path];
  if (!file) throw new WorkbookParseError("MISSING_PART", "The workbook is missing a required OOXML component.");
  return new TextDecoder().decode(file);
}

export function parseXlsxWorkbook(input: Uint8Array): ParsedWorkbook {
  assertArchiveBounds(input);
  let files: Record<string, Uint8Array>;
  try {
    files = unzipSync(input);
  } catch {
    throw new WorkbookParseError("INVALID_ZIP", "The workbook archive could not be read.");
  }

  const workbookXml = requiredText(files, "xl/workbook.xml");
  const relationshipsXml = requiredText(files, "xl/_rels/workbook.xml.rels");
  if (/TargetMode\s*=\s*["']External["']/i.test(relationshipsXml)) {
    throw new WorkbookParseError("EXTERNAL_RELATIONSHIP", "External workbook relationships are not supported.");
  }

  const relationships = new Map<string, string>();
  for (const match of relationshipsXml.matchAll(/<Relationship\b([^>]*?)\/?\s*>/g)) {
    const attrs = attributes(match[1]);
    if (attrs.Id && attrs.Target) relationships.set(attrs.Id, resolveSheetPath(attrs.Target));
  }

  const sharedStrings: string[] = [];
  if (files["xl/sharedStrings.xml"]) {
    const xml = new TextDecoder().decode(files["xl/sharedStrings.xml"]);
    for (const match of xml.matchAll(/<si(?:\s[^>]*)?>([\s\S]*?)<\/si>/g)) sharedStrings.push(textContent(match[1]));
  }

  const sheetDefinitions = [...workbookXml.matchAll(/<sheet\b([^>]*?)\/?\s*>/g)].map((match) => attributes(match[1]));
  if (!sheetDefinitions.length || sheetDefinitions.length > XLSX_LIMITS.sheets) {
    throw new WorkbookParseError("SHEET_LIMIT", "The workbook must contain between 1 and 50 worksheets.");
  }

  let workbookCellCount = 0;
  const sheets: WorkbookSheet[] = sheetDefinitions.map((definition, index) => {
    const path = relationships.get(definition["r:id"] ?? "");
    if (!path) throw new WorkbookParseError("MISSING_SHEET", "A worksheet relationship could not be resolved.");
    const sheetXml = requiredText(files, path);
    const rows: WorkbookRow[] = [];
    for (const rowMatch of sheetXml.matchAll(/<row\b([^>]*?)>([\s\S]*?)<\/row>/g)) {
      const rowAttrs = attributes(rowMatch[1]);
      const rowNumber = Number(rowAttrs.r);
      if (!Number.isSafeInteger(rowNumber) || rowNumber < 1) continue;
      if (rows.length >= XLSX_LIMITS.rowsPerSheet) throw new WorkbookParseError("ROW_LIMIT", "A worksheet exceeds the 10,000 row processing limit.");
      const cells: WorkbookCell[] = [];
      for (const cellMatch of rowMatch[2].matchAll(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
        workbookCellCount++;
        if (workbookCellCount > XLSX_LIMITS.cellsPerWorkbook) throw new WorkbookParseError("CELL_LIMIT", "The workbook exceeds the 100,000 cell processing limit.");
        const cellAttrs = attributes(cellMatch[1]);
        const reference = cellAttrs.r ?? "";
        const column = reference.match(/^[A-Z]+/i)?.[0] ?? "";
        let columnNumber = 0;
        for (const char of column.toUpperCase()) columnNumber = columnNumber * 26 + char.charCodeAt(0) - 64;
        if (!reference || columnNumber > XLSX_LIMITS.columnsPerRow) throw new WorkbookParseError("COLUMN_LIMIT", "A worksheet exceeds the 200 column processing limit.");
        const body = cellMatch[2] ?? "";
        const formula = body.match(/<f(?:\s[^>]*)?>([\s\S]*?)<\/f>/)?.[1];
        const cached = body.match(/<v(?:\s[^>]*)?>([\s\S]*?)<\/v>/)?.[1];
        const type = cellAttrs.t ?? "n";
        let rawText: string | null = cached === undefined ? null : decodeXml(cached);
        let cellType: WorkbookCell["type"] = "number";
        if (type === "s") {
          const shared = rawText === null ? undefined : sharedStrings[Number(rawText)];
          rawText = shared ?? null;
          cellType = "text";
        } else if (type === "inlineStr") {
          rawText = textContent(body);
          cellType = "text";
        } else if (type === "str") {
          rawText = rawText === null ? null : decodeXml(rawText);
          cellType = formula ? "formula" : "text";
        } else if (type === "b") {
          cellType = "boolean";
          rawText = rawText === "1" ? "true" : rawText === "0" ? "false" : rawText;
        } else if (type === "e") {
          cellType = "error";
        } else if (formula) {
          cellType = "formula";
        } else if (rawText === null || rawText === "") {
          cellType = "blank";
        }
        cells.push({
          reference,
          type: cellType,
          rawText,
          formulaText: formula === undefined ? null : decodeXml(formula),
          cachedValueText: cached === undefined ? null : decodeXml(cached)
        });
      }
      rows.push({ rowNumber, cells });
    }
    return { name: definition.name ?? "Sheet " + (index + 1), index, hidden: definition.state === "hidden" || definition.state === "veryHidden", rows };
  });

  return { sheets };
}
