import { Client } from "pg";

interface SmokeEnv {
  HYPERDRIVE: {
    connectionString: string;
  };
  DB_SMOKE_TEST_TOKEN?: string;
}

export default {
  async fetch(request: Request, env: SmokeEnv): Promise<Response> {
    const expectedToken = env.DB_SMOKE_TEST_TOKEN;
    const authorization = request.headers.get("authorization");

    if (
      request.method !== "POST" ||
      !expectedToken ||
      authorization !== `Bearer ${expectedToken}`
    ) {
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
        "SELECT 1 AS ok, current_database() AS database_name"
      );

      return Response.json({
        status: "ok",
        check: "hyperdrive_postgresql_read_only",
        database: result.rows[0].database_name,
        result: Number(result.rows[0].ok),
      });
    } catch (error) {
      const failure = error instanceof Error ? error : new Error("Unknown database error");
      console.error("Temporary Hyperdrive smoke check failed", {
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
  },
};
