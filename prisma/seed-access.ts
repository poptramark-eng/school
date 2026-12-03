import "dotenv/config";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../generated/prisma/client";

const connectionString = process.env.DATABASE_URL;
if (!connectionString) {
  throw new Error("Set DATABASE_URL to the intended development database before seeding access-control reference data.");
}

const prisma = new PrismaClient({
  adapter: new PrismaPg({
    connectionString,
    connectionTimeoutMillis: 8_000,
    query_timeout: 12_000
  })
});

try {
  const permission = await prisma.permission.upsert({
    where: { code: "council.workspace.read" },
    create: {
      code: "council.workspace.read",
      description: "View the council administration overview and its assessment summary."
    },
    update: {
      description: "View the council administration overview and its assessment summary."
    }
  });

  const role = await prisma.role.upsert({
    where: { code: "COUNCIL_ADMIN" },
    create: {
      code: "COUNCIL_ADMIN",
      name: "Council Administrator",
      description: "Can access the council workspace overview. Additional management permissions are assigned as those workflows are delivered."
    },
    update: {
      name: "Council Administrator",
      description: "Can access the council workspace overview. Additional management permissions are assigned as those workflows are delivered."
    }
  });

  await prisma.rolePermission.upsert({
    where: {
      roleId_permissionId: {
        roleId: role.id,
        permissionId: permission.id
      }
    },
    create: { roleId: role.id, permissionId: permission.id },
    update: {}
  });

  process.stdout.write("Access-control reference data is ready: COUNCIL_ADMIN -> council.workspace.read\n");
} finally {
  await prisma.$disconnect();
}
