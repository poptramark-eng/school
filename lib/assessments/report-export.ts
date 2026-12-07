import { strToU8, zipSync } from "fflate";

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

function aggregateGroupLabel(key: Record<string, unknown>): string {
  const fields = ["gradeLabel", "schoolName", "areaName", "zoneName", "clusterName", "geographyName", "geographyStatus"];
  const values = fields.map((field) => key[field]).filter((value) => typeof value === "string" && value.length > 0);
  return values.length ? values.join(" / ") : String(key.scope ?? "Grade");
}

export function buildReportWorkbook(input: ReportExportInput): Uint8Array {
  const areaColumns = input.candidates[0]?.learningAreas ?? [];
  const candidateRows: unknown[][] = [
    ["Candidate no.", "Learner", "School", ...areaColumns.map((area) => area.code.slice(0, 3).toUpperCase()),
      "Total", "Average", "Rank", "Completeness"]
  ];
  for (const candidate of input.candidates) {
    candidateRows.push([
      candidate.candidateNumber ?? "",
      candidate.learnerName,
      candidate.schoolName,
      ...areaColumns.map((column) => areaScore(candidate.learningAreas.find((area) => area.id === column.id))),
      candidateTotal(candidate),
      numericCell(candidate.average),
      candidate.rank ?? "",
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
  const files: Record<string, Uint8Array> = {
    "[Content_Types].xml": strToU8('<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/worksheets/sheet2.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/></Types>'),
    "_rels/.rels": strToU8('<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>'),
    "xl/workbook.xml": strToU8('<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="Candidate Results" sheetId="1" r:id="rId1"/><sheet name="Grade Analysis" sheetId="2" r:id="rId2"/></sheets></workbook>'),
    "xl/_rels/workbook.xml.rels": strToU8('<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet2.xml"/></Relationships>'),
    "xl/worksheets/sheet1.xml": strToU8(worksheetXml(candidateRows)),
    "xl/worksheets/sheet2.xml": strToU8(worksheetXml(summaryRows))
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
    ["Mean total", aggregateValue(input, "GRADE", "total_mean")], [],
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
      "Total", "Average", "Rank", "Completeness"]
  ];
  for (const candidate of input.candidates) {
    candidateRows.push([
      candidate.candidateNumber ?? "", candidate.learnerName, candidate.schoolName,
      ...areaColumns.map((column) => areaScore(candidate.learningAreas.find((area) => area.id === column.id))),
      candidate.total ?? (candidate.partialRecordedTotal ? "Partial: " + candidate.partialRecordedTotal : ""), candidate.average ?? "",
      candidate.rank ?? "", candidate.completenessState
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

function wrapText(value: string, width: number): string[] {
  const words = ascii(value).split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let current = "";
  for (const word of words) {
    if (current && current.length + word.length + 1 > width) {
      lines.push(current);
      current = word;
    } else {
      current = current ? current + " " + word : word;
    }
  }
  if (current) lines.push(current);
  return lines;
}

export function buildReportPdf(input: ReportExportInput): Uint8Array {
  const areaColumns = input.candidates[0]?.learningAreas ?? [];
  const lines = [
    "SOFTFLIX ASSESSMENT PLATFORM", "COUNCIL ASSESSMENT REPORT",
    "Assessment: " + input.title, "Period: " + input.periodLabel,
    "Grade: " + input.gradeLabel, "Candidates: " + input.candidates.length,
    "Snapshot SHA-256: " + input.snapshotHash, "Generated: " + input.generatedAt.toISOString(), "",
    "GRADE ANALYSIS",
    "Complete: " + aggregateValue(input, "GRADE", "complete_candidate_count") +
      " | Incomplete: " + aggregateValue(input, "GRADE", "incomplete_candidate_count") +
      " | Rank eligible: " + aggregateValue(input, "GRADE", "rank_eligible_count") +
      " | Mean total: " + aggregateValue(input, "GRADE", "total_mean"), "",
    "LEARNING AREA ANALYSIS",
    ...input.aggregates.filter((item) => item.groupingKey.scope === "LEARNING_AREA" && item.measureCode === "learning_area_mean")
      .map((item) => String(item.groupingKey.areaCode ?? "").slice(0, 3).toUpperCase() + " " +
        String(item.groupingKey.areaName ?? "") + " | Mean " + (item.value ?? "—") + " | n=" + (item.denominator ?? "—")),
    "",
    "ALL GRADE-SCOPED MEASURES",
    ...input.aggregates.map((item) => String(item.groupingKey.scope ?? "") + " | " +
      aggregateGroupLabel(item.groupingKey) + " | " + item.measureCode + " | n=" +
      (item.denominator ?? "—") + " | " + (item.value ?? "—")),
    "", "REPORT NARRATIVE",
    ...(input.narrative ? wrapText(input.narrative, 105) : ["No narrative supplied."]), "",
    "CANDIDATE RESULTS · " + input.gradeLabel,
    "Candidate no. | Learner | School | " + areaColumns.map((area) => area.code.slice(0, 3).toUpperCase()).join(" | ") + " | Total | Average | Rank"
  ];
  for (const candidate of input.candidates) {
    const marks = areaColumns.map((column) => {
      const area = candidate.learningAreas.find((item) => item.id === column.id);
      if (!area) return "—";
      return area.markState === "RECORDED" ? area.numericMark ?? "—" :
        area.markState === "EXEMPT" ? "EX" :
        area.markState === "NOT_ASSESSED" ? "N/A" :
        area.markState === "INVALID" ? "INV" : "M";
    });
    lines.push((candidate.candidateNumber ?? "—") + " | " + candidate.learnerName + " | " + candidate.schoolName +
      " | " + marks.join(" | ") + " | " + (candidate.total ?? (candidate.partialRecordedTotal ? "Partial: " + candidate.partialRecordedTotal : "—")) +
      " | " + (candidate.average ?? "—") + " | " + (candidate.rank ?? "—"));
  }
  const renderedLines = lines.flatMap((line) => wrapText(line, 140));
  const pageLines = 58;
  const pages: string[][] = [];
  for (let index = 0; index < renderedLines.length; index += pageLines) {
    pages.push(renderedLines.slice(index, index + pageLines));
  }
  if (!pages.length) pages.push(["No report data."]);
  const objects: string[] = [];
  objects[1] = "<< /Type /Catalog /Pages 2 0 R >>";
  objects[2] = "<< /Type /Pages /Kids [" + pages.map((_, index) => (4 + index * 2) + " 0 R").join(" ") + "] /Count " + pages.length + " >>";
  objects[3] = "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>";
  pages.forEach((page, index) => {
    const pageObject = 4 + index * 2, contentObject = pageObject + 1;
    const stream = "BT\n/F1 7 Tf\n36 559 Td\n9 TL\n" +
      page.map((line) => "(" + pdfEscape(line.slice(0, 160)) + ") Tj T*").join("\n") +
      "\n(" + pdfEscape("Page " + (index + 1) + " of " + pages.length) + ") Tj\nET\n";
    objects[pageObject] = "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 842 595] /Resources << /Font << /F1 3 0 R >> >> /Contents " + contentObject + " 0 R >>";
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
