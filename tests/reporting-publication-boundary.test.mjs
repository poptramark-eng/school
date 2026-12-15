import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const read = (path) => readFileSync(new URL(path, import.meta.url), "utf8");

test("Reporting & Publication exposes the pure policy surface through one public API", () => {
  const api = read("../lib/modules/reporting-publication/index.ts");
  for (const symbol of [
    "buildAssessmentAnalytics", "buildConsolidationSnapshot", "buildLearningAreaRankings",
    "validateReportNarrative", "parseReportCandidatePage", "getReportCandidatePageCount",
    "calculateCandidateAverage", "canonicalSnapshotPayload", "calculateSnapshotHash",
    "isSupportedSnapshotHashVersion", "buildSchoolGradeAnalytics"
  ]) assert.ok(api.includes(symbol), "Missing Reporting & Publication export: " + symbol);
});

test("Reporting & Publication domain policies remain framework and persistence independent", () => {
  for (const path of [
    "../lib/modules/reporting-publication/domain/analytics.ts",
    "../lib/modules/reporting-publication/domain/consolidation.ts",
    "../lib/modules/reporting-publication/domain/learning-area-rankings.ts",
    "../lib/modules/reporting-publication/domain/report-narrative.ts",
    "../lib/modules/reporting-publication/domain/report-pagination.ts",
    "../lib/modules/reporting-publication/domain/snapshot-hash.ts",
    "../lib/modules/reporting-publication/domain/school-analytics.ts"
  ]) {
    const source = read(path);
    assert.doesNotMatch(source, /from ["'][^"']*(next|react|prisma|supabase|cloudflare)["']/i, path);
    assert.doesNotMatch(source, /\b(fetch|Request|Response)\b/, path);
    assert.ok(!source.includes("process.env"), path);
  }
});

test("reporting and publication application adapters consume the module public API", () => {
  for (const [path, marker] of [
    ["../app/actions/council-consolidation.ts", "buildConsolidationSnapshot"],
    ["../app/actions/council-report-narrative.ts", "validateReportNarrative"],
    ["../app/actions/council-report-publication.ts", "calculateSnapshotHash"],
    ["../lib/assessments/reports.ts", "buildLearningAreaRankings"],
    ["../lib/schools/published-results.ts", "buildSchoolGradeAnalytics"]
  ]) {
    const source = read(path);
    assert.ok(source.includes(marker), path);
    assert.match(source, /from ["']@\/lib\/modules\/reporting-publication["']/);
    assert.doesNotMatch(source, /from ["'][^"']*modules\/reporting-publication\/(domain|application|infrastructure)\//);
  }
});

test("legacy calculation paths remain compatibility adapters", () => {
  for (const path of [
    "../lib/assessments/analytics.ts", "../lib/assessments/consolidation.ts",
    "../lib/assessments/learning-area-rankings.ts", "../lib/assessments/report-narrative.ts",
    "../lib/assessments/report-pagination.ts", "../lib/assessments/snapshot-hash.ts",
    "../lib/schools/results-analytics.ts"
  ]) {
    const source = read(path);
    assert.match(source, /@deprecated/);
    assert.match(source, /modules\/reporting-publication\/index\.ts/);
  }
});

test("binary export remains an adapter and imports rankings through the public module API", () => {
  const source = read("../lib/assessments/report-export.ts");
  assert.match(source, /from ["']\.\.\/modules\/reporting-publication\/index\.ts["']/);
});
