import assert from "node:assert/strict";
import test from "node:test";
import { unzipSync } from "fflate";
import {
  buildReportWorkbook,
  buildReportWorkbookBundle,
  buildReportWordDocument,
  buildReportWordDocumentBundle,
  type ReportExportCandidate,
  type ReportExportInput
} from "../lib/assessments/report-export.ts";

const scores = [8, 7, 6, 5, 4, 4, null];
const candidates: ReportExportCandidate[] = scores.map((score, index) => ({
  candidateNumber: "C00" + (index + 1),
  learnerName: "Learner " + (index + 1),
  schoolName: "Lutaso",
  gradeLabel: "Grade 8",
  total: null,
  partialRecordedTotal: null,
  average: null,
  completenessState: score === null ? "INCOMPLETE" : "COMPLETE",
  rank: null,
  learningAreas: [{
    id: "math",
    code: "MATH",
    name: "Mathematics",
    required: true,
    markState: score === null ? "MISSING" : "RECORDED",
    numericMark: score === null ? null : String(score)
  }]
}));

const input: ReportExportInput = {
  title: "LUTASO Term 1 Assessment",
  periodLabel: "Term 1",
  gradeLabel: "Grade 8",
  snapshotHash: "b".repeat(64),
  generatedAt: new Date("2026-12-10T12:00:00.000Z"),
  narrative: "",
  candidates,
  aggregates: []
};

function textFile(bytes: Uint8Array, path: string): string {
  const file = unzipSync(bytes)[path];
  assert.ok(file, `Expected archive entry ${path}`);
  return new TextDecoder().decode(file);
}

test("single-grade Excel and Word include learning-area Top 5 with ties and exclude unrecorded marks", () => {
  const workbook = buildReportWorkbook(input);
  const workbookXml = textFile(workbook, "xl/workbook.xml");
  const areaSheet = textFile(workbook, "xl/worksheets/sheet4.xml");
  assert.match(workbookXml, /Area Top Performers/);
  assert.match(areaSheet, /Mathematics \(MATH\)/);
  assert.match(areaSheet, /Learner 5/);
  assert.match(areaSheet, /Learner 6/);
  assert.doesNotMatch(areaSheet, /Learner 7/);

  const document = textFile(buildReportWordDocument(input), "word/document.xml");
  assert.match(document, /Learning-area top performers/);
  assert.match(document, /Mathematics \(MATH\)/);
  assert.match(document, /Learner 5/);
  assert.match(document, /Learner 6/);
  assert.doesNotMatch(document.split("Learning-area top performers")[1] ?? "", /Learner 7/);
});

test("all-grade Excel and Word include per-grade learning-area Top 5", () => {
  const bundle = {
    title: input.title,
    periodLabel: input.periodLabel,
    snapshotHash: input.snapshotHash,
    generatedAt: input.generatedAt,
    grades: [input]
  };
  const workbookXml = textFile(buildReportWorkbookBundle(bundle), "xl/workbook.xml");
  assert.match(workbookXml, /Grade 8 Area Top Performers/);
  const document = textFile(buildReportWordDocumentBundle(bundle), "word/document.xml");
  assert.match(document, /Learning-area top performers/);
  assert.match(document, /Learner 6/);
  assert.doesNotMatch(document.split("Learning-area top performers")[1] ?? "", /Learner 7/);
});
