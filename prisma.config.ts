import "dotenv/config";
import { defineConfig } from "prisma/config";

const schemaOnlyFallback = "postgresql://placeholder:placeholder@localhost:5432/placeholder";

export default defineConfig({
  schema: "prisma/schema.prisma",
  migrations: { path: "prisma/migrations" },
  datasource: {
    // Schema generation/validation need no live connection. Database commands
    // require an explicitly supplied DATABASE_URL.
    url: process.env.DATABASE_URL ?? schemaOnlyFallback
  }
});
