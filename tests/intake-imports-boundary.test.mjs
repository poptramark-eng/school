import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
const read = (path) => readFileSync(new URL(path, import.meta.url), "utf8");

test("Intake & Imports public API exposes its domain policies", () => {
  const api = read("../lib/modules/intake-imports/index.ts");
  for (const symbol of ["parseXlsxWorkbook","parseWorkbookMark","resolveWorkbookIdentity","suggestWorkbookSheetMapping","candidateScopeKey","findDuplicateSourceRowConflicts","hasCompleteSheetClassification","isLearningAreaAssigned"]) {
    assert.ok(api.includes(symbol), "Missing export: " + symbol);
  }
});

test("Intake & Imports domain remains framework and persistence independent", () => {
  for (const path of [
    "../lib/modules/intake-imports/domain/xlsx.ts","../lib/modules/intake-imports/domain/validation.ts",
    "../lib/modules/intake-imports/domain/identity-match.ts","../lib/modules/intake-imports/domain/mapping-suggestions.ts",
    "../lib/modules/intake-imports/domain/council-reconciliation.ts","../lib/modules/intake-imports/domain/teacher-scope.ts"
  ]) {
    const source = read(path);
    assert.doesNotMatch(source, /from ["'][^"']*(next|react|prisma|supabase|cloudflare)["']/i, path);
    assert.doesNotMatch(source, /\b(fetch|Request|Response)\b/, path);
    assert.ok(!source.includes("process.env"), path);
  }
});

test("application import adapters use the public Intake & Imports API", () => {
  for (const path of ["../app/actions/council-imports.ts","../app/actions/school-imports.ts","../lib/imports/council-workspace.ts","../lib/imports/workspace.ts"]) {
    const source = read(path);
    assert.match(source, /from ["']@\/lib\/modules\/intake-imports["']/);
    assert.doesNotMatch(source, /from ["']@\/lib\/imports\/(xlsx|validation|identity-match|mapping-suggestions|council-reconciliation|teacher-scope)["']/);
  }
});

test("legacy import policy paths are compatibility adapters", () => {
  for (const path of ["../lib/imports/xlsx.ts","../lib/imports/validation.ts","../lib/imports/identity-match.ts","../lib/imports/mapping-suggestions.ts","../lib/imports/council-reconciliation.ts","../lib/imports/teacher-scope.ts"]) {
    const source = read(path);
    assert.match(source, /@deprecated/);
    assert.match(source, /modules\/intake-imports\/index\.ts/);
  }
});
