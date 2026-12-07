import { getSchoolPublishedResults } from "@/lib/schools/published-results";
import { strToU8, zipSync } from "fflate";

type Cell = string | number | null;

function xml(value: unknown): string {
  return String(value ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;")
    .replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&apos;");
}
function columnName(value: number): string {
  let n = value, out = "";
  while (n > 0) { const r = (n - 1) % 26; out = String.fromCharCode(65 + r) + out; n = Math.floor((n - 1) / 26); }
  return out;
}
function worksheet(rows: Cell[][]): string {
  const body = rows.map((row, ri) => "<row r=\"" + (ri + 1) + "\">" + row.map((value, ci) => {
    const ref = columnName(ci + 1) + (ri + 1);
    if (typeof value === "number" && Number.isFinite(value)) return "<c r=\"" + ref + "\"><v>" + value + "</v></c>";
    return "<c r=\"" + ref + "\" t=\"inlineStr\"><is><t xml:space=\"preserve\">" + xml(value) + "</t></is></c>";
  }).join("") + "</row>").join("");
  return '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>' + body + "</sheetData></worksheet>";
}
function csvCell(value: unknown): string {
  let text = String(value ?? "");
  if (/^[=+@-]/.test(text)) text = "'" + text;
  return '"' + text.replace(/"/g, '""') + '"';
}
function filename(value: string): string {
  return value.normalize("NFKD").replace(/[^a-z0-9]+/gi, "-").replace(/^-|-$/g, "").slice(0, 70) || "school-results";
}

export async function GET(request: Request, { params }: { params: Promise<{ schoolId: string; assessmentId: string }> }) {
  const { schoolId, assessmentId } = await params;
  const query = new URL(request.url).searchParams;
  const format = query.get("format");
  const gradeId = query.get("grade") ?? "all";
  if (format !== "csv" && format !== "xlsx") return Response.json({ error: "Choose CSV or Excel format." }, { status: 400 });
  const result = await getSchoolPublishedResults(schoolId, assessmentId);
  if (result.kind === "unauthenticated") return Response.json({ error: "Sign in to download these results." }, { status: 401 });
  if (result.kind === "forbidden" || result.kind === "not_found" || result.kind === "profile_missing") return Response.json({ error: "Published school results not found." }, { status: 404 });
  if (result.kind !== "ready") return Response.json({ error: "Published results are not available for export." }, { status: 409 });
  const grades = gradeId === "all" ? result.grades : result.grades.filter((grade) => grade.gradeId === gradeId);
  if (!grades.length) return Response.json({ error: "No published results are available for the selected grade." }, { status: 404 });

  const generatedAt = new Date();
  const baseName = filename(result.schoolName + "-" + result.assessmentTitle);
  const gradeLabel = gradeId === "all" ? "All grades" : grades[0].gradeLabel;
  const headers = ["Grade", "Rank", "Candidate no.", "Learner", ...grades.flatMap((grade) => grade.areas.map((area) => grade.gradeCode + " " + area.code)), "Total"];
  const rows: Cell[][] = [headers];
  for (const grade of grades) {
    for (const candidate of grade.candidates) {
      rows.push([
        grade.gradeLabel, candidate.rank, candidate.candidateNumber, candidate.learnerName,
        ...grades.flatMap((columnGrade) => columnGrade.areas.map((area) =>
          columnGrade.gradeId === grade.gradeId ? candidate.marks[area.id] ?? null : null
        )),
        candidate.total
      ]);
    }
  }
  const summary: Cell[][] = [
    ["School", result.schoolName], ["Official school code", result.schoolCode ?? ""], ["Assessment", result.assessmentTitle], ["Period", result.periodLabel],
    ["Publication version", result.publicationVersion], ["Published at", result.publishedAt?.toISOString() ?? ""],
    ["Grade scope", gradeLabel], ["Candidates", grades.reduce((sum, grade) => sum + grade.candidates.length, 0)],
    ["Generated at", generatedAt.toISOString()]
  ];
  if (format === "csv") {
    const csv = [summary.map(csvCell).join(","), "", ...rows.map((row) => row.map(csvCell).join(","))].join("\r\n");
    return new Response("\uFEFF" + csv, { headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": 'attachment; filename="' + baseName + "-" + filename(gradeLabel) + ".csv\"",
      "Cache-Control": "private, no-store"
    } });
  }

  const sheets = [{ name: "School Summary", rows: summary }, { name: "Learner Results", rows }];
  const contentTypes = sheets.map((_, i) => '<Override PartName="/xl/worksheets/sheet' + (i + 1) + '.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>').join("");
  const sheetNodes = sheets.map((sheet, i) => '<sheet name="' + sheet.name + '" sheetId="' + (i + 1) + '" r:id="rId' + (i + 1) + '"/>').join("");
  const relationships = sheets.map((_, i) => '<Relationship Id="rId' + (i + 1) + '" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet' + (i + 1) + '.xml"/>').join("");
  const files: Record<string, Uint8Array> = {
    "[Content_Types].xml": strToU8('<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>' + contentTypes + "</Types>"),
    "_rels/.rels": strToU8('<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>'),
    "xl/workbook.xml": strToU8('<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>' + sheetNodes + "</sheets></workbook>"),
    "xl/_rels/workbook.xml.rels": strToU8('<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' + relationships + "</Relationships>"),
    "xl/worksheets/sheet1.xml": strToU8(worksheet(summary)),
    "xl/worksheets/sheet2.xml": strToU8(worksheet(rows))
  };
  const bytes = zipSync(files, { level: 6 });
  const exportBuffer = new ArrayBuffer(bytes.byteLength);
  new Uint8Array(exportBuffer).set(bytes);
  return new Response(exportBuffer, { headers: {
    "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    "Content-Disposition": 'attachment; filename="' + baseName + "-" + filename(gradeLabel) + ".xlsx\"",
    "Content-Length": String(bytes.byteLength),
    "Cache-Control": "private, no-store"
  } });
}
