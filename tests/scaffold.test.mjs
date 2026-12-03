import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const read = (path) => readFileSync(new URL(path, import.meta.url), "utf8");
const packageJson = JSON.parse(read("../package.json"));

test("uses the school repository and Worker identity", () => {
  assert.equal(packageJson.name, "school");
  assert.match(read("../cloudflare.config.ts"), /name: "school"/);
});

test("uses the approved npm and Node.js toolchain", () => {
  assert.equal(packageJson.packageManager, "npm@12.2.1");
  assert.equal(packageJson.engines.node, ">=24.11.0");
  assert.equal(packageJson.engines.npm, ">=12.2.1");
  assert.equal(packageJson.scripts.test, "node --test");
});

test("declares the accepted application integrations", () => {
  for (const dependency of ["next","react","react-dom","@prisma/client","@prisma/adapter-pg","@supabase/ssr","@supabase/supabase-js"]) {
    assert.ok(packageJson.dependencies[dependency], "Missing dependency: " + dependency);
  }
});

test("configures Prisma Client and defines the physical assessment domain", () => {
  const schema = read("../prisma/schema.prisma");
  assert.match(schema, /provider\s*=\s*"postgresql"/);
  assert.match(schema, /provider\s*=\s*"prisma-client"/);
  assert.match(schema, /runtime\s*=\s*"workerd"/);
  for (const model of ["Council", "School", "Membership", "Assessment", "AssessmentGrade", "AssessmentSchool", "Learner", "AssessmentCandidate", "ImportBatch", "StagedCandidate", "SubmissionRevision", "LearningAreaResult", "PublishedSnapshot", "AuditEvent"]) {
    assert.match(schema, new RegExp("^model\\s+" + model + "\\s*\\{", "m"), "Missing model: " + model);
  }
  assert.match(schema, /enum MarkState/);
  assert.match(schema, /normalizedIdentifier String @unique/);
  assert.match(schema, /@db\.Decimal\(8,3\)/);
});

test("defines reviewed PostgreSQL-only integrity constraints", () => {
  const sql = read("../prisma/migrations/0002_physical_constraints/migration.sql");
  for (const invariant of ["membership_scope_ck", "staged_result_mark_state_ck", "learning_area_result_mark_state_ck", "enforce_learning_area_max_mark", "geography_parent_level_trg", "school_geography_no_overlap_trg", "school_enrolment_no_overlap_trg", "audit_event_append_only_trg"]) {
    assert.ok(sql.includes(invariant), "Missing SQL invariant: " + invariant);
  }
});

test("generates Prisma Client before local development and production builds", () => {
  assert.equal(packageJson.scripts.predev, "npm run db:generate");
  assert.equal(packageJson.scripts.prebuild, "npm run db:generate");
});

test("documents placeholders rather than real credentials", () => {
  const envExample = read("../.env.example");
  assert.match(envExample, /your-project-ref/);
  assert.match(envExample, /sb_publishable_replace_me/);
  assert.match(envExample, /USER:PASSWORD@HOST:PORT/);
  assert.doesNotMatch(envExample, /pg-2f25e04d|avnadmin|poptramark/);
});

import { isAuthorizedSmokeRequest } from "../lib/db-smoke-auth.mjs";

test("protects the read-only database smoke endpoint with a bearer token", () => {
  const token = "test-token-with-enough-entropy";
  const authorized = new Request("https://example.test/api/db-smoke", {
    method: "POST",
    headers: { authorization: "Bearer " + token }
  });
  const missing = new Request("https://example.test/api/db-smoke", { method: "POST" });
  const wrong = new Request("https://example.test/api/db-smoke", {
    method: "POST",
    headers: { authorization: "Bearer wrong-token" }
  });
  const queryToken = new Request("https://example.test/api/db-smoke?token=" + token, { method: "POST" });

  assert.equal(isAuthorizedSmokeRequest(authorized, token), true);
  assert.equal(isAuthorizedSmokeRequest(missing, token), false);
  assert.equal(isAuthorizedSmokeRequest(wrong, token), false);
  assert.equal(isAuthorizedSmokeRequest(queryToken, token), false);
  assert.equal(isAuthorizedSmokeRequest(authorized, ""), false);
});
