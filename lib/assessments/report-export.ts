import { strToU8, zipSync } from "fflate";
import { buildLearningAreaRankings } from "../modules/reporting-publication/index.ts";

export type ReportExportArea = {
  id: string;
  code: string;
  name: string;
  required: boolean;
  markState: string;
  numericMark: string | null;
};

export type ReportExportCandidate = {
  candidateNumber: string | null;
  learnerName: string;
  schoolName: string;
  gradeLabel: string;
  total: string | null;
  partialRecordedTotal: string | null;
  average: string | null;
  analyticsAverage?: string | null;
  analyticsRank?: number | null;
  completenessState: string;
  rank: number | null;
  learningAreas: ReportExportArea[];
};

export type ReportExportAggregate = {
  groupingKey: Record<string, unknown>;
  measureCode: string;
  denominator: number | null;
  value: string | null;
};

export type ReportExportInput = {
  title: string;
  periodLabel: string;
  gradeLabel: string;
  snapshotHash: string;
  generatedAt: Date;
  narrative: string;
  candidates: ReportExportCandidate[];
  aggregates: ReportExportAggregate[];
};

function xmlEscape(value: unknown): string {
  return String(value ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;")
    .replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&apos;");
}

function columnName(value: number): string {
  let number = value;
  let result = "";
  while (number > 0) {
    const remainder = (number - 1) % 26;
    result = String.fromCharCode(65 + remainder) + result;
    number = Math.floor((number - 1) / 26);
  }
  return result;
}

function worksheetXml(rows: unknown[][]): string {
  const body = rows.map((row, rowIndex) => {
    const cells = row.map((value, columnIndex) => {
      const reference = columnName(columnIndex + 1) + (rowIndex + 1);
      if (typeof value === "number" && Number.isFinite(value)) return `<c r="${reference}"><v>${value}</v></c>`;
      return `<c r="${reference}" t="inlineStr"><is><t xml:space="preserve">${xmlEscape(value)}</t></is></c>`;
    }).join("");
    return `<row r="${rowIndex + 1}">${cells}</row>`;
  }).join("");
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>${body}</sheetData></worksheet>`;
}

function numericCell(value: string | null): number | string {
  if (value === null || value === "") return "";
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : value;
}

function areaScore(area: ReportExportArea | undefined): number | string {
  if (!area) return "";
  if (area.markState === "RECORDED" && area.numericMark !== null) return numericCell(area.numericMark);
  if (area.markState === "EXEMPT") return "EX";
  if (area.markState === "NOT_ASSESSED") return "N/A";
  if (area.markState === "MISSING") return "M";
  if (area.markState === "INVALID") return "INV";
  return "—";
}

function aggregateValue(input: ReportExportInput, scope: string, measureCode: string, areaId?: string): string {
  return input.aggregates.find((item) => item.groupingKey.scope === scope &&
    item.measureCode === measureCode && (areaId === undefined || item.groupingKey.areaId === areaId))?.value ?? "—";
}

function candidateTotal(candidate: ReportExportCandidate): number | string {
  if (candidate.total !== null) return numericCell(candidate.total);
  return candidate.partialRecordedTotal !== null ? "Partial: " + candidate.partialRecordedTotal : "";
}

function analyticsTopPerformerCandidates(input: ReportExportInput): ReportExportCandidate[] {
  const ranked = input.candidates.filter((candidate) =>
    candidate.analyticsAverage !== null && candidate.analyticsAverage !== undefined &&
    Number.isFinite(Number(candidate.analyticsAverage)) &&
    candidate.analyticsRank !== null && candidate.analyticsRank !== undefined &&
    Number.isSafeInteger(candidate.analyticsRank) && candidate.analyticsRank > 0
  ).sort((a, b) =>
    (a.analyticsRank ?? Number.MAX_SAFE_INTEGER) - (b.analyticsRank ?? Number.MAX_SAFE_INTEGER) ||
    Number(b.analyticsAverage) - Number(a.analyticsAverage) ||
    a.learnerName.localeCompare(b.learnerName, "en", { sensitivity: "base" })
  );
  const cutoffRank = ranked[Math.min(10, ranked.length) - 1]?.analyticsRank;
  return cutoffRank === undefined || cutoffRank === null ? [] : ranked.filter((candidate) => (candidate.analyticsRank ?? Number.MAX_SAFE_INTEGER) <= cutoffRank);
}

function analyticsTopPerformerRows(input: ReportExportInput): unknown[][] {
  return [
    ["Rank", "Candidate no.", "Learner", "School", "Analytical average"],
    ...analyticsTopPerformerCandidates(input).map((candidate) => [
      candidate.analyticsRank ?? "",
      candidate.candidateNumber ?? "",
      candidate.learnerName,
      candidate.schoolName,
      numericCell(candidate.analyticsAverage ?? null)
    ])
  ];
}

function learningAreaTopPerformerRows(input: ReportExportInput): unknown[][] {
  const rankings = buildLearningAreaRankings(input.candidates.map((candidate) => ({
    candidateId: candidate.candidateNumber ?? candidate.learnerName,
    candidateNumber: candidate.candidateNumber,
    learnerName: candidate.learnerName,
    schoolName: candidate.schoolName,
    areas: candidate.learningAreas.map((area) => ({
      id: area.id, code: area.code, name: area.name, markState: area.markState,
      numericMark: area.numericMark === null ? null : Number(area.numericMark)
    }))
  })));
  const rows: unknown[][] = [["Learning area", "Rank", "Candidate no.", "Learner", "School", "Mark"]];
  for (const ranking of rankings) {
    const cutoffRank = ranking.entries[Math.min(5, ranking.entries.length) - 1]?.rank;
    if (cutoffRank === undefined) continue;
    for (const entry of ranking.entries.filter((item) => item.rank <= cutoffRank)) {
      rows.push([ranking.name + " (" + ranking.code + ")", entry.rank, entry.candidateNumber ?? "",
        entry.learnerName, entry.schoolName ?? "", entry.score]);
    }
  }
  return rows;
}

function learningAreaTopPerformerSections(input: ReportExportInput): string {
  const rankings = buildLearningAreaRankings(input.candidates.map((candidate) => ({
    candidateId: candidate.candidateNumber ?? candidate.learnerName,
    candidateNumber: candidate.candidateNumber,
    learnerName: candidate.learnerName,
    schoolName: candidate.schoolName,
    areas: candidate.learningAreas.map((area) => ({
      id: area.id, code: area.code, name: area.name, markState: area.markState,
      numericMark: area.numericMark === null ? null : Number(area.numericMark)
    }))
  })));
  return rankings.map((ranking) => {
    const cutoffRank = ranking.entries[Math.min(5, ranking.entries.length) - 1]?.rank;
    const entries = cutoffRank === undefined ? [] : ranking.entries.filter((item) => item.rank <= cutoffRank);
    const rows: unknown[][] = [["Rank", "Candidate no.", "Learner", "School", "Mark"],
      ...entries.map((entry) => [entry.rank, entry.candidateNumber ?? "", entry.learnerName, entry.schoolName ?? "", entry.score])];
    return wordParagraph(ranking.name + " (" + ranking.code + ")", { bold: true, size: 17, after: 60 }) + wordTable(rows, true);
  }).join("");
}

function aggregateGroupLabel(key: Record<string, unknown>): string {
  const fields = ["gradeLabel", "schoolName", "areaName", "zoneName", "clusterName", "geographyName", "geographyStatus"];
  const values = fields.map((field) => key[field]).filter((value) => typeof value === "string" && value.length > 0);
  return values.length ? values.join(" / ") : String(key.scope ?? "Grade");
}

export function buildReportWorkbook(input: ReportExportInput): Uint8Array {
  const areaColumns = input.candidates[0]?.learningAreas ?? [];
  const candidateRows: unknown[][] = [
    ["Candidate no.", "Learner", "School", ...areaColumns.map((area) => area.code.slice(0, 3).toUpperCase()),
      "Total", "Average", "Analytical average", "Analytical rank", "Rank", "Completeness"]
  ];
  for (const candidate of input.candidates) {
    candidateRows.push([
      candidate.candidateNumber ?? "",
      candidate.learnerName,
      candidate.schoolName,
      ...areaColumns.map((column) => areaScore(candidate.learningAreas.find((area) => area.id === column.id))),
      candidateTotal(candidate),
      numericCell(candidate.average),
      numericCell(candidate.analyticsAverage ?? null),
      candidate.analyticsRank ?? "", candidate.rank ?? "",
      candidate.completenessState
    ]);
  }
  const areaAnalysis = input.aggregates
    .filter((item) => item.groupingKey.scope === "LEARNING_AREA" && item.measureCode === "learning_area_mean")
    .map((item) => {
      const id = String(item.groupingKey.areaId ?? "");
      return [
        String(item.groupingKey.areaName ?? item.groupingKey.areaCode ?? ""),
        item.value ?? "",
        aggregateValue(input, "LEARNING_AREA", "recorded_count", id),
        aggregateValue(input, "LEARNING_AREA", "exempt_count", id),
        aggregateValue(input, "LEARNING_AREA", "not_assessed_count", id),
        aggregateValue(input, "LEARNING_AREA", "missing_count", id),
        aggregateValue(input, "LEARNING_AREA", "invalid_count", id)
      ];
    });
  const summaryRows: unknown[][] = [
    ["Assessment", input.title], ["Period", input.periodLabel], ["Grade", input.gradeLabel],
    ["Candidates", input.candidates.length],
    ["Complete candidates", aggregateValue(input, "GRADE", "complete_candidate_count")],
    ["Incomplete candidates", aggregateValue(input, "GRADE", "incomplete_candidate_count")],
    ["Rank eligible", aggregateValue(input, "GRADE", "rank_eligible_count")],
    ["Mean total", aggregateValue(input, "GRADE", "total_mean")],
    ["Eligible for analytical average", aggregateValue(input, "ANALYTICS_GRADE", "analytics_eligible_candidate_count")],
    ["Not eligible for analytical average", aggregateValue(input, "ANALYTICS_GRADE", "analytics_incomplete_candidate_count")],
    ["Mean candidate average", aggregateValue(input, "ANALYTICS_GRADE", "candidate_average_mean")],
    ["Median candidate average", aggregateValue(input, "ANALYTICS_GRADE", "candidate_average_median")],
    ["Candidate average population SD", aggregateValue(input, "ANALYTICS_GRADE", "candidate_average_population_sd")],
    ["Highest candidate average", aggregateValue(input, "ANALYTICS_GRADE", "candidate_average_highest")],
    ["Lowest candidate average", aggregateValue(input, "ANALYTICS_GRADE", "candidate_average_lowest")],
    ["Snapshot SHA-256", input.snapshotHash], ["Generated at", input.generatedAt.toISOString()],
    ["Narrative", input.narrative], [],
    ["Learning area", "Mean", "Recorded", "Exempt", "Not assessed", "Missing", "Invalid"],
    ...areaAnalysis,
    [],
    ["All grade-scoped measures"],
    ["Scope", "Group", "Measure", "Denominator", "Value"],
    ...input.aggregates.map((item) => [
      String(item.groupingKey.scope ?? ""),
      aggregateGroupLabel(item.groupingKey),
      item.measureCode,
      item.denominator ?? "",
      numericCell(item.value)
    ])
  ];
  const topRows = analyticsTopPerformerRows(input);
  const areaTopRows = learningAreaTopPerformerRows(input);
  const files: Record<string, Uint8Array> = {
    "[Content_Types].xml": strToU8('<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/worksheets/sheet2.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/worksheets/sheet3.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/worksheets/sheet4.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/></Types>'),
    "_rels/.rels": strToU8('<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>'),
    "xl/workbook.xml": strToU8('<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="Candidate Results" sheetId="1" r:id="rId1"/><sheet name="Grade Analysis" sheetId="2" r:id="rId2"/><sheet name="Top Performers" sheetId="3" r:id="rId3"/><sheet name="Area Top Performers" sheetId="4" r:id="rId4"/></sheets></workbook>'),
    "xl/_rels/workbook.xml.rels": strToU8('<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet2.xml"/><Relationship Id="rId3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet3.xml"/><Relationship Id="rId4" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet4.xml"/></Relationships>'),
    "xl/worksheets/sheet1.xml": strToU8(worksheetXml(candidateRows)),
    "xl/worksheets/sheet2.xml": strToU8(worksheetXml(summaryRows)),
    "xl/worksheets/sheet3.xml": strToU8(worksheetXml(topRows)),
    "xl/worksheets/sheet4.xml": strToU8(worksheetXml(areaTopRows))
  };
  return zipSync(files, { level: 6 });
}


function wordEscape(value: unknown): string {
  return String(value ?? "")
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, "")
    .replace(/&/g, "&amp;").replace(/</g, "&lt;")
    .replace(/>/g, "&gt;").replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

function wordRun(value: unknown, options: { bold?: boolean; size?: number; color?: string } = {}): string {
  const properties = [
    options.bold ? "<w:b/>" : "",
    options.size ? '<w:sz w:val="' + options.size + '"/>' : "",
    options.color ? '<w:color w:val="' + options.color + '"/>' : ""
  ].join("");
  return "<w:r><w:rPr>" + properties + "</w:rPr><w:t xml:space=\"preserve\">" + wordEscape(value) + "</w:t></w:r>";
}

function wordParagraph(value: unknown, options: { style?: string; bold?: boolean; size?: number; color?: string; after?: number } = {}): string {
  const paragraphProperties = [
    options.style ? '<w:pStyle w:val="' + options.style + '"/>' : "",
    options.after !== undefined ? '<w:spacing w:after="' + options.after + '"/>' : ""
  ].join("");
  return "<w:p><w:pPr>" + paragraphProperties + "</w:pPr>" + wordRun(value, options) + "</w:p>";
}

function wordTable(rows: unknown[][], header = true): string {
  if (!rows.length) return "";
  const columnCount = Math.max(1, ...rows.map((row) => row.length));
  const cellWidth = Math.floor(15000 / columnCount);
  const borders = "<w:tblBorders>" +
    '<w:top w:val="single" w:sz="4" w:color="CBD5E1"/>' +
    '<w:left w:val="single" w:sz="4" w:color="CBD5E1"/>' +
    '<w:bottom w:val="single" w:sz="4" w:color="CBD5E1"/>' +
    '<w:right w:val="single" w:sz="4" w:color="CBD5E1"/>' +
    '<w:insideH w:val="single" w:sz="4" w:color="E2E8F0"/>' +
    '<w:insideV w:val="single" w:sz="4" w:color="E2E8F0"/>' +
    "</w:tblBorders>";
  const grid = Array.from({ length: columnCount }, () => '<w:gridCol w:w="' + cellWidth + '"/>').join("");
  const body = rows.map((row, rowIndex) => {
    const isHeader = header && rowIndex === 0;
    const cells = Array.from({ length: columnCount }, (_, columnIndex) => {
      const value = row[columnIndex] ?? "";
      const shade = isHeader ? '<w:shd w:fill="FFFFFF"/>' : "";
      const run = wordRun(value, { bold: isHeader, size: 16, color: isHeader ? "012650" : undefined });
      return '<w:tc><w:tcPr><w:tcW w:w="' + cellWidth + '" w:type="dxa"/>' + shade +
        '<w:tcMar><w:top w:w="70" w:type="dxa"/><w:left w:w="90" w:type="dxa"/><w:bottom w:w="70" w:type="dxa"/><w:right w:w="90" w:type="dxa"/></w:tcMar></w:tcPr>' +
        '<w:p><w:pPr><w:spacing w:after="0"/></w:pPr>' + run + "</w:p></w:tc>";
    }).join("");
    return "<w:tr>" + (isHeader ? "<w:trPr><w:tblHeader/></w:trPr>" : "") + cells + "</w:tr>";
  }).join("");
  return '<w:tbl><w:tblPr><w:tblW w:w="15000" w:type="dxa"/><w:tblLayout w:type="fixed"/>' + borders +
    "</w:tblPr><w:tblGrid>" + grid + "</w:tblGrid>" + body + "</w:tbl>";
}

export function buildReportWordDocument(input: ReportExportInput): Uint8Array {
  const areaColumns = input.candidates[0]?.learningAreas ?? [];
  const analysisRows: unknown[][] = [
    ["Grade", input.gradeLabel], ["Candidates", input.candidates.length],
    ["Complete candidates", aggregateValue(input, "GRADE", "complete_candidate_count")],
    ["Incomplete candidates", aggregateValue(input, "GRADE", "incomplete_candidate_count")],
    ["Rank eligible", aggregateValue(input, "GRADE", "rank_eligible_count")],
    ["Mean total", aggregateValue(input, "GRADE", "total_mean")],
    ["Eligible for analytical average", aggregateValue(input, "ANALYTICS_GRADE", "analytics_eligible_candidate_count")],
    ["Not eligible for analytical average", aggregateValue(input, "ANALYTICS_GRADE", "analytics_incomplete_candidate_count")],
    ["Mean candidate average", aggregateValue(input, "ANALYTICS_GRADE", "candidate_average_mean")],
    ["Median candidate average", aggregateValue(input, "ANALYTICS_GRADE", "candidate_average_median")],
    ["Candidate average population SD", aggregateValue(input, "ANALYTICS_GRADE", "candidate_average_population_sd")], [],
    ["Learning area", "Mean", "Recorded", "Exempt", "Not assessed", "Missing", "Invalid"],
    ...input.aggregates.filter((item) => item.groupingKey.scope === "LEARNING_AREA" && item.measureCode === "learning_area_mean")
      .map((item) => {
        const id = String(item.groupingKey.areaId ?? "");
        return [String(item.groupingKey.areaName ?? item.groupingKey.areaCode ?? ""), item.value ?? "",
          aggregateValue(input, "LEARNING_AREA", "recorded_count", id),
          aggregateValue(input, "LEARNING_AREA", "exempt_count", id),
          aggregateValue(input, "LEARNING_AREA", "not_assessed_count", id),
          aggregateValue(input, "LEARNING_AREA", "missing_count", id),
          aggregateValue(input, "LEARNING_AREA", "invalid_count", id)];
      })
  ];
  analysisRows.push(
    [],
    ["Scope", "Group", "Measure", "Denominator", "Value"],
    ...input.aggregates.map((item) => [
      String(item.groupingKey.scope ?? ""),
      aggregateGroupLabel(item.groupingKey),
      item.measureCode,
      item.denominator ?? "",
      item.value ?? ""
    ])
  );
  const candidateRows: unknown[][] = [
    ["Candidate no.", "Learner", "School", ...areaColumns.map((area) => area.code.slice(0, 3).toUpperCase()),
      "Total", "Average", "Analytical average", "Analytical rank", "Rank", "Completeness"]
  ];
  for (const candidate of input.candidates) {
    candidateRows.push([
      candidate.candidateNumber ?? "", candidate.learnerName, candidate.schoolName,
      ...areaColumns.map((column) => areaScore(candidate.learningAreas.find((area) => area.id === column.id))),
      candidate.total ?? (candidate.partialRecordedTotal ? "Partial: " + candidate.partialRecordedTotal : ""), candidate.average ?? "",
      candidate.analyticsAverage ?? "", candidate.analyticsRank ?? "", candidate.rank ?? "", candidate.completenessState
    ]);
  }
  const narrativeParagraphs = (input.narrative.trim() ? input.narrative : "No narrative supplied.")
    .split(/\r?\n/).map((line) => wordParagraph(line, { after: 120 })).join("");
  const documentBody = [
    wordParagraph("SOFTFLIX ASSESSMENT PLATFORM", { bold: true, size: 20, color: "01568D", after: 120 }),
    wordParagraph("COUNCIL ASSESSMENT REPORT", { bold: true, size: 32, color: "012650", after: 220 }),
    wordParagraph("Assessment: " + input.title, { bold: true, size: 22, after: 80 }),
    wordParagraph("Period: " + input.periodLabel, { size: 20, after: 80 }),
    wordParagraph("Grade: " + input.gradeLabel, { bold: true, size: 20, after: 80 }),
    wordParagraph("Candidates: " + input.candidates.length.toLocaleString("en-KE"), { size: 18, after: 80 }),
    wordParagraph("Generated: " + input.generatedAt.toISOString(), { size: 16, color: "64748B", after: 80 }),
    wordParagraph("Snapshot SHA-256: " + input.snapshotHash, { size: 14, color: "64748B", after: 240 }),
    wordParagraph("Report narrative", { bold: true, size: 26, color: "012650", after: 120 }),
    narrativeParagraphs,
    wordParagraph("Grade analysis · " + input.gradeLabel, { bold: true, size: 26, color: "012650", after: 120 }),
    wordTable(analysisRows, false),
    wordParagraph("Candidate results · " + input.gradeLabel, { bold: true, size: 26, color: "012650", after: 120 }),
    wordTable(candidateRows),
    wordParagraph("Overall top performers · analytical average", { bold: true, size: 26, color: "012650", after: 120 }),
    wordTable(analyticsTopPerformerRows(input)),
    wordParagraph("Learning-area top performers · Top 5 with ties", { bold: true, size: 26, color: "012650", after: 120 }),
    learningAreaTopPerformerSections(input),
    '<w:sectPr><w:pgSz w:w="16838" w:h="11906" w:orient="landscape"/><w:pgMar w:top="480" w:right="480" w:bottom="480" w:left="480" w:header="240" w:footer="240" w:gutter="0"/></w:sectPr>'
  ].join("");
  const documentXml = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">' +
    "<w:body>" + documentBody + "</w:body></w:document>";
  const files: Record<string, Uint8Array> = {
    "[Content_Types].xml": strToU8('<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
      '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">' +
      '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>' +
      '<Default Extension="xml" ContentType="application/xml"/>' +
      '<Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>' +
      '<Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/>' +
      "</Types>"),
    "_rels/.rels": strToU8('<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
      '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
      '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>' +
      '<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/>' +
      "</Relationships>"),
    "word/document.xml": strToU8(documentXml),
    "docProps/core.xml": strToU8('<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
      '<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance">' +
      "<dc:title>" + wordEscape(input.title + " — " + input.gradeLabel) + "</dc:title><dc:subject>Grade-specific council assessment report</dc:subject>" +
      "<dc:creator>Softflix Assessment Platform</dc:creator><dcterms:created xsi:type=\"dcterms:W3CDTF\">" +
      input.generatedAt.toISOString() + "</dcterms:created></cp:coreProperties>")
  };
  return zipSync(files, { level: 6 });
}


function ascii(value: string): string {
  return value.replace(/\r/g, "").replace(/\n/g, " ").replace(/[^\x20-\x7E]/g, "?");
}

function pdfEscape(value: string): string {
  return ascii(value).replace(/\\/g, "\\\\").replace(/\(/g, "\\(").replace(/\)/g, "\\)");
}

type PdfPage = { width: number; height: number; commands: string[] };

function pdfText(
  value: unknown, x: number, y: number, size: number, bold = false,
  align: "left" | "center" | "right" = "left", color: "red" | "white" | "muted" = "muted"
): string {
  const text = ascii(String(value ?? ""));
  const estimatedWidth = text.length * size * 0.49;
  const position = align === "center" ? x - estimatedWidth / 2 : align === "right" ? x - estimatedWidth : x;
  const colorCommand = color === "red" ? "0.56 0.11 0.17 rg " : color === "white" ? "1 1 1 rg " : "0.16 0.21 0.27 rg ";
  return "BT /" + (bold ? "F2" : "F1") + " " + size + " Tf " + colorCommand + "1 0 0 1 " +
    position.toFixed(2) + " " + y.toFixed(2) + " Tm (" + pdfEscape(text) + ") Tj ET";
}

function pdfCell(x: number, y: number, width: number, height: number, value: unknown, options: {
  size?: number; bold?: boolean; align?: "left" | "center" | "right"; padding?: number;
  fill?: "red" | "paleRed"; textColor?: "red" | "white" | "muted";
} = {}): string[] {
  const padding = options.padding ?? 3;
  const text = ascii(String(value ?? ""));
  const maxChars = Math.max(1, Math.floor((width - padding * 2) / ((options.size ?? 7) * 0.49)));
  const visible = text.length > maxChars ? text.slice(0, Math.max(1, maxChars - 1)) + "." : text;
  const textX = options.align === "center" ? x + width / 2 :
    options.align === "right" ? x + width - padding : x + padding;
  const align = options.align ?? "left";
  const fill = options.fill === "red"
    ? "0.56 0.11 0.17 rg " + x.toFixed(2) + " " + y.toFixed(2) + " " + width.toFixed(2) + " " + height.toFixed(2) + " re f"
    : options.fill === "paleRed"
      ? "0.97 0.92 0.93 rg " + x.toFixed(2) + " " + y.toFixed(2) + " " + width.toFixed(2) + " " + height.toFixed(2) + " re f"
      : "";
  return [
    fill,
    "0.35 w 0.62 G " + x.toFixed(2) + " " + y.toFixed(2) + " " + width.toFixed(2) + " " + height.toFixed(2) + " re S",
    pdfText(visible, textX, y + (height - (options.size ?? 7)) / 2 + 1.4, options.size ?? 7, options.bold ?? false, align, options.textColor ?? "muted")
  ].filter(Boolean);
}

function pdfMark(area: ReportExportArea | undefined): string {
  if (!area) return "—";
  if (area.markState === "RECORDED") return area.numericMark ?? "—";
  if (area.markState === "EXEMPT") return "EX";
  if (area.markState === "NOT_ASSESSED") return "N/A";
  return "—";
}

function buildPdfPages(inputs: ReportExportInput[]): PdfPage[] {
  const pages: PdfPage[] = [];
  for (const input of inputs) {
    const sortedCandidates = [...input.candidates].sort((a, b) =>
      (a.rank ?? Number.MAX_SAFE_INTEGER) - (b.rank ?? Number.MAX_SAFE_INTEGER) ||
      a.learnerName.localeCompare(b.learnerName, "en", { sensitivity: "base" })
    );
    const areas = sortedCandidates[0]?.learningAreas ?? [];
    const wide = areas.length > 12;
    const width = wide ? 1191 : 842;
    const height = wide ? 842 : 595;
    const margin = wide ? 30 : 24;
    const rowHeight = wide ? 16 : 13.5;
    const headerHeight = wide ? 25 : 22;
    const pageTop = height - (wide ? 38 : 32);
    const tableTop = height - (wide ? 140 : 122);
    const fixedWidths = [48, wide ? 220 : 176, wide ? 155 : 120, 48, 48, 48, 38, 38];
    const fixedTotal = fixedWidths.reduce((sum, value) => sum + value, 0);
    const available = width - margin * 2 - fixedTotal;
    const areaWidth = areas.length ? Math.max(22, Math.min(wide ? 52 : 46, available / areas.length)) : 0;
    const tableWidth = fixedTotal + areaWidth * areas.length;
    const tableLeft = (width - tableWidth) / 2;
    const columns: Array<{ label: string; width: number; kind: "text" | "number" }> = [
      { label: "CAND. NO.", width: fixedWidths[0], kind: "text" },
      { label: "LEARNER", width: fixedWidths[1], kind: "text" },
      { label: "SCHOOL", width: fixedWidths[2], kind: "text" },
      ...areas.map((area) => ({ label: area.code.trim().slice(0, 3).toUpperCase(), width: areaWidth, kind: "number" as const })),
      { label: "TOTAL", width: fixedWidths[3], kind: "number" },
      { label: "AVERAGE", width: fixedWidths[4], kind: "number" },
      { label: "ANALYTIC AVG.", width: fixedWidths[5], kind: "number" },
      { label: "ANALYTIC RANK", width: fixedWidths[6], kind: "number" },
      { label: "RANK", width: fixedWidths[7], kind: "number" }
    ];
    const availableRows = Math.max(1, Math.floor((tableTop - headerHeight - 40) / rowHeight));
    const candidatePageCount = Math.max(1, Math.ceil(sortedCandidates.length / availableRows));
    for (let pageIndex = 0; pageIndex < candidatePageCount; pageIndex++) {
      const commands: string[] = [];
      commands.push(pdfText("SOFTFLIX ASSESSMENT PLATFORM", width / 2, pageTop, wide ? 15 : 13, true, "center", "red"));
      commands.push(pdfText("LEARNER RESULTS", width / 2, pageTop - 20, wide ? 11 : 10, true, "center", "red"));
      commands.push(pdfText("Assessment: " + input.title + "    Period: " + input.periodLabel + "    Grade: " + input.gradeLabel,
        margin, pageTop - 40, wide ? 8.5 : 7.8, true, "left", "muted"));
      commands.push(pdfText("Prepared: " + input.generatedAt.toLocaleDateString("en-KE", { dateStyle: "medium", timeZone: "Africa/Nairobi" }) +
        "    Learning-area scores are shown as recorded.", margin, pageTop - 55, wide ? 7.4 : 6.8, false, "left", "muted"));
      let x = tableLeft;
      const headerY = tableTop - headerHeight;
      for (const column of columns) {
        commands.push(...pdfCell(x, headerY, column.width, headerHeight, column.label, {
          size: wide ? 7.4 : 6.8, bold: true, align: column.kind === "number" ? "center" : "left",
          padding: 3, fill: "red", textColor: "white"
        }));
        x += column.width;
      }
      const chunk = sortedCandidates.slice(pageIndex * availableRows, (pageIndex + 1) * availableRows);
      chunk.forEach((candidate, rowIndex) => {
        const y = headerY - (rowIndex + 1) * rowHeight;
        const values: string[] = [
          candidate.candidateNumber ?? "—", candidate.learnerName, candidate.schoolName,
          ...areas.map((area) => pdfMark(candidate.learningAreas.find((item) => item.id === area.id))),
          candidate.total ?? "—", candidate.average ?? "—", candidate.analyticsAverage ?? "—",
          candidate.analyticsRank === null || candidate.analyticsRank === undefined ? "—" : String(candidate.analyticsRank),
          candidate.rank === null ? "—" : String(candidate.rank)
        ];
        let cellX = tableLeft;
        values.forEach((value, index) => {
          const column = columns[index];
          commands.push(...pdfCell(cellX, y, column.width, rowHeight, value, {
            size: wide ? 7.2 : 6.5, align: index >= 3 ? "right" : "left", padding: index >= 3 ? 3 : 4,
            fill: index >= 3 + areas.length ? "paleRed" : undefined
          }));
          cellX += column.width;
        });
      });
      commands.push(pdfText("EX = exempt    N/A = not assessed    — = no recorded score", margin, 31, 6.3, false, "left", "muted"));
      commands.push(pdfText(input.gradeLabel + "  ·  Page " + (pageIndex + 1) + " of " + candidatePageCount,
        width - margin, 20, 6.4, false, "right", "muted"));
      pages.push({ width, height, commands });
    }

    const rankings = buildLearningAreaRankings(sortedCandidates.map((candidate) => ({
      candidateId: candidate.candidateNumber ?? candidate.learnerName,
      candidateNumber: candidate.candidateNumber,
      learnerName: candidate.learnerName,
      schoolName: candidate.schoolName,
      areas: candidate.learningAreas.map((area) => ({
        id: area.id, code: area.code, name: area.name, markState: area.markState,
        numericMark: area.numericMark === null ? null : Number(area.numericMark)
      }))
    })));
    for (const ranking of rankings) {
      const rowsPerPage = wide ? 40 : 30;
      const pageCount = Math.max(1, Math.ceil(ranking.entries.length / rowsPerPage));
      for (let pageIndex = 0; pageIndex < pageCount; pageIndex++) {
        const commands: string[] = [];
        commands.push(pdfText("LEARNING AREA RANKING", width / 2, pageTop, wide ? 14 : 12, true, "center", "red"));
        commands.push(pdfText(ranking.name + " (" + ranking.code + ")  ·  " + input.gradeLabel,
          margin, pageTop - 24, wide ? 9 : 8, true, "left", "red"));
        commands.push(pdfText("Assessment: " + input.title + "    Period: " + input.periodLabel,
          margin, pageTop - 42, 7.2, false, "left", "muted"));
        const headerY = pageTop - 76;
        const tableLeft = margin;
        const widths = [48, wide ? 255 : 220, 112, wide ? 280 : 220, 75];
        const labels = ["RANK", "LEARNER", "CAND. NO.", "SCHOOL", "MARK"];
        let x = tableLeft;
        labels.forEach((label, index) => {
          commands.push(...pdfCell(x, headerY, widths[index], headerHeight, label, {
            size: 7, bold: true, align: index === 4 || index === 0 ? "center" : "left",
            fill: "red", textColor: "white"
          }));
          x += widths[index];
        });
        const chunk = ranking.entries.slice(pageIndex * rowsPerPage, (pageIndex + 1) * rowsPerPage);
        chunk.forEach((entry, rowIndex) => {
          const y = headerY - (rowIndex + 1) * rowHeight;
          const values = [String(entry.rank), entry.learnerName, entry.candidateNumber ?? "—", entry.schoolName ?? "—", entry.score.toFixed(3)];
          let cellX = tableLeft;
          values.forEach((value, index) => {
            commands.push(...pdfCell(cellX, y, widths[index], rowHeight, value, {
              size: 7, align: index === 0 || index === 4 ? "right" : "left",
              fill: index === 4 ? "paleRed" : undefined
            }));
            cellX += widths[index];
          });
        });
        commands.push(pdfText(input.gradeLabel + "  ·  Page " + (pageIndex + 1) + " of " + pageCount,
          width - margin, 20, 6.4, false, "right", "muted"));
        pages.push({ width, height, commands });
      }
    }

    const areaMeans = input.aggregates.filter((item) => item.groupingKey.scope === "LEARNING_AREA" && item.measureCode === "learning_area_mean")
      .map((item) => [String(item.groupingKey.areaName ?? item.groupingKey.areaCode ?? "Learning area"), item.value ?? "—"]);
    const genderMeans = input.aggregates.filter((item) => item.groupingKey.scope === "GENDER_GRADE" && item.measureCode === "total_mean")
      .map((item) => [String(item.groupingKey.genderLabel ?? "Not recorded"), item.value ?? "—"]);
    const streamMeans = input.aggregates.filter((item) => item.groupingKey.scope === "STREAM_GRADE" && item.measureCode === "total_mean")
      .map((item) => [String(item.groupingKey.streamName ?? "Not assigned"), item.value ?? "—"]);
    const schoolMeans = input.aggregates.filter((item) => item.groupingKey.scope === "SCHOOL_GRADE" && item.measureCode === "total_mean" && item.value !== null)
      .map((item) => [String(item.groupingKey.schoolName ?? "School"), item.value ?? "—"])
      .sort((a, b) => Number(b[1]) - Number(a[1]) || a[0].localeCompare(b[0], "en", { sensitivity: "base" }));
    const analyticsSummary: string[][] = [
      ["Eligible", aggregateValue(input, "ANALYTICS_GRADE", "analytics_eligible_candidate_count")],
      ["Mean average", aggregateValue(input, "ANALYTICS_GRADE", "candidate_average_mean")],
      ["Median", aggregateValue(input, "ANALYTICS_GRADE", "candidate_average_median")],
      ["Population SD", aggregateValue(input, "ANALYTICS_GRADE", "candidate_average_population_sd")],
      ["High", aggregateValue(input, "ANALYTICS_GRADE", "performance_band_high_count")],
      ["Upper-Mid", aggregateValue(input, "ANALYTICS_GRADE", "performance_band_upper_mid_count")],
      ["Lower-Mid", aggregateValue(input, "ANALYTICS_GRADE", "performance_band_lower_mid_count")],
      ["Low", aggregateValue(input, "ANALYTICS_GRADE", "performance_band_low_count")]
    ];
    const rubricDistribution: string[][] = input.aggregates
      .filter((item) => item.groupingKey.scope === "ANALYTICS_LEARNING_AREA" &&
        item.measureCode.startsWith("rubric_band_") && item.measureCode.endsWith("_count"))
      .map((item) => {
        const areaId = String(item.groupingKey.areaId ?? "");
        const bandCode = item.measureCode.slice("rubric_band_".length, -"_count".length);
        const share = aggregateValue(input, "ANALYTICS_LEARNING_AREA", "rubric_band_" + bandCode + "_percentage", areaId);
        const count = item.value ?? "—";
        return [
          String(item.groupingKey.areaName ?? item.groupingKey.areaCode ?? "Learning area") + " · " + bandCode.toUpperCase(),
          share === "—" ? count : count + " (" + Number(share).toFixed(1) + "%)"
        ];
      });
    const groups: string[][][] = [areaMeans, genderMeans, streamMeans, schoolMeans, analyticsSummary];
    const headings = ["LEARNING AREA AVERAGES", "GENDER ANALYSIS", "STREAM ANALYSIS", "SCHOOL PERFORMANCE", "CANDIDATE AVERAGES"];
    if (rubricDistribution.length) {
      groups.push(rubricDistribution);
      headings.push("RUBRIC DISTRIBUTION");
    }
    const analysisRowsPerPage = 18;
    const analysisPageCount = Math.max(1, Math.ceil(Math.max(...groups.map((group) => group.length)) / analysisRowsPerPage));
    for (let pageIndex = 0; pageIndex < analysisPageCount; pageIndex++) {
      const commands: string[] = [];
      commands.push(pdfText("PERFORMANCE ANALYSIS  ·  " + input.gradeLabel, width / 2, pageTop, wide ? 14 : 12, true, "center", "red"));
      commands.push(pdfText("Assessment: " + input.title + "    Period: " + input.periodLabel, margin, pageTop - 24, 7.4, false, "left", "muted"));
      const gap = 8;
      const columnCount = groups.length;
      const columnWidth = (width - margin * 2 - gap * (columnCount - 1)) / columnCount;
      for (let column = 0; column < columnCount; column++) {
        const x = margin + column * (columnWidth + gap);
        commands.push(pdfText(headings[column], x, pageTop - 62, 7.2, true, "left", "red"));
        commands.push(...pdfCell(x, pageTop - 88, columnWidth * 0.7, 20,
          column === 0 ? "LEARNING AREA" : column === 1 ? "GENDER" : column === 2 ? "STREAM" : column === 3 ? "SCHOOL" : column === 4 ? "STATISTIC" : "AREA · BAND", {
            size: 6.5, bold: true, fill: "red", textColor: "white"
          }));
        commands.push(...pdfCell(x + columnWidth * 0.7, pageTop - 88, columnWidth * 0.3, 20,
          column === 5 ? "COUNT / SHARE" : "AVERAGE", {
            size: 6.5, bold: true, align: "center", fill: "red", textColor: "white"
          }));
        const chunk = groups[column].slice(pageIndex * analysisRowsPerPage, (pageIndex + 1) * analysisRowsPerPage);
        chunk.forEach((entry, rowIndex) => {
          const y = pageTop - 108 - rowIndex * 17;
          commands.push(...pdfCell(x, y, columnWidth * 0.7, 17, entry[0], { size: 6.6 }));
          commands.push(...pdfCell(x + columnWidth * 0.7, y, columnWidth * 0.3, 17, entry[1], { size: 6.6, align: "right", fill: "paleRed" }));
        });
      }
      commands.push(pdfText("Averages are calculated from recorded results within this grade.", margin, 24, 6.5, false, "left", "muted"));
      commands.push(pdfText("Page " + (pageIndex + 1) + " of " + analysisPageCount, width - margin, 24, 6.5, false, "right", "muted"));
      pages.push({ width, height, commands });
    }

    const topPerformers = analyticsTopPerformerCandidates(input);
    if (topPerformers.length) {
      const rowsPerPage = 20;
      const pageCount = Math.ceil(topPerformers.length / rowsPerPage);
      const tableWidth = width - margin * 2;
      const columnWidths = [0.08, 0.18, 0.32, 0.28, 0.14].map((ratio) => tableWidth * ratio);
      const headers = ["RANK", "CANDIDATE NO.", "LEARNER", "SCHOOL", "ANALYTICAL AVG."];
      for (let pageIndex = 0; pageIndex < pageCount; pageIndex++) {
        const commands: string[] = [];
        commands.push(pdfText("OVERALL TOP PERFORMERS  ·  " + input.gradeLabel, width / 2, pageTop, wide ? 14 : 12, true, "center", "red"));
        commands.push(pdfText("Ranked by analytical average · ties retained at the Top 10 cutoff", margin, pageTop - 24, 7.4, false, "left", "muted"));
        const headerY = pageTop - 66;
        let x = margin;
        headers.forEach((header, index) => {
          commands.push(...pdfCell(x, headerY, columnWidths[index], 22, header, {
            size: 6.7, bold: true, fill: "red", textColor: "white",
            align: index === 0 || index === 4 ? "center" : "left"
          }));
          x += columnWidths[index];
        });
        topPerformers.slice(pageIndex * rowsPerPage, (pageIndex + 1) * rowsPerPage).forEach((candidate, rowIndex) => {
          const values = [candidate.analyticsRank ?? "", candidate.candidateNumber ?? "", candidate.learnerName,
            candidate.schoolName, Number(candidate.analyticsAverage).toFixed(3)];
          let cellX = margin;
          values.forEach((value, index) => {
            commands.push(...pdfCell(cellX, headerY - 22 - rowIndex * 20, columnWidths[index], 20, value, {
              size: 7, align: index === 0 || index === 4 ? "right" : "left"
            }));
            cellX += columnWidths[index];
          });
        });
        commands.push(pdfText("Page " + (pageIndex + 1) + " of " + pageCount, width - margin, 24, 6.5, false, "right", "muted"));
        pages.push({ width, height, commands });
      }
    }

    if (input.narrative.trim()) {
      const narrativeLines: string[] = [];
      for (const paragraph of input.narrative.split(/\r?\n/)) {
        let remaining = ascii(paragraph);
        while (remaining.length > 145) {
          let splitAt = remaining.lastIndexOf(" ", 145);
          if (splitAt < 1) splitAt = 145;
          narrativeLines.push(remaining.slice(0, splitAt));
          remaining = remaining.slice(splitAt).trimStart();
        }
        narrativeLines.push(remaining);
      }
      const narrativePages = Math.max(1, Math.ceil(narrativeLines.length / 30));
      for (let pageIndex = 0; pageIndex < narrativePages; pageIndex++) {
        const commands: string[] = [];
        commands.push(pdfText("COUNCIL COMMENTARY  ·  " + input.gradeLabel, width / 2, pageTop, wide ? 14 : 12, true, "center", "red"));
        commands.push(pdfText("Assessment: " + input.title + "    Period: " + input.periodLabel, margin, pageTop - 24, 7.2, true, "left", "muted"));
        const chunk = narrativeLines.slice(pageIndex * 30, (pageIndex + 1) * 30);
        chunk.forEach((line, index) => commands.push(pdfText(line, margin, pageTop - 58 - index * 14, 8, false, "left", "muted")));
        commands.push(pdfText("Page " + (pageIndex + 1) + " of " + narrativePages, width - margin, 26, 6.2, false, "right", "muted"));
        pages.push({ width, height, commands });
      }
    }
  }
  return pages;
}

function encodePdf(pages: PdfPage[]): Uint8Array {
  const objects: string[] = [];
  objects[1] = "<< /Type /Catalog /Pages 2 0 R >>";
  objects[2] = "<< /Type /Pages /Kids [" + pages.map((_, index) => (5 + index * 2) + " 0 R").join(" ") +
    "] /Count " + pages.length + " >>";
  objects[3] = "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>";
  objects[4] = "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >>";
  pages.forEach((page, index) => {
    const pageObject = 5 + index * 2;
    const contentObject = pageObject + 1;
    const stream = page.commands.join("\n") + "\n";
    objects[pageObject] = "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 " + page.width + " " + page.height +
      "] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents " + contentObject + " 0 R >>";
    objects[contentObject] = "<< /Length " + stream.length + " >>\nstream\n" + stream + "endstream";
  });
  let pdf = "%PDF-1.4\n";
  const offsets = [0];
  for (let index = 1; index < objects.length; index++) {
    offsets[index] = pdf.length;
    pdf += index + " 0 obj\n" + objects[index] + "\nendobj\n";
  }
  const xrefOffset = pdf.length;
  pdf += "xref\n0 " + objects.length + "\n0000000000 65535 f \n";
  for (let index = 1; index < objects.length; index++) pdf += String(offsets[index]).padStart(10, "0") + " 00000 n \n";
  pdf += "trailer\n<< /Size " + objects.length + " /Root 1 0 R >>\nstartxref\n" + xrefOffset + "\n%%EOF";
  return new TextEncoder().encode(pdf);
}

export type ReportExportBundleInput = {
  title: string;
  periodLabel: string;
  snapshotHash: string;
  generatedAt: Date;
  grades: ReportExportInput[];
};

export function buildReportPdf(input: ReportExportInput | ReportExportBundleInput): Uint8Array {
  const reports = "grades" in input ? input.grades : [input];
  return encodePdf(buildPdfPages(reports));
}

export function buildReportWorkbookBundle(input: ReportExportBundleInput): Uint8Array {
  const sheets: Array<{ name: string; rows: unknown[][] }> = [];
  input.grades.forEach((grade, index) => {
    const prefix = grade.gradeLabel.replace(/[\\/?*\[\]:]/g, " ").trim().slice(0, 20) || "Grade " + String(index + 1);
    const areas = grade.candidates[0]?.learningAreas ?? [];
    const candidates: unknown[][] = [
      ["Candidate no.", "Learner", "School", ...areas.map((area) => area.code.slice(0, 3).toUpperCase()), "Total", "Average", "Analytical average", "Analytical rank", "Rank", "Completeness"]
    ];
    grade.candidates.forEach((candidate) => candidates.push([
      candidate.candidateNumber ?? "", candidate.learnerName, candidate.schoolName,
      ...areas.map((area) => areaScore(candidate.learningAreas.find((item) => item.id === area.id))),
      candidateTotal(candidate), numericCell(candidate.average), numericCell(candidate.analyticsAverage ?? null), candidate.analyticsRank ?? "", candidate.rank ?? "", candidate.completenessState
    ]));
    const analysis: unknown[][] = [
      ["Assessment", input.title], ["Period", input.periodLabel], ["Grade", grade.gradeLabel],
      ["Candidates", grade.candidates.length],
      ["Complete candidates", aggregateValue(grade, "GRADE", "complete_candidate_count")],
      ["Incomplete candidates", aggregateValue(grade, "GRADE", "incomplete_candidate_count")],
      ["Rank eligible", aggregateValue(grade, "GRADE", "rank_eligible_count")],
      ["Mean total", aggregateValue(grade, "GRADE", "total_mean")],
      ["Eligible for analytical average", aggregateValue(grade, "ANALYTICS_GRADE", "analytics_eligible_candidate_count")],
      ["Not eligible for analytical average", aggregateValue(grade, "ANALYTICS_GRADE", "analytics_incomplete_candidate_count")],
      ["Mean candidate average", aggregateValue(grade, "ANALYTICS_GRADE", "candidate_average_mean")],
      ["Median candidate average", aggregateValue(grade, "ANALYTICS_GRADE", "candidate_average_median")],
      ["Candidate average population SD", aggregateValue(grade, "ANALYTICS_GRADE", "candidate_average_population_sd")],
      ["Snapshot SHA-256", input.snapshotHash], ["Narrative", grade.narrative],
      [], ["Scope", "Group", "Measure", "Denominator", "Value"],
      ...grade.aggregates.map((item) => [
        String(item.groupingKey.scope ?? ""), aggregateGroupLabel(item.groupingKey),
        item.measureCode, item.denominator ?? "", numericCell(item.value)
      ])
    ];
    const topInput: ReportExportInput = {
      title: input.title, periodLabel: input.periodLabel, gradeLabel: grade.gradeLabel,
      snapshotHash: input.snapshotHash, generatedAt: input.generatedAt,
      narrative: grade.narrative, candidates: grade.candidates, aggregates: grade.aggregates
    };
    sheets.push({ name: (prefix + " Results").slice(0, 31), rows: candidates });
    sheets.push({ name: (prefix + " Analysis").slice(0, 31), rows: analysis });
    sheets.push({ name: (prefix + " Top Performers").slice(0, 31), rows: analyticsTopPerformerRows(topInput) });
    sheets.push({ name: (prefix + " Area Top Performers").slice(0, 31), rows: learningAreaTopPerformerRows(topInput) });
  });
  const contentOverrides = sheets.map((_, index) =>
    '<Override PartName="/xl/worksheets/sheet' + (index + 1) + '.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>'
  ).join("");
  const sheetNodes = sheets.map((sheet, index) =>
    '<sheet name="' + xmlEscape(sheet.name) + '" sheetId="' + (index + 1) + '" r:id="rId' + (index + 1) + '"/>'
  ).join("");
  const relationships = sheets.map((_, index) =>
    '<Relationship Id="rId' + (index + 1) + '" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet' + (index + 1) + '.xml"/>'
  ).join("");
  const files: Record<string, Uint8Array> = {
    "[Content_Types].xml": strToU8('<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>' + contentOverrides + "</Types>"),
    "_rels/.rels": strToU8('<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>'),
    "xl/workbook.xml": strToU8('<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>' + sheetNodes + "</sheets></workbook>"),
    "xl/_rels/workbook.xml.rels": strToU8('<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' + relationships + "</Relationships>")
  };
  sheets.forEach((sheet, index) => {
    files["xl/worksheets/sheet" + (index + 1) + ".xml"] = strToU8(worksheetXml(sheet.rows));
  });
  return zipSync(files, { level: 6 });
}

export function buildReportWordDocumentBundle(input: ReportExportBundleInput): Uint8Array {
  const sections = input.grades.map((grade, index) => {
    const areas = grade.candidates[0]?.learningAreas ?? [];
    const candidateRows: unknown[][] = [
      ["Candidate no.", "Learner", "School", ...areas.map((area) => area.code.slice(0, 3).toUpperCase()), "Total", "Average", "Analytical average", "Analytical rank", "Rank", "Completeness"]
    ];
    grade.candidates.forEach((candidate) => candidateRows.push([
      candidate.candidateNumber ?? "", candidate.learnerName, candidate.schoolName,
      ...areas.map((area) => areaScore(candidate.learningAreas.find((item) => item.id === area.id))),
      candidateTotal(candidate), candidate.average ?? "", candidate.analyticsAverage ?? "", candidate.analyticsRank ?? "", candidate.rank ?? "", candidate.completenessState
    ]));
    const analysisRows: unknown[][] = [
      ["Measure", "Value"],
      ["Candidates", grade.candidates.length],
      ["Complete candidates", aggregateValue(grade, "GRADE", "complete_candidate_count")],
      ["Incomplete candidates", aggregateValue(grade, "GRADE", "incomplete_candidate_count")],
      ["Rank eligible", aggregateValue(grade, "GRADE", "rank_eligible_count")],
      ["Mean total", aggregateValue(grade, "GRADE", "total_mean")],
      ...grade.aggregates.map((item) => [
        String(item.groupingKey.scope ?? "") + " · " + aggregateGroupLabel(item.groupingKey) + " · " + item.measureCode,
        item.value ?? ""
      ])
    ];
    const topInput: ReportExportInput = {
      title: input.title, periodLabel: input.periodLabel, gradeLabel: grade.gradeLabel,
      snapshotHash: input.snapshotHash, generatedAt: input.generatedAt,
      narrative: grade.narrative, candidates: grade.candidates, aggregates: grade.aggregates
    };
    const narrativeParagraphs = (grade.narrative.trim() ? grade.narrative : "No narrative supplied.")
      .split(/\\r?\\n/).map((line) => wordParagraph(line, { after: 120 })).join("");
    return [
      index ? '<w:p><w:r><w:br w:type="page"/></w:r></w:p>' : "",
      wordParagraph("SOFTFLIX ASSESSMENT PLATFORM", { bold: true, size: 20, color: "01568D", after: 120 }),
      wordParagraph("COUNCIL ASSESSMENT MARK LIST", { bold: true, size: 30, color: "012650", after: 160 }),
      wordParagraph("Assessment: " + input.title + "    Period: " + input.periodLabel, { bold: true, size: 18, after: 100 }),
      wordParagraph("GRADE: " + grade.gradeLabel + "    CANDIDATES: " + grade.candidates.length.toLocaleString("en-KE"), { bold: true, size: 18, after: 100 }),
      wordParagraph("Generated: " + input.generatedAt.toISOString() + "    Snapshot SHA-256: " + input.snapshotHash, { size: 14, color: "64748B", after: 180 }),
      wordParagraph("Report narrative", { bold: true, size: 20, after: 80 }),
      narrativeParagraphs,
      wordParagraph("Grade summary", { bold: true, size: 20, after: 80 }),
      wordTable(analysisRows.slice(0, 6).map((row) => row), true),
      wordParagraph("Candidate mark sheet", { bold: true, size: 20, after: 80 }),
      wordTable(candidateRows, true),
      wordParagraph("Overall top performers · analytical average", { bold: true, size: 20, after: 80 }),
      wordTable(analyticsTopPerformerRows(topInput), true),
      wordParagraph("Learning-area top performers · Top 5 with ties", { bold: true, size: 20, after: 80 }),
      learningAreaTopPerformerSections(topInput),
      wordParagraph("Grade analysis measures", { bold: true, size: 20, after: 80 }),
      wordTable(analysisRows, true)
    ].join("");
  }).join("");
  const documentXml = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">' +
    "<w:body>" + sections +
    '<w:sectPr><w:pgSz w:w="16838" w:h="11906" w:orient="landscape"/><w:pgMar w:top="480" w:right="480" w:bottom="480" w:left="480" w:header="240" w:footer="240" w:gutter="0"/></w:sectPr>' +
    "</w:body></w:document>";
  const files: Record<string, Uint8Array> = {
    "[Content_Types].xml": strToU8('<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/><Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/></Types>'),
    "_rels/.rels": strToU8('<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/></Relationships>'),
    "word/document.xml": strToU8(documentXml),
    "docProps/core.xml": strToU8('<?xml version="1.0" encoding="UTF-8" standalone="yes"?><cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"><dc:title>' + wordEscape(input.title + " — All grades") + '</dc:title><dc:subject>All-grade council assessment report with independent grade sections</dc:subject><dc:creator>Softflix Assessment Platform</dc:creator><dcterms:created xsi:type="dcterms:W3CDTF">' + input.generatedAt.toISOString() + "</dcterms:created></cp:coreProperties>")
  };
  return zipSync(files, { level: 6 });
}
