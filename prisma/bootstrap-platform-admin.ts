import "dotenv/config";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../generated/prisma/client";

const connectionString = process.env.DATABASE_URL;
const authUserId = process.env.PLATFORM_ADMIN_AUTH_USER_ID?.trim() ?? "";
const displayName = process.env.PLATFORM_ADMIN_NAME?.trim() ?? "";
const email = process.env.PLATFORM_ADMIN_EMAIL?.trim().toLowerCase() ?? "";
const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

if (!connectionString) throw new Error("DATABASE_URL is required.");
if (!uuidPattern.test(authUserId)) throw new Error("PLATFORM_ADMIN_AUTH_USER_ID must be the UUID of an existing Supabase Auth user.");
if (displayName.length < 2 || displayName.length > 120) throw new Error("PLATFORM_ADMIN_NAME must contain 2 to 120 characters.");
if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new Error("PLATFORM_ADMIN_EMAIL must be a valid email address.");

const prisma = new PrismaClient({
  adapter: new PrismaPg({ connectionString, connectionTimeoutMillis: 8_000, query_timeout: 12_000 })
});

try {
  await prisma.$transaction(async (tx) => {
    const role = await tx.role.findUnique({ where: { code: "PLATFORM_ADMIN" }, select: { id: true } });
    if (!role) throw new Error("Run npm run db:seed:access before bootstrapping the platform administrator.");

    const existingProfile = await tx.appUser.findUnique({ where: { authUserId } });
    if (existingProfile && existingProfile.status !== "ACTIVE") {
      throw new Error("The existing application profile is not active. Resolve its status through an authorised process first.");
    }

    const profile = existingProfile ?? await tx.appUser.create({
      data: { authUserId, displayName, emailSnapshot: email, status: "ACTIVE" }
    });

    const otherPlatformAdmin = await tx.membership.findFirst({
      where: {
        scope: "PLATFORM",
        status: "ACTIVE",
        appUserId: { not: profile.id },
        councilId: null,
        schoolId: null,
        roles: { some: { role: { code: "PLATFORM_ADMIN" } } }
      },
      select: { id: true }
    });
    if (otherPlatformAdmin) throw new Error("An active platform administrator already exists. Use the platform workspace to provision further council administrators.");

    let membership = await tx.membership.findFirst({
      where: { appUserId: profile.id, scope: "PLATFORM", councilId: null, schoolId: null },
      include: { roles: { select: { roleId: true } } }
    });
    let changed = !existingProfile;
    if (!membership) {
      membership = await tx.membership.create({
        data: { appUserId: profile.id, scope: "PLATFORM", status: "ACTIVE" },
        include: { roles: { select: { roleId: true } } }
      });
      changed = true;
    } else if (membership.status !== "ACTIVE") {
      throw new Error("An existing platform membership is not active. Refusing to reactivate it automatically.");
    }

    if (!membership.roles.some((item) => item.roleId === role.id)) {
      await tx.membershipRole.create({ data: { membershipId: membership.id, roleId: role.id } });
      changed = true;
    }

    if (changed) {
      await tx.auditEvent.create({
        data: {
          actorUserId: null,
          scopeType: "PLATFORM",
          scopeId: null,
          action: "PLATFORM_ADMIN_BOOTSTRAPPED",
          resourceType: "MEMBERSHIP",
          resourceId: membership.id,
          reason: "Initial platform administrator created by the explicit operator-controlled bootstrap script.",
          afterRef: { appUserId: profile.id, membershipId: membership.id, roleCode: "PLATFORM_ADMIN" }
        }
      });
    }

    process.stdout.write("Platform administrator bootstrap verified for application user " + profile.id + ".\n");
  });
} finally {
  await prisma.$disconnect();
}