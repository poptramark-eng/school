import type { Prisma, PrismaClient } from "@/generated/prisma/client";
import type { AccessUser } from "@/lib/modules/identity-access/domain/access";

type DatabaseClient = PrismaClient | Prisma.TransactionClient;

const accessProfileSelect = {
  id: true,
  displayName: true,
  emailSnapshot: true,
  status: true,
  memberships: {
    select: {
      id: true,
      scope: true,
      councilId: true,
      schoolId: true,
      status: true,
      startsAt: true,
      endsAt: true,
      council: { select: { id: true, name: true, slug: true, timezone: true, status: true } },
      school: { select: { id: true, name: true, status: true } },
      roles: {
        select: {
          role: {
            select: {
              permissions: { select: { permission: { select: { code: true } } } }
            }
          }
        }
      },
      overrides: {
        select: {
          effect: true,
          resourceScope: true,
          permission: { select: { code: true } }
        }
      }
    }
  }
} satisfies Prisma.AppUserSelect;

export async function findAccessProfile(db: DatabaseClient, authUserId: string) {
  return db.appUser.findUnique({ where: { authUserId }, select: accessProfileSelect });
}

type AccessProfile = NonNullable<Awaited<ReturnType<typeof findAccessProfile>>>;

export function toAccessUser(profile: AccessProfile): AccessUser {
  return {
    id: profile.id,
    status: profile.status,
    memberships: profile.memberships.map((membership) => ({
      id: membership.id,
      scope: membership.scope,
      councilId: membership.councilId,
      schoolId: membership.schoolId,
      status: membership.status,
      startsAt: membership.startsAt,
      endsAt: membership.endsAt,
      council: membership.council,
      school: membership.school,
      roles: membership.roles.map(({ role }) => ({
        permissions: role.permissions.map(({ permission }) => ({ code: permission.code }))
      })),
      overrides: membership.overrides.map((override) => ({
        permission: { code: override.permission.code },
        effect: override.effect,
        resourceScope: override.resourceScope
      }))
    }))
  };
}