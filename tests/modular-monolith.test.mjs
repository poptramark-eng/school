import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const read = (path) => readFileSync(new URL(path, import.meta.url), "utf8");

test("Identity & Access exposes a stable public policy contract", () => {
  const entry = read("../lib/modules/identity-access/index.ts");
  for (const symbol of ["hasPermission", "resolveAccessContext", "AccessScope", "AccessUser", "ActiveAccessContext"]) {
    assert.ok(entry.includes(symbol), "Missing public contract export: " + symbol);
  }
  assert.match(entry, /from "\.\/domain\/access"/);
});

test("legacy authorization path remains a compatibility adapter", () => {
  const adapter = read("../lib/authz/access.ts");
  assert.match(adapter, /@deprecated Transitional compatibility adapter/);
  assert.match(adapter, /export \* from "@\/lib\/modules\/identity-access\/domain\/access"/);
});

test("authorization application adapters consume the public module contract", () => {
  for (const path of ["../lib/authz/server.ts", "../lib/authz/repository.ts", "../lib/authz/platform.ts"]) {
    const source = read(path);
    assert.match(source, /from "@\/lib\/modules\/identity-access"/, path + " must use the module public API");
    assert.doesNotMatch(source, /from ["'][^"']*modules\/identity-access\/(domain|application|infrastructure)\//, path + " must not depend on module internals");
  }
});

test("Identity & Access domain policy stays framework and persistence independent", () => {
  const domain = read("../lib/modules/identity-access/domain/access.ts");
  assert.doesNotMatch(domain, /from ["'][^"']*(next|react|prisma|supabase|cloudflare)[^"']*["']/i);
  assert.doesNotMatch(domain, /\b(fetch|Request|Response|process\.env)\b/);
  assert.match(domain, /export function resolveAccessContext/);
  assert.match(domain, /export function hasPermission/);
});
