import { PrismaPg } from "@prisma/adapter-pg";
import { env } from "cloudflare:workers";
import { PrismaClient } from "@/generated/prisma/client";

/**
 * Create a Prisma client for one server request using the existing Hyperdrive
 * binding. Callers must disconnect it in a finally block.
 */
export function createApplicationPrisma() {
  const adapter = new PrismaPg({
    connectionString: env.HYPERDRIVE.connectionString,
    connectionTimeoutMillis: 8_000,
    query_timeout: 12_000
  });

  return new PrismaClient({ adapter });
}
