import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const read = (path) => readFileSync(new URL(path, import.meta.url), "utf8");

test("Competency & Rubric Governance exposes its public policy API", () => {
  const entry = read("../lib/modules/competency-rubrics/index.ts");
  for (const symbol of [
    "buildCriterionScopedRubric", "hasSameCriterionScope",
    "validateRubricDescriptors", "validateNumericRubricBands",
    "resolveAssessmentRubric", "createAssessmentRubricOverride",
    "KJSEA_2026_NUMERIC_BANDS", "RubricProvenance", "RubricDefinition"
  ]) assert.ok(entry.includes(symbol), "Missing rubric module export: " + symbol);
});

test("rubric domain policy remains framework and persistence independent", () => {
  const source = read("../lib/modules/competency-rubrics/domain/rubrics.ts");
  assert.doesNotMatch(source, /from ["'][^"']*(next|react|prisma|supabase|cloudflare)["']/i);
  assert.doesNotMatch(source, /\b(fetch|Request|Response)\b/);
  assert.ok(!source.includes("process.env"));
});

test("rubric server action uses the module public API", () => {
  const source = read("../app/actions/assessment-rubrics.ts");
  assert.match(source, /from "@\/lib\/modules\/competency-rubrics"/);
  assert.doesNotMatch(source, /from ["'][^"']*modules\/competency-rubrics\/(domain|application|infrastructure)\//);
});

test("legacy rubric path remains a compatibility adapter", () => {
  const source = read("../lib/assessments/rubrics.ts");
  assert.match(source, /@deprecated/);
  assert.match(source, /modules\/competency-rubrics\/index\.ts/);
});

test("rubric governance documents provenance and does not imply descriptor redistribution rights", () => {
  const inventory = read("../docs/research/2026-12-11-kicd-cre-rubric-source-inventory.md");
  assert.match(inventory, /Rights status/);
  assert.match(inventory, /Do not copy, paraphrase at scale, OCR, cache, or redistribute KICD rubric descriptor tables/);
  const moduleApi = read("../lib/modules/competency-rubrics/index.ts");
  assert.match(moduleApi, /enforce source-rights constraints before persisting or reproducing descriptors/);
});
