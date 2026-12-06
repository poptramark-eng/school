import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const source = await readFile(
  new URL("../supabase/functions/send-email/index.ts", import.meta.url),
  "utf8",
);

test("successful Supabase Send Email Hook responses include JSON Content-Type", () => {
  assert.match(
    source,
    /headers:\s*\{\s*"content-type":\s*"application\/json"/,
    "the JSON response helper must set the content type required by Supabase Auth",
  );
  assert.match(
    source,
    /return json\(\{\},\s*200\);/,
    "successful email delivery must return the JSON response helper",
  );
  assert.doesNotMatch(
    source,
    /return new Response\(null,\s*\{\s*status:\s*200\s*\}\)/,
    "a bare empty response is rejected by Supabase Auth after delivery",
  );
});
