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
  assert.match(entry, /from "\.\/domain\/access"/);
});

test("legacy authorization path remains a compatibility adapter", () => {
  const adapter = read("../lib/authz/access.ts");
  assert.ok(adapter.includes('export * from "../modules/identity-access/index.ts"'));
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
