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

test("assessment transport adapters consume public module contracts", () => {
  for (const [path, symbol, moduleName] of [
    ["../app/actions/assessment-configuration.ts", "parseAssessmentWindow", "assessment-management"],
    ["../app/actions/assessment-lifecycle.ts", "getAssessmentOpenBlocker", "assessment-management"],
    ["../app/actions/assessments.ts", "parseCreateAssessmentInput", "assessment-management"],
    ["../app/actions/assessment-lifecycle.ts", "buildSchoolGeographySnapshot", "organisations-geography"]
  ]) {
    const source = read(path);
    assert.ok(source.includes(symbol));
    assert.ok(source.includes('from "@/lib/modules/' + moduleName + '"'), path + " must use " + moduleName + " public API");
    assert.doesNotMatch(source, /from ["'][^"']*modules\/(assessment-management|organisations-geography)\/(domain|application|infrastructure)\//);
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
