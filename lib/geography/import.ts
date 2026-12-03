export const GEOGRAPHY_IMPORT_HEADERS = [
  "school_code", "school_name", "source_version", "valid_from", "valid_to",
  "region_code", "region_name", "county_code", "county_name",
  "subcounty_code", "subcounty_name", "zone_code", "zone_name",
  "cluster_code", "cluster_name"
] as const;

const REQUIRED_HEADERS = GEOGRAPHY_IMPORT_HEADERS.filter((header) => header !== "school_name" && header !== "valid_to");
const MAX_IMPORT_BYTES = 2 * 1024 * 1024;
const MAX_IMPORT_ROWS = 5000;

export type GeographyImportRow = {
  rowNumber: number;
  schoolCode: string;
  schoolCodeRaw: string;
  schoolName: string;
  sourceVersion: string;
  validFrom: string;
  validTo: string | null;
  levels: {
    REGION: { code: string; name: string };
    COUNTY: { code: string; name: string };
    SUBCOUNTY: { code: string; name: string };
    ZONE: { code: string; name: string };
    CLUSTER: { code: string; name: string };
  };
};

export type GeographyImportIssue = { rowNumber: number | null; code: string; message: string };
export type GeographyCsvParseResult = { rows: GeographyImportRow[]; issues: GeographyImportIssue[] };

function normalizeCode(value: string): string {
  return value.trim().replace(/\\s+/g, "").toUpperCase();
}

function normalizeName(value: string): string {
  return value.trim().replace(/\\s+/g, " ");
}

function parseRecords(input: string): { records: string[][]; error: string | null } {
  const records: string[][] = [];
  let record: string[] = [];
  let field = "";
  let quoted = false;
  let closedQuote = false;
  const source = input.replace(/^\\uFEFF/, "");

  for (let index = 0; index < source.length; index += 1) {
    const character = source[index];
    if (quoted) {
      if (character === '"' && source[index + 1] === '"') {
        field += '"';
        index += 1;
      } else if (character === '"') {
        quoted = false;
        closedQuote = true;
      } else {
        field += character;
      }
      continue;
    }

    if (closedQuote && character !== "," && character !== "\\r" && character !== "\\n" && character !== " " && character !== "\\t") {
      return { records: [], error: "Unexpected characters after a quoted CSV field." };
    }
    if (character === '"' && field.length === 0 && !closedQuote) {
      quoted = true;
    } else if (character === ",") {
      record.push(field);
      field = "";
      closedQuote = false;
    } else if (character === "\\n" || character === "\\r") {
      if (character === "\\r" && source[index + 1] === "\\n") index += 1;
      record.push(field);
      if (record.some((value) => value.trim() !== "")) records.push(record);
      record = [];
      field = "";
      closedQuote = false;
      if (records.length > MAX_IMPORT_ROWS + 1) return { records: [], error: "The CSV exceeds the 5,000-row import limit." };
    } else {
      if (closedQuote && (character === " " || character === "\\t")) continue;
      if (character === '"') return { records: [], error: "A quote appears inside an unquoted CSV field." };
      field += character;
    }
  }

  if (quoted) return { records: [], error: "The CSV contains an unclosed quoted field." };
  record.push(field);
  if (record.some((value) => value.trim() !== "")) records.push(record);
  if (records.length < 2) return { records, error: "The CSV must contain a header and at least one school row." };
  if (records.length - 1 > MAX_IMPORT_ROWS) return { records: [], error: "The CSV exceeds the 5,000-row import limit." };
  return { records, error: null };
}

function parseDate(value: string): string | null {
  if (!/^\\d{4}-\\d{2}-\\d{2}$/.test(value)) return null;
  const date = new Date(value + "T00:00:00.000Z");
  return Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== value ? null : value;
}

export function parseGeographyCsv(input: string): GeographyCsvParseResult {
  if (input.length > MAX_IMPORT_BYTES) {
    return { rows: [], issues: [{ rowNumber: null, code: "FILE_TOO_LARGE", message: "The CSV exceeds the 2 MiB limit." }] };
  }
  const parsed = parseRecords(input);
  if (parsed.error) return { rows: [], issues: [{ rowNumber: null, code: "INVALID_CSV", message: parsed.error }] };

  const headers = parsed.records[0].map((header) => header.trim().toLowerCase());
  const headerIssues: GeographyImportIssue[] = [];
  const seenHeaders = new Set<string>();
  headers.forEach((header) => {
    if (seenHeaders.has(header)) headerIssues.push({ rowNumber: 1, code: "DUPLICATE_HEADER", message: "Duplicate CSV column: " + header });
    seenHeaders.add(header);
  });
  for (const header of REQUIRED_HEADERS) {
    if (!seenHeaders.has(header)) headerIssues.push({ rowNumber: 1, code: "MISSING_HEADER", message: "Required CSV column is missing: " + header });
  }
  if (headerIssues.length) return { rows: [], issues: headerIssues };

  const index = new Map(headers.map((header, position) => [header, position]));
  const value = (cells: string[], header: string) => cells[index.get(header) ?? -1]?.trim() ?? "";
  const rows: GeographyImportRow[] = [];
  const issues: GeographyImportIssue[] = [];
  const schoolRows = new Set<string>();
  const sourceVersions = new Set<string>();

  for (let position = 1; position < parsed.records.length; position += 1) {
    const cells = parsed.records[position];
    const rowNumber = position + 1;
    if (cells.length !== headers.length) {
      issues.push({ rowNumber, code: "COLUMN_COUNT", message: "This row has " + cells.length + " columns; the header has " + headers.length + "." });
      continue;
    }
    const schoolCodeRaw = value(cells, "school_code");
    const schoolCode = normalizeCode(schoolCodeRaw);
    const schoolName = normalizeName(value(cells, "school_name"));
    const sourceVersion = normalizeName(value(cells, "source_version"));
    const validFrom = parseDate(value(cells, "valid_from"));
    const validToRaw = value(cells, "valid_to");
    const validTo = validToRaw ? parseDate(validToRaw) : null;
    if (!schoolCode || schoolCode.length > 64) issues.push({ rowNumber, code: "SCHOOL_CODE", message: "A school code of 1–64 characters is required." });
    if (schoolCode && schoolRows.has(schoolCode)) issues.push({ rowNumber, code: "DUPLICATE_SCHOOL", message: "School code " + schoolCode + " appears more than once in this file." });
    schoolRows.add(schoolCode);
    if (!sourceVersion || sourceVersion.length > 64) issues.push({ rowNumber, code: "SOURCE_VERSION", message: "A source version of 1–64 characters is required." });
    sourceVersions.add(sourceVersion);
    if (!validFrom) issues.push({ rowNumber, code: "VALID_FROM", message: "valid_from must be a real date in YYYY-MM-DD format." });
    if (validToRaw && !validTo) issues.push({ rowNumber, code: "VALID_TO", message: "valid_to must be blank or a real date in YYYY-MM-DD format." });
    if (validFrom && validTo && validTo <= validFrom) issues.push({ rowNumber, code: "DATE_RANGE", message: "valid_to must be later than valid_from; the end date is exclusive." });

    const levels = {} as GeographyImportRow["levels"];
    for (const [level, prefix] of [
      ["REGION", "region"], ["COUNTY", "county"], ["SUBCOUNTY", "subcounty"], ["ZONE", "zone"], ["CLUSTER", "cluster"]
    ] as const) {
      const code = normalizeCode(value(cells, prefix + "_code"));
      const name = normalizeName(value(cells, prefix + "_name"));
      if (!code || code.length > 64) issues.push({ rowNumber, code: "GEOGRAPHY_CODE", message: prefix + "_code is required and must be at most 64 characters." });
      if (!name || name.length > 120) issues.push({ rowNumber, code: "GEOGRAPHY_NAME", message: prefix + "_name is required and must be at most 120 characters." });
      levels[level] = { code, name };
    }

    if (schoolCode && sourceVersion && validFrom) {
      rows.push({ rowNumber, schoolCode, schoolCodeRaw, schoolName, sourceVersion, validFrom, validTo, levels });
    }
  }

  if (sourceVersions.size > 1) issues.push({ rowNumber: null, code: "MIXED_SOURCE_VERSION", message: "Use exactly one source_version per import file." });
  if (issues.length) return { rows, issues: issues.slice(0, 100) };
  return { rows, issues: [] };
}

export function getGeographyCsvPreview(rows: GeographyImportRow[]) {
  const schoolCount = new Set(rows.map((row) => row.schoolCode)).size;
  const nodeCounts = {
    REGION: new Set(rows.map((row) => rows[0].sourceVersion + ":" + row.levels.REGION.code)).size,
    COUNTY: new Set(rows.map((row) => rows[0].sourceVersion + ":" + row.levels.COUNTY.code)).size,
    SUBCOUNTY: new Set(rows.map((row) => rows[0].sourceVersion + ":" + row.levels.SUBCOUNTY.code)).size,
    ZONE: new Set(rows.map((row) => rows[0].sourceVersion + ":" + row.levels.ZONE.code)).size,
    CLUSTER: new Set(rows.map((row) => rows[0].sourceVersion + ":" + row.levels.CLUSTER.code)).size
  };
  return { schoolCount, rowCount: rows.length, sourceVersion: rows[0]?.sourceVersion ?? "", nodeCounts };
}
