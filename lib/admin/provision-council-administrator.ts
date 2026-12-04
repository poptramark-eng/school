import type { PrismaClient } from "@/generated/prisma/client";
import { hasPermission, resolveAccessContext } from "@/lib/authz/access";
import { findAccessProfile, toAccessUser } from "@/lib/authz/repository";
import type { parseCouncilAdminProvisionInput } from "@/lib/admin/validation";

export type CouncilAdminProvisionInput = NonNullable<ReturnType<typeof parseCouncilAdminProvisionInput>>;
export type CouncilAdminProvisionOutcome =
  | "success"
  | "forbidden"
  | "council_unavailable"
  | "configuration_missing"
  | "profile_inactive"
  | "membership_not_active"
  | "ambiguous_membership"
  | "already_provisioned";

export async function provisionCouncilAdministratorForActor(
  prisma: PrismaClient,
  actorAuthUserId: string,
  parsed: CouncilAdminProvisionInput
): Promise<CouncilAdminProvisionOutcome> {
  return prisma.$transaction(async (tx) => {
    const actor = await findAccessProfile(tx, actorAuthUserId);
    if (!actor || actor.status !== "ACTIVE") return "forbidden" as const;
    const actorContext = resolveAccessContext(toAccessUser(actor), { type: "PLATFORM" });
    if (!actorContext || !hasPermission(actorContext, "platform.users.provision")) return "forbidden" as const;

    const council = await tx.council.findUnique({
      where: { id: parsed.councilId },
      select: { id: true, status: true }
    });
    if (!council || council.status !== "ACTIVE") return "council_unavailable" as const;

    const role = await tx.role.findUnique({ where: { code: "COUNCIL_ADMIN" }, select: { id: true } });
    if (!role) return "configuration_missing" as const;

    const existingProfile = await tx.appUser.findUnique({ where: { authUserId: parsed.authUserId } });
    if (existingProfile && existingProfile.status !== "ACTIVE") return "profile_inactive" as const;
    const profile = existingProfile ?? await tx.appUser.create({
      data: {
        authUserId: parsed.authUserId,
        displayName: parsed.displayName,
        emailSnapshot: parsed.email,
        status: "ACTIVE"
      }
    });

    const memberships = await tx.membership.findMany({
      where: { appUserId: profile.id, scope: "COUNCIL", councilId: parsed.councilId, schoolId: null },
      select: { id: true, status: true, startsAt: true, endsAt: true }
    });
    if (memberships.length > 1) return "ambiguous_membership" as const;

    let membership = memberships[0];
    let membershipCreated = false;
    if (membership) {
      const now = new Date();
      if (
        membership.status !== "ACTIVE" ||
        (membership.startsAt && membership.startsAt > now) ||
        (membership.endsAt && membership.endsAt <= now)
      ) return "membership_not_active" as const;
    } else {
      membership = await tx.membership.create({
        data: { appUserId: profile.id, scope: "COUNCIL", councilId: parsed.councilId, status: "ACTIVE" },
        select: { id: true, status: true, startsAt: true, endsAt: true }
      });
      membershipCreated = true;
    }

    const existingRole = await tx.membershipRole.findUnique({
      where: { membershipId_roleId: { membershipId: membership.id, roleId: role.id } },
      select: { membershipId: true }
    });
    if (existingRole) return "already_provisioned" as const;

    await tx.membershipRole.create({ data: { membershipId: membership.id, roleId: role.id } });

    if (!existingProfile) {
      await tx.auditEvent.create({
        data: {
          actorUserId: actor.id,
          scopeType: "PLATFORM",
          scopeId: null,
          action: "APPLICATION_USER_PROVISIONED",
          resourceType: "APP_USER",
          resourceId: profile.id,
          reason: parsed.reason,
          afterRef: { appUserId: profile.id, authUserId: parsed.authUserId }
        }
      });
    }

    await tx.auditEvent.create({
      data: {
        actorUserId: actor.id,
        scopeType: "COUNCIL",
        scopeId: parsed.councilId,
        action: "COUNCIL_ADMIN_PROVISIONED",
        resourceType: "MEMBERSHIP",
        resourceId: membership.id,
        reason: parsed.reason,
        afterRef: {
          appUserId: profile.id,
          membershipId: membership.id,
          roleCode: "COUNCIL_ADMIN",
          membershipCreated
        }
      }
    });
    return "success" as const;
  }, { isolationLevel: "Serializable" });
}
