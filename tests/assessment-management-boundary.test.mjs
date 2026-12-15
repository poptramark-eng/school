import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const read = (path) => readFileSync(new URL(path, import.meta.url), "utf8");

test("Assessment Management public API owns setup, creation and lifecycle policies", () => {
  const entry = read("../lib/modules/assessment-management/index.ts");
  for (const symbol of [
    "parseCouncilLocalDateTime", "parseAssessmentWindow", "normaliseLearningArea",
    "parseSchoolGradeSelections", "isAssessmentConfigurationComplete",
    "parseAssessmentLearningAreaScoring", "getAssessmentOpenBlocker",
    "getAssessmentCloseBlocker", "ASSESSMENT_GRADE_OPTIONS",
    "parseCreateAssessmentInput", "slugifyAssessment"
  ]) assert.ok(entry.includes(symbol), "Missing public API export: " + symbol);
});

test("Assessment Management domain remains framework and persistence independent", () => {
  for (const path of [
    "../lib/modules/assessment-management/domain/configuration.ts",
    "../lib/modules/assessment-management/domain/lifecycle.ts",
    "../lib/modules/assessment-management/domain/validation.ts"
  ]) {
    const source = read(path);
    assert.doesNotMatch(source, /from ["'][^"']*(next|react|prisma|supabase|cloudflare)["']/i, path);
    assert.doesNotMatch(source, /\b(fetch|Request|Response)\b/);
    assert.ok(!source.includes("process.env"));
  }
});

test("assessment transport adapters consume only the public module contract", () => {
  for (const [path, symbol] of [
    ["../app/actions/assessment-configuration.ts", "parseAssessmentWindow"],
    ["../app/actions/assessment-lifecycle.ts", "getAssessmentOpenBlocker"],
    ["../app/actions/assessments.ts", "parseCreateAssessmentInput"],
    ["../app/actions/assessment-lifecycle.ts", "buildSchoolGeographySnapshot"]
  ]) {
    const source = read(path);
    assert.ok(source.includes(symbol));
    assert.match(source, /from "@\/lib\/modules\/assessment-management"/);
    assert.doesNotMatch(source, /from ["'][^"']*modules\/assessment-management\/(domain|application|infrastructure)\//);
  }
});

test("legacy assessment policy paths remain compatibility adapters", () => {
  for (const path of [
    "../lib/assessments/configuration.ts",
    "../lib/assessments/lifecycle.ts",
    "../lib/assessments/validation.ts"
  ]) {
    const source = read(path);
    assert.match(source, /@deprecated/);
    assert.match(source, /modules\/assessment-management\/index\.ts/);
  }
});
