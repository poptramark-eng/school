const workerName = process.env.SCHOOL_E2E_WORKER_NAME;
const smokeToken = process.env.DB_SMOKE_TEST_TOKEN;
const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
const publishableKey = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;

if (!workerName || !smokeToken || !supabaseUrl || !publishableKey) {
  throw new Error("The E2E worker name, smoke token and public Supabase configuration are required.");
}

const baseUrl = `https://${workerName}.poptramark.workers.dev`;

async function fetchWhenReady(url) {
  let lastStatus = "no response";
  for (let attempt = 1; attempt <= 15; attempt += 1) {
    try {
      const response = await fetch(url);
      if (![404, 502, 503].includes(response.status)) return response;
      lastStatus = `HTTP ${response.status}`;
    } catch (error) {
      lastStatus = error instanceof Error ? error.name : "network error";
    }

    if (attempt < 15) {
      console.log(`Waiting for the temporary Worker route (${attempt}/15; ${lastStatus}).`);
      await new Promise((resolve) => setTimeout(resolve, 2_000));
    }
  }
  throw new Error(`Temporary Worker route did not become ready within 30 seconds (${lastStatus}).`);
}

async function expectPage(path, expectedText) {
  const response = path === "/" ? await fetchWhenReady(baseUrl + path) : await fetch(baseUrl + path);
  const body = await response.text();
  if (!response.ok || !body.includes(expectedText)) {
    throw new Error(`GET ${path} failed its page check (HTTP ${response.status}).`);
  }
  console.log(`PASS GET ${path}: HTTP ${response.status}`);
}

await expectPage("/", "Assessment management");
await expectPage("/login", "Sign in");

for (const path of ["/api/db-smoke", "/api/prisma-smoke"]) {
  const response = await fetch(baseUrl + path, { method: "POST", redirect: "manual" });
  if (response.status !== 404) {
    throw new Error(`Unauthenticated ${path} should return 404, received HTTP ${response.status}.`);
  }
  console.log(`PASS unauthenticated diagnostic guard ${path}: HTTP 404`);
}

const workspace = await fetch(baseUrl + "/workspace", { redirect: "manual" });
const workspaceLocation = workspace.headers.get("location");
if (![301, 302, 303, 307, 308].includes(workspace.status) ||
    !workspaceLocation || new URL(workspaceLocation, baseUrl).pathname !== "/login") {
  throw new Error("Unauthenticated /workspace did not redirect to /login.");
}
console.log("PASS unauthenticated /workspace redirects to /login");

const platform = await fetch(baseUrl + "/workspace/platform", { redirect: "manual" });
const platformLocation = platform.headers.get("location");
if (![301, 302, 303, 307, 308].includes(platform.status) ||
    !platformLocation || new URL(platformLocation, baseUrl).pathname !== "/login") {
  throw new Error("Unauthenticated /workspace/platform did not redirect to /login.");
}
console.log("PASS unauthenticated /workspace/platform redirects to /login");

const authProbe = await fetch(`${supabaseUrl}/auth/v1/token?grant_type=password`, {
  method: "POST",
  headers: {
    apikey: publishableKey,
    "Content-Type": "application/json",
  },
  body: JSON.stringify({
    email: `runtime-probe-${workerName}@example.invalid`,
    password: "intentionally-invalid-runtime-probe",
  }),
});
if (authProbe.status !== 400) {
  throw new Error(`Supabase Auth password endpoint returned HTTP ${authProbe.status}; expected invalid-credentials HTTP 400.`);
}
console.log("PASS Supabase Auth API reachable (invalid-credentials probe returned HTTP 400)");

for (const check of [
  { path: "/api/db-smoke", name: "node-postgres" },
  { path: "/api/prisma-smoke", name: "Prisma adapter" },
]) {
  const response = await fetch(baseUrl + check.path, {
    method: "POST",
    headers: { Authorization: `Bearer ${smokeToken}` },
  });
  let body;
  try {
    body = await response.json();
  } catch {
    throw new Error(`${check.name} returned a non-JSON response (HTTP ${response.status}).`);
  }
  if (!response.ok || body.status !== "ok" || body.result !== 1 || body.database !== "defaultdb") {
    throw new Error(`${check.name} read-only Hyperdrive query failed (HTTP ${response.status}).`);
  }
  console.log(`PASS ${check.name}: HTTP ${response.status}, database ${body.database}, SELECT 1 = ${body.result}`);
}
