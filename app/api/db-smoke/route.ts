import { env } from "cloudflare:workers";
import { Client } from "pg";
import { isAuthorizedSmokeRequest } from "@/lib/db-smoke-auth.mjs";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const smokeToken = (env as typeof env & { DB_SMOKE_TEST_TOKEN?: string }).DB_SMOKE_TEST_TOKEN;
  if (!isAuthorizedSmokeRequest(request, smokeToken)) {
    return new Response("Not found", { status: 404 });
  }

  const client = new Client({
    connectionString: env.HYPERDRIVE.connectionString,
    connectionTimeoutMillis: 8_000,
    query_timeout: 8_000,
  });

  try {
    await client.connect();
    const result = await client.query(
      "SELECT 1 AS ok, current_database() AS database_name, CURRENT_TIMESTAMP AS server_time"
    );

    return Response.json({
      status: "ok",
      check: "postgresql_read_only",
      database: result.rows[0].database_name,
      serverTime: result.rows[0].server_time,
      result: result.rows[0].ok,
    });
  } catch (error) {
    const failure = error instanceof Error ? error : new Error("Unknown database error");
    console.error("Hyperdrive smoke check failed", {
      name: failure.name,
      code: "code" in failure ? failure.code : undefined,
    });
    return Response.json(
      { status: "unavailable", error: "database_connectivity_failed" },
      { status: 503 }
    );
  } finally {
    await client.end().catch(() => undefined);
  }
}
