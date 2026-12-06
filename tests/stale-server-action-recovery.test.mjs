import assert from "node:assert/strict";
import test from "node:test";
import { recoverFromStaleServerActionChunk } from "../lib/client/stale-server-action-recovery.mjs";

function createBrowser({ status = 404, fetchError, entrySrc = "https://school.example/_next/static/chunks/app-browser-server-action-client-old.js", storedAt = null } = {}) {
  const calls = { fetch: [], reload: 0, storage: [] };
  const browser = {
    document: {
      querySelector(selector) {
        assert.equal(selector, "script#_R_");
        return entrySrc ? { src: entrySrc } : null;
      }
    },
    async fetch(url, options) {
      calls.fetch.push({ url, options });
      if (fetchError) throw fetchError;
      return { status };
    },
    location: {
      href: "https://school.example/forgot-password",
      origin: "https://school.example",
      reload() { calls.reload += 1; }
    },
    sessionStorage: {
      getItem(key) {
        assert.equal(key, "softflix:stale-action-reload-at");
        return storedAt === null ? null : String(storedAt);
      },
      setItem(key, value) {
        calls.storage.push({ key, value });
      }
    }
  };
  return { browser, calls };
}

test("reloads once when a failed Server Action chunk belongs to a replaced deployment", async () => {
  const { browser, calls } = createBrowser({ status: 404 });

  const result = await recoverFromStaleServerActionChunk(
    new TypeError("Failed to fetch dynamically imported module: https://school.example/_next/static/chunks/action.js"),
    browser,
    20_000
  );

  assert.equal(result, "reloading");
  assert.equal(calls.fetch.length, 1);
  assert.deepEqual(calls.fetch[0].options, { method: "HEAD", cache: "no-store" });
  assert.equal(calls.reload, 1);
  assert.deepEqual(calls.storage, [{ key: "softflix:stale-action-reload-at", value: "20000" }]);
});

test("does not reload for a failed Server Action chunk when the current build is still present", async () => {
  const { browser, calls } = createBrowser({ status: 200 });

  const result = await recoverFromStaleServerActionChunk(
    new TypeError("Failed to fetch dynamically imported module"),
    browser,
    20_000
  );

  assert.equal(result, "refresh-required");
  assert.equal(calls.reload, 0);
  assert.equal(calls.storage.length, 0);
});

test("does not reload when the build check cannot reach the server", async () => {
  const { browser, calls } = createBrowser({ fetchError: new Error("offline") });

  const result = await recoverFromStaleServerActionChunk(
    new TypeError("Failed to fetch dynamically imported module"),
    browser,
    20_000
  );

  assert.equal(result, "refresh-required");
  assert.equal(calls.reload, 0);
});

test("does not reload for unrelated Server Action failures", async () => {
  const { browser, calls } = createBrowser({ status: 404 });

  const result = await recoverFromStaleServerActionChunk(
    new Error("Supabase rejected the recovery request"),
    browser,
    20_000
  );

  assert.equal(result, "not-a-chunk-error");
  assert.equal(calls.fetch.length, 0);
  assert.equal(calls.reload, 0);
});

test("does not reload when the entry script is missing or points to another origin", async (t) => {
  for (const entrySrc of [null, "https://assets.example/entry.js"]) {
    await t.test(String(entrySrc), async () => {
      const { browser, calls } = createBrowser({ status: 404, entrySrc });

      const result = await recoverFromStaleServerActionChunk(
        new TypeError("Importing a module script failed"),
        browser,
        20_000
      );

      assert.equal(result, "refresh-required");
      assert.equal(calls.fetch.length, 0);
      assert.equal(calls.reload, 0);
    });
  }
});

test("does not reload repeatedly within the ten-second per-tab guard", async () => {
  const { browser, calls } = createBrowser({ status: 404, storedAt: 15_000 });

  const result = await recoverFromStaleServerActionChunk(
    new TypeError("error loading dynamically imported module"),
    browser,
    20_000
  );

  assert.equal(result, "refresh-required");
  assert.equal(calls.reload, 0);
  assert.equal(calls.storage.length, 0);
});

test("recognizes browser-specific dynamic module import failures", async (t) => {
  for (const message of [
    "Failed to fetch dynamically imported module",
    "error loading dynamically imported module",
    "Importing a module script failed"
  ]) {
    await t.test(message, async () => {
      const { browser, calls } = createBrowser({ status: 200 });
      const result = await recoverFromStaleServerActionChunk(new TypeError(message), browser, 20_000);
      assert.equal(result, "refresh-required");
      assert.equal(calls.fetch.length, 1);
    });
  }
});
