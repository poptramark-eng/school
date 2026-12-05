import assert from "node:assert/strict";
import test from "node:test";
import { strFromU8, unzipSync } from "fflate";
import { buildReportPdf, buildReportWorkbook, buildReportWordDocument, type ReportExportInput } from "../lib/assessments/report-export.ts";

const sample: ReportExportInput = {
  title: "Disposable Assessment",
  periodLabel: "2026",
  snapshotHash: "a".repeat(64),
  generatedAt: new Date("2026-12-05T12:00:00.000Z"),
  narrative: "A short, reviewed narrative.",
  candidates: [{
    candidateNumber: "001",
    learnerName: "Learner One",
    schoolName: "School One",
    gradeLabel: "Grade 6",
    total: "420.000",
    partialRecordedTotal: null,
    completenessState: "COMPLETE",
    rank: 1,
    learningAreas: [{ code: "MAT", name: "Mathematics", markState: "RECORDED", numericMark: "90.000" }]
  }],
  aggregates: [{
    groupingKey: { scope: "GRADE", gradeLabel: "Grade 6" },
    measureCode: "candidate_count",
    denominator: 1,
    value: "1"
  }]
};

test("creates a valid XLSX package with candidate and analysis sheets", () => {
  const bytes = buildReportWorkbook(sample);
  const files = unzipSync(bytes);
  assert.ok(files["xl/workbook.xml"]);
  assert.ok(files["xl/worksheets/sheet1.xml"]);
  assert.ok(files["xl/worksheets/sheet2.xml"]);
  const candidates = strFromU8(files["xl/worksheets/sheet1.xml"]);
  const summary = strFromU8(files["xl/worksheets/sheet2.xml"]);
  assert.match(candidates, /Learner One/);
  assert.match(candidates, /Mathematics/);
  assert.match(summary, /a{64}/);
  assert.match(summary, /candidate_count/);
});

test("creates a PDF with the report title, snapshot and candidate results", () => {
  const bytes = buildReportPdf(sample);
  const content = new TextDecoder().decode(bytes);
  assert.ok(content.startsWith("%PDF-1.4"));
  assert.match(content, /Disposable Assessment/);
  assert.match(content, /Learner One/);
  assert.match(content, /Snapshot SHA-256/);
  assert.match(content, /%%EOF$/);
});

test("creates an editable Word document with report metadata, narrative and candidate results", () => {
  const bytes = buildReportWordDocument(sample);
  const files = unzipSync(bytes);
  assert.ok(files["word/document.xml"]);
  assert.ok(files["docProps/core.xml"]);
  const document = strFromU8(files["word/document.xml"]);
  assert.match(document, /Disposable Assessment/);
  assert.match(document, /A short, reviewed narrative\./);
  assert.match(document, /Learner One/);
  assert.match(document, /Mathematics/);
  assert.match(document, /Snapshot SHA-256/);
});
