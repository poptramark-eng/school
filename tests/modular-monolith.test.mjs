import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { dirname, join, normalize, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";

const read = (path) => readFileSync(new URL(path, import.meta.url), "utf8");
const repositoryRoot = fileURLToPath(new URL("../", import.meta.url));

function sourceFiles(directory, files = []) {
  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    if (["node_modules", ".next", ".cloudflare", ".wrangler", "generated", "dist"].includes(entry.name)) continue;
    const absolute = join(directory, entry.name);
    if (entry.isDirectory()) sourceFiles(absolute, files);
    else if (/\.(?:[cm]?js|tsx?)$/.test(entry.name)) files.push(absolute);
  }
  return files;
}

test("Identity & Access exposes a stable public policy contract", () => {
  const entry = read("../lib/modules/identity-access/index.ts");
  for (const symbol of ["hasPermission", "resolveAccessContext", "AccessScope", "AccessUser", "ActiveAccessContext"]) {
    assert.ok(entry.includes(symbol), "Missing public contract export: " + symbol);
  }
  assert.match(entry, /from "\.\/domain\/access\.ts"/);
});

test("legacy authorization path remains a compatibility adapter", () => {
  const adapter = read("../lib/authz/access.ts");
  assert.ok(adapter.includes("@deprecated Transitional compatibility adapter"));
  assert.ok(adapter.includes('export * from "../modules/identity-access/index.ts"'));
  assert.doesNotMatch(adapter, /modules\/identity-access\/(domain|application|infrastructure)/);
});

test("authorization adapters consume the public module contract", () => {
  for (const path of ["../lib/authz/server.ts", "../lib/authz/repository.ts", "../lib/authz/platform.ts"]) {
    const source = read(path);
    assert.match(source, /from "@\/lib\/modules\/identity-access"/, path + " must use the module public API");
    assert.doesNotMatch(source, /from ["'][^"']*modules\/identity-access\/(domain|application|infrastructure)\//, path + " must not depend on module internals");
  }
});

test("module internals are imported only by their owning module", () => {
  const violations = [];
  const files = sourceFiles(repositoryRoot);
  const importPattern = /(?:from\s*|import\s*\()\s*["']([^"']+)["']/g;

  for (const absolute of files) {
    const sourcePath = relative(repositoryRoot, absolute).split(sep).join("/");
    const sourceModule = sourcePath.match(/^lib\/modules\/([^/]+)\//)?.[1] ?? null;
    const source = readFileSync(absolute, "utf8");
    for (const match of source.matchAll(importPattern)) {
      const specifier = match[1];
      let targetPath = null;
      if (specifier.startsWith("@/")) targetPath = normalize(specifier.slice(2)).split(sep).join("/");
      else if (specifier.startsWith(".")) targetPath = normalize(join(dirname(sourcePath), specifier)).split(sep).join("/");
      if (!targetPath) continue;

      const internal = targetPath.match(/^lib\/modules\/([^/]+)\/(domain|application|infrastructure)(?:\/|$)/);
      if (internal && sourceModule !== internal[1]) {
        violations.push(sourcePath + " -> " + specifier);
      }
    }
  }

  assert.deepEqual(violations, [], "Cross-module internal imports are forbidden");
});

test("Identity & Access domain policy stays framework and persistence independent", () => {
  const domain = read("../lib/modules/identity-access/domain/access.ts");
  assert.doesNotMatch(domain, /from ["'][^"']*(next|react|prisma|supabase|cloudflare)[^"']*["']/i);
  assert.doesNotMatch(domain, /\b(fetch|Request|Response|process\.env)\b/);
  assert.match(domain, /export function resolveAccessContext/);
  assert.match(domain, /export function hasPermission/);
});

test("Organisations & Geography exposes the domain capabilities through one public contract", () => {
  const entry = read("../lib/modules/organisations-geography/index.ts");
  for (const symbol of [
    "planGeographyAssignment",
    "buildSchoolGeographySnapshot",
    "GEOGRAPHY_LEVELS",
    "parseGeographyCsv",
    "getGeographyCsvPreview",
    "KENYA_GEOGRAPHY_SOURCE_VERSION",
    "KENYA_REGIONS",
    "KENYA_COUNTIES",
    "KENYA_SUBCOUNTIES"
  ]) {
    assert.ok(entry.includes(symbol), "Missing Organisations & Geography export: " + symbol);
  }
  assert.match(entry, /from "\.\/domain\/assignment-plan\.ts"/);
  assert.match(entry, /from "\.\/domain\/snapshot\.ts"/);
  assert.match(entry, /from "\.\/domain\/import\.ts"/);
  assert.match(entry, /from "\.\/domain\/kenya-reference\.ts"/);
});

test("geography legacy imports remain thin compatibility adapters", () => {
  for (const path of [
    "../lib/geography/assignment-plan.ts",
    "../lib/geography/snapshot.ts",
    "../lib/geography/import.ts",
    "../lib/geography/kenya-reference.ts"
  ]) {
    const adapter = read(path);
    assert.match(adapter, /@deprecated/);
    assert.ok(adapter.includes('../modules/organisations-geography/index.ts'), path + " must re-export the public module API");
  }
});

test("geography application action uses the public module contract", () => {
  const action = read("../app/actions/geography.ts");
  assert.match(action, /from "@\/lib\/modules\/organisations-geography"/);
  assert.doesNotMatch(action, /from ["'][^"']*lib\/geography\/(?:assignment-plan|snapshot|import)(?:\.ts)?["']/);
});

test("Organisations & Geography domain stays framework and persistence independent", () => {
  for (const path of [
    "../lib/modules/organisations-geography/domain/assignment-plan.ts",
    "../lib/modules/organisations-geography/domain/snapshot.ts",
    "../lib/modules/organisations-geography/domain/import.ts",
    "../lib/modules/organisations-geography/domain/kenya-reference.ts"
  ]) {
    const source = read(path);
    assert.doesNotMatch(source, /from ["'][^"']*(next|react|prisma|supabase|cloudflare)[^"']*["']/i, path);
  }
});

test("Learner Registry exposes identity and register pagination contracts", () => {
  const entry = read("../lib/modules/learner-registry/index.ts");
  for (const symbol of [
    "normalizeLearnerIdentifier",
    "parseSchoolLearnerInput",
    "learnerNamesMatch",
    "SCHOOL_LEARNER_PAGE_SIZE",
    "parseSchoolLearnerPage",
    "getSchoolLearnerPageCount"
  ]) {
    assert.ok(entry.includes(symbol), "Missing Learner Registry export: " + symbol);
  }
  assert.match(entry, /from "\.\/domain\/identity\.ts"/);
  assert.match(entry, /from "\.\/domain\/pagination\.ts"/);
});

test("legacy learner identity and pagination paths remain compatibility adapters", () => {
  const validation = read("../lib/schools/validation.ts");
  assert.match(validation, /from "\.\.\/modules\/learner-registry\/index\.ts"/);
  const pagination = read("../lib/schools/learner-pagination.ts");
  assert.match(pagination, /@deprecated/);
  assert.ok(pagination.includes('../modules/learner-registry/index.ts'));
});

test("learner application services consume the public module contract", () => {
  for (const path of ["../lib/schools/learner-enrolment-service.ts", "../lib/schools/learner-workspace.ts"]) {
    const source = read(path);
    assert.match(source, /from "@\/lib\/modules\/learner-registry"/, path + " must use the module public API");
    assert.doesNotMatch(source, /from ["'][^"']*modules\/learner-registry\/(domain|application|infrastructure)\//);
  }
});

test("Learner Registry domain stays framework and persistence independent", () => {
  for (const path of [
    "../lib/modules/learner-registry/domain/identity.ts",
    "../lib/modules/learner-registry/domain/pagination.ts"
  ]) {
    const source = read(path);
    assert.doesNotMatch(source, /from ["'][^"']*(next|react|prisma|supabase|cloudflare)[^"']*["']/i, path);
  }
});

test("Learner Registry owns the enrolment decision policy", () => {
  const entry = read("../lib/modules/learner-registry/index.ts");
  assert.ok(entry.includes("decideLearnerEnrolment"));
  assert.ok(entry.includes("LearnerEnrolmentSnapshot"));
  assert.ok(entry.includes("LearnerEnrolmentDecision"));
  const service = read("../lib/schools/learner-enrolment-service.ts");
  assert.match(service, /decideLearnerEnrolment/);
  assert.match(service, /from "@\/lib\/modules\/learner-registry"/);
});

test("Learner Registry enrolment policy stays framework and persistence independent", () => {
  const source = read("../lib/modules/learner-registry/domain/enrolment.ts");
  assert.doesNotMatch(source, /from ["'][^"']*(next|react|prisma|supabase|cloudflare)[^"']*["']/i);
  assert.doesNotMatch(source, /\b(fetch|Request|Response)\b/);
  assert.ok(!source.includes("process.env"));
});


test("Assessment Operations exposes result validation through its public contract", () => {
  const entry = read("../lib/modules/assessment-operations/index.ts");
  for (const symbol of ["parseManualResultInput", "getCandidateCompleteness", "ManualResultInput"]) {
    assert.ok(entry.includes(symbol), "Missing Assessment Operations export: " + symbol);
  }
  assert.match(entry, /from "\.\/domain\/result-validation\.ts"/);
});

test("legacy school validation remains a compatibility adapter for result policy", () => {
  const validation = read("../lib/schools/validation.ts");
  assert.match(validation, /from "\.\.\/modules\/assessment-operations\/index\.ts"/);
  assert.match(validation, /from "\.\.\/modules\/learner-registry\/index\.ts"/);
});

test("assessment result application adapters consume the public module contract", () => {
  for (const path of ["../app/actions/school-results.ts", "../app/actions/school-results-batch.ts"]) {
    const source = read(path);
    assert.match(source, /from "@\/lib\/modules\/assessment-operations"/, path + " must use the public module API");
    assert.doesNotMatch(source, /from ["'][^"']*modules\/assessment-operations\/(domain|application|infrastructure)\//);
  }
});

test("Assessment Operations domain validation stays framework and persistence independent", () => {
  const source = read("../lib/modules/assessment-operations/domain/result-validation.ts");
  assert.doesNotMatch(source, /from ["'][^"']*(next|react|prisma|supabase|cloudflare)["']/i);
  assert.doesNotMatch(source, /\\b(fetch|Request|Response|process\\.env)\\b/);
});

test("Assessment Operations exposes candidate selection policies through its public contract", () => {
  const entry = read("../lib/modules/assessment-operations/index.ts");
  for (const symbol of [
    "validateCandidateSelectionBatchInput",
    "validateCandidateSelectionGradeEligibility",
    "validateCandidateSelectionEnrolmentEligibility",
    "validateCandidateSelectionStreamEligibility",
    "validateNoExistingCandidateSelection",
    "CandidateSelection"
  ]) {
    assert.ok(entry.includes(symbol), "Missing Assessment Operations export: " + symbol);
  }
  assert.match(entry, /from "\.\/domain\/candidate-selection\.ts"/);
});

test("bulk candidate selection application action consumes the public module contract", () => {
  const action = read("../app/actions/school-learners.ts");
  assert.match(action, /from "@\/lib\/modules\/assessment-operations"/);
  assert.doesNotMatch(action, /from ["'][^"']*modules\/assessment-operations\/(domain|application|infrastructure)\//);
});

test("Assessment Operations candidate selection domain stays framework and persistence independent", () => {
  const source = read("../lib/modules/assessment-operations/domain/candidate-selection.ts");
  assert.doesNotMatch(source, /from ["'][^"']*(next|react|prisma|supabase|cloudflare)["']/i);
  assert.doesNotMatch(source, /\b(fetch|Request|Response|process\.env)\b/);
});

test("Assessment Management exposes configuration recovery through its public contract", () => {
  const entry = read("../lib/modules/assessment-management/index.ts");
  assert.ok(entry.includes("getAssessmentConfigurationReopenBlocker"));
  assert.ok(entry.includes("AssessmentConfigurationReopenBlocker"));
  assert.match(entry, /from "\.\/domain\/configuration\.ts"/);
});

test("assessment configuration application action consumes the public module contract", () => {
  const action = read("../app/actions/assessment-configuration.ts");
  assert.match(action, /getAssessmentConfigurationReopenBlocker/);
  assert.match(action, /from "@\/lib\/modules\/assessment-management"/);
  assert.doesNotMatch(action, /from ["'][^"']*modules\/assessment-management\/(domain|application|infrastructure)\//);
});

test("Assessment Management configuration recovery policy stays framework and persistence independent", () => {
  const source = read("../lib/modules/assessment-management/domain/configuration.ts");
  assert.doesNotMatch(source, /from ["'][^"']*(next|react|prisma|supabase|cloudflare)["']/i);
  assert.doesNotMatch(source, /\b(fetch|Request|Response|process\.env)\b/);
});


test("Assessment Management exposes school-grade scope planning through its public contract", () => {
  const entry = read("../lib/modules/assessment-management/index.ts");
  assert.ok(entry.includes("planAssessmentSchoolGradeScopeChange"));
  assert.ok(entry.includes("AssessmentSchoolGradeScopeBlocker"));
  assert.ok(entry.includes("AssessmentSchoolGradeScopePlan"));
  assert.match(entry, /from "\.\/domain\/configuration\.ts"/);
});

test("school-grade scope application action consumes the Assessment Management public contract", () => {
  const action = read("../app/actions/assessment-configuration.ts");
  assert.match(action, /planAssessmentSchoolGradeScopeChange/);
  assert.match(action, /from "@\/lib\/modules\/assessment-management"/);
  assert.doesNotMatch(action, /from ["'][^"']*modules\/assessment-management\/(domain|application|infrastructure)\//);
});

test("Assessment Management school-grade scope policy stays framework and persistence independent", () => {
  const source = read("../lib/modules/assessment-management/domain/configuration.ts");
  assert.doesNotMatch(source, /from ["'][^"']*(next|react|prisma|supabase|cloudflare)["']/i);
  assert.doesNotMatch(source, /\b(fetch|Request|Response|process\.env)\b/);
});
