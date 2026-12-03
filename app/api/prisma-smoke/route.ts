import { PrismaPg } from "@prisma/adapter-pg";
import { env } from "cloudflare:workers";
import { PrismaClient } from "@/generated/prisma/client";
import { isAuthorizedSmokeRequest } from "@/lib/db-smoke-auth.mjs";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const smokeToken = (env as typeof env & { DB_SMOKE_TEST_TOKEN?: string }).DB_SMOKE_TEST_TOKEN;
  if (!isAuthorizedSmokeRequest(request, smokeToken)) {
    return new Response("Not found", { status: 404 });
  }

  const adapter = new PrismaPg({
    connectionString: env.HYPERDRIVE.connectionString,
    connectionTimeoutMillis: 8_000,
    query_timeout: 8_000,
  });
  const prisma = new PrismaClient({ adapter });

  try {
    const rows = await prisma.$queryRaw<Array<{ ok: number; database_name: string }>>`
      SELECT 1 AS ok, current_database() AS database_name
    `;
    const row = rows[0];

    return Response.json({
      status: "ok",
      check: "prisma_postgresql_read_only",
      database: row.database_name,
      result: Number(row.ok),
    });
  } catch (error) {
    const failure = error instanceof Error ? error : new Error("Unknown Prisma error");
    console.error("Prisma Hyperdrive smoke check failed", {
      name: failure.name,
      code: "code" in failure ? failure.code : undefined,
    });
    return Response.json(
      { status: "unavailable", error: "prisma_database_query_failed" },
      { status: 503 }
    );
  } finally {
    await prisma.$disconnect().catch((error: unknown) => {
      const failure = error instanceof Error ? error : new Error("Unknown Prisma disconnect error");
      console.error("Prisma smoke client cleanup failed", {
        name: failure.name,
        code: "code" in failure ? failure.code : undefined,
      });
    });
  }
}
