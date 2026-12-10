import assert from "node:assert/strict";
import test from "node:test";
import { unzipSync } from "fflate";
import {
  buildReportPdf,
  buildReportWordDocument,
  buildReportWordDocumentBundle,
  buildReportWorkbook,
  buildReportWorkbookBundle,
  type ReportExportInput
} from "../lib/assessments/report-export.ts";

const input: ReportExportInput = {
  title: "LUTASO Term 1 Assessment",
  periodLabel: "Term 1",
  gradeLabel: "Grade 8",
  snapshotHash: "a".repeat(64),
  generatedAt: new Date("2026-12-10T12:00:00.000Z"),
  narrative: "",
  candidates: [
    {
      candidateNumber: "C001", learnerName: "Top Learner One", schoolName: "Lutaso",
      gradeLabel: "Grade 8", total: "63", partialRecordedTotal: null, average: "7",
      analyticsAverage: "7", analyticsRank: 1, completenessState: "COMPLETE", rank: 1,
      learningAreas: []
    },
    {
      candidateNumber: "C002", learnerName: "Top Learner Two", schoolName: "Lutaso",
      gradeLabel: "Grade 8", total: "59", partialRecordedTotal: null, average: "6.5",
      analyticsAverage: "6.5", analyticsRank: 2, completenessState: "COMPLETE", rank: 2,
      learningAreas: []
    },
    {
      candidateNumber: "C003", learnerName: "Top Learner Three", schoolName: "Lutaso",
      gradeLabel: "Grade 8", total: "58", partialRecordedTotal: null, average: "6.5",
      analyticsAverage: "6.5", analyticsRank: 2, completenessState: "COMPLETE", rank: 3,
      learningAreas: []
    },
    {
      candidateNumber: "C004", learnerName: "Incomplete Learner", schoolName: "Lutaso",
      gradeLabel: "Grade 8", total: null, partialRecordedTotal: "20", average: null,
      analyticsAverage: null, analyticsRank: null, completenessState: "INCOMPLETE", rank: null,
      learningAreas: []
    }
  ],
  aggregates: [
    { groupingKey: { scope: "ANALYTICS_LEARNING_AREA", areaId: "area-math", areaName: "Mathematics" },
      measureCode: "rubric_band_ee1_count", denominator: 4, value: "2" },
    { groupingKey: { scope: "ANALYTICS_LEARNING_AREA", areaId: "area-math", areaName: "Mathematics" },
      measureCode: "rubric_band_ee1_percentage", denominator: 4, value: "50.000000" }
  ]
};

function textFile(bytes: Uint8Array, path: string): string {
  const file = unzipSync(bytes)[path];
  assert.ok(file, `Expected archive entry ${path}`);
  return new TextDecoder().decode(file);
}

test("Excel and Word exports include a dedicated tie-aware Top Performers output", () => {
  const workbook = buildReportWorkbook(input);
  const workbookXml = textFile(workbook, "xl/workbook.xml");
  const topSheet = textFile(workbook, "xl/worksheets/sheet3.xml");
  assert.match(workbookXml, /Top Performers/);
  assert.match(topSheet, /Top Learner One/);
  assert.match(topSheet, /Top Learner Two/);
  assert.match(topSheet, /Top Learner Three/);
  assert.doesNotMatch(topSheet, /Incomplete Learner/);

  const document = textFile(buildReportWordDocument(input), "word/document.xml");
  assert.match(document, /Overall top performers/);
  assert.match(document, /Top Learner One/);
  assert.match(document, /Top Learner Two/);
  assert.match(document, /Top Learner Three/);
  const performerSection = document.split("Overall top performers")[1] ?? "";
  assert.doesNotMatch(performerSection, /Incomplete Learner/);
});

test("PDF includes the dedicated overall Top Performers page", () => {
  const pdf = new TextDecoder().decode(buildReportPdf(input));
  assert.match(pdf, /OVERALL TOP PERFORMERS/);
  assert.match(pdf, /RUBRIC DISTRIBUTION/);
  assert.match(pdf, /EE1/);
  assert.match(pdf, /Top Learner One/);
  assert.match(pdf, /Top Learner Two/);
  assert.match(pdf, /Top Learner Three/);
});

test("all-grade Excel and Word exports include per-grade Top Performers", () => {
  const bundle = { title: input.title, periodLabel: input.periodLabel, snapshotHash: input.snapshotHash,
    generatedAt: input.generatedAt, grades: [input] };
  const workbookXml = textFile(buildReportWorkbookBundle(bundle), "xl/workbook.xml");
  assert.match(workbookXml, /Grade 8 Top Performers/);
  const wordXml = textFile(buildReportWordDocumentBundle(bundle), "word/document.xml");
  assert.match(wordXml, /Overall top performers/);
  assert.match(wordXml, /Top Learner Three/);
});
