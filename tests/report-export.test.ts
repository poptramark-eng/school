import assert from "node:assert/strict";
import test from "node:test";
import { strFromU8, unzipSync } from "fflate";
import { buildReportPdf, buildReportWorkbook, buildReportWordDocument, buildReportWorkbookBundle, buildReportWordDocumentBundle, type ReportExportInput } from "../lib/assessments/report-export.ts";

const sample: ReportExportInput = {
  title: "Disposable Assessment",
  periodLabel: "2026",
  gradeLabel: "Grade 6",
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
    average: "60.000",
    completenessState: "COMPLETE",
    rank: 1,
    learningAreas: [{ id: "area-math", code: "MAT", name: "Mathematics", required: true, markState: "RECORDED", numericMark: "90.000" }]
  }],
  aggregates: [
    { groupingKey: { scope: "GRADE", gradeId: "grade-6", gradeLabel: "Grade 6" }, measureCode: "candidate_count", denominator: null, value: "1" },
    { groupingKey: { scope: "GRADE", gradeId: "grade-6", gradeLabel: "Grade 6" }, measureCode: "complete_candidate_count", denominator: null, value: "1" },
    { groupingKey: { scope: "GRADE", gradeId: "grade-6", gradeLabel: "Grade 6" }, measureCode: "incomplete_candidate_count", denominator: null, value: "0" },
    { groupingKey: { scope: "GRADE", gradeId: "grade-6", gradeLabel: "Grade 6" }, measureCode: "rank_eligible_count", denominator: null, value: "1" },
    { groupingKey: { scope: "GRADE", gradeId: "grade-6", gradeLabel: "Grade 6" }, measureCode: "total_mean", denominator: 1, value: "420.000" },
    { groupingKey: { scope: "LEARNING_AREA", gradeId: "grade-6", areaId: "area-math", areaCode: "MAT", areaName: "Mathematics" }, measureCode: "learning_area_mean", denominator: 1, value: "90.000" },
    { groupingKey: { scope: "LEARNING_AREA", gradeId: "grade-6", areaId: "area-math", areaCode: "MAT", areaName: "Mathematics" }, measureCode: "recorded_count", denominator: null, value: "1" },
    { groupingKey: { scope: "SCHOOL_GRADE", gradeId: "grade-6", schoolName: "School One" }, measureCode: "candidate_count", denominator: null, value: "1" },
    { groupingKey: { scope: "SCHOOL_GRADE", gradeId: "grade-6", schoolName: "School One" }, measureCode: "total_mean", denominator: 1, value: "420.000" },
    { groupingKey: { scope: "GENDER_GRADE", gradeId: "grade-6", genderCode: "FEMALE", genderLabel: "Female" }, measureCode: "total_mean", denominator: 1, value: "420.000" },
    { groupingKey: { scope: "STREAM_GRADE", gradeId: "grade-6", streamId: "east", streamName: "East" }, measureCode: "total_mean", denominator: 1, value: "420.000" }
  ]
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
  assert.match(candidates, /MAT/);
  assert.match(candidates, /<v>90<\/v>/, "recorded marks are numeric Excel cells");
  assert.match(candidates, /<v>420<\/v>/, "total marks are numeric Excel cells");
  assert.match(summary, /Grade 6/);
  assert.match(summary, /Mathematics/);
  assert.match(summary, /a{64}/);
  assert.match(summary, /Complete candidates/);
  assert.match(summary, /Mean total/);
  assert.match(summary, /SCHOOL_GRADE/);
});

test("creates a PDF with the report title, snapshot and candidate results", () => {
  const bytes = buildReportPdf(sample);
  const content = new TextDecoder().decode(bytes);
  assert.ok(content.startsWith("%PDF-1.4"));
  assert.match(content, /Disposable Assessment/);
  assert.match(content, /Grade: Grade 6/);
  assert.match(content, /Learner One/);
  assert.match(content, /MAT/);
  assert.match(content, /LEARNING AREA RANKING/);
  assert.match(content, /PERFORMANCE ANALYSIS/);
  assert.match(content, /Female/);
  assert.match(content, /East/);
  assert.match(content, /SCHOOL PERFORMANCE/);
  assert.doesNotMatch(content, /SHA-256|Snapshot|SCOPE|MEASURE|Complete:|Incomplete:|Rank eligible:/);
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
  assert.match(document, /Grade: Grade 6/);
  assert.match(document, /Learner One/);
  assert.match(document, /MAT/);
  assert.match(document, /Average/);
  assert.match(document, /SCHOOL_GRADE/);
  assert.match(document, /Snapshot SHA-256/);
});


const grade7: ReportExportInput = {
  ...sample,
  gradeLabel: "Grade 7",
  candidates: sample.candidates.map((candidate) => ({ ...candidate, gradeLabel: "Grade 7", learnerName: "Learner Two" })),
  aggregates: sample.aggregates.map((item) => ({
    ...item,
    groupingKey: { ...item.groupingKey, gradeId: "grade-7", gradeLabel: "Grade 7" }
  }))
};

const allGrades = {
  title: "Disposable Assessment",
  periodLabel: "2026",
  snapshotHash: "b".repeat(64),
  generatedAt: new Date("2026-12-05T12:00:00.000Z"),
  grades: [sample, grade7]
};

test("creates one landscape mark-list PDF with separate sections for each grade", () => {
  const content = new TextDecoder().decode(buildReportPdf(allGrades));
  assert.ok(content.startsWith("%PDF-1.4"));
  assert.match(content, /Grade: Grade 6/);
  assert.match(content, /Grade: Grade 7/);
  assert.match(content, /LEARNER/);
  assert.match(content, /TOTAL/);
  assert.match(content, /AVERAGE/);
  assert.match(content, /RANK/);
  assert.match(content, /re S/, "the mark sheet uses drawn cell borders");
  assert.match(content, /LEARNING AREA RANKING/);
  assert.match(content, /PERFORMANCE ANALYSIS/);
  assert.doesNotMatch(content, /SHA-256|Snapshot|Candidates:|Complete:|Incomplete:/);
  assert.match(content, /%%EOF$/);
});

test("creates one Excel workbook with result, analysis and Top Performers sheets per grade", () => {
  const files = unzipSync(buildReportWorkbookBundle(allGrades));
  const workbook = strFromU8(files["xl/workbook.xml"]);
  assert.match(workbook, /Grade 6 Results/);
  assert.match(workbook, /Grade 6 Analysis/);
  assert.match(workbook, /Grade 7 Results/);
  assert.match(workbook, /Grade 7 Analysis/);
  assert.match(workbook, /Grade 6 Top Performers/);
  assert.match(workbook, /Grade 7 Top Performers/);
  assert.match(strFromU8(files["xl/worksheets/sheet1.xml"]), /Learner One/);
  assert.match(strFromU8(files["xl/worksheets/sheet5.xml"]), /Learner Two/);
  assert.match(strFromU8(files["xl/worksheets/sheet4.xml"]), /Learner One/);
});

test("creates one Word document with distinct grade sections", () => {
  const files = unzipSync(buildReportWordDocumentBundle(allGrades));
  const document = strFromU8(files["word/document.xml"]);
  assert.match(document, /Grade 6/);
  assert.match(document, /Grade 7/);
  assert.match(document, /Learner One/);
  assert.match(document, /Learner Two/);
  assert.match(document, /w:type="page"/);
});
