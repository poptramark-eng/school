"use server";

import { createSupabaseServerClient } from "@/lib/supabase/server";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { createApplicationPrisma } from "@/lib/db/prisma";
import { hasPermission, resolveAccessContext } from "@/lib/authz/access";
import { findAccessProfile, toAccessUser } from "@/lib/authz/repository";

export type PlatformLifecycleResult =
  | { ok: true; message: string; warning?: string }
  | { ok: false; code: string };

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

async function currentPlatformActor() {
  const supabase = await createSupabaseServerClient();
  const { data: { user }, error } = await supabase.auth.getUser();
  if (error || !user) return null;
  return user;
}

function hasPlatformAdministrationPermission(profile: Awaited<ReturnType<typeof findAccessProfile>>) {
  if (!profile || profile.status !== "ACTIVE") return false;
  const context = resolveAccessContext(toAccessUser(profile), { type: "PLATFORM" });
  return Boolean(context && hasPermission(context, "platform.users.provision"));
}

export async function updatePlatformAccountStatus(formData: FormData): Promise<PlatformLifecycleResult> {
  const appUserId = String(formData.get("appUserId") ?? "").trim();
  const transition = String(formData.get("transition") ?? "");
  const reason = String(formData.get("reason") ?? "").trim();
  const confirmation = String(formData.get("confirmation") ?? "").trim();
  if (!UUID_PATTERN.test(appUserId) || !["SUSPEND", "REACTIVATE", "OFFBOARD"].includes(transition) ||
      reason.length < 8 || reason.length > 500) {
    return { ok: false, code: "invalid_account_lifecycle_input" };
  }
  if (transition === "OFFBOARD" && confirmation !== "OFFBOARD") {
    return { ok: false, code: "offboarding_confirmation_required" };
  }

  const authUser = await currentPlatformActor();
  if (!authUser) return { ok: false, code: "unauthenticated" };

  const prisma = createApplicationPrisma();
  try {
    if (transition === "REACTIVATE") {
      const preflight = await prisma.$transaction(async (tx) => {
        const actor = await findAccessProfile(tx, authUser.id);
        if (!actor || !hasPlatformAdministrationPermission(actor)) {
          return { ok: false as const, code: "forbidden" as const };
        }
        if (actor.id === appUserId) {
          return { ok: false as const, code: "cannot_change_own_account" as const };
        }
        const target = await tx.appUser.findUnique({
          where: { id: appUserId },
          select: { id: true, authUserId: true, status: true }
        });
        if (!target) return { ok: false as const, code: "account_not_found" as const };
        if (target.status !== "SUSPENDED") return { ok: false as const, code: "account_not_suspended" as const };
        if (!target.authUserId) return { ok: false as const, code: "account_identity_missing" as const };
        return { ok: true as const, authUserId: target.authUserId };
      });
      if (!preflight.ok) return { ok: false, code: preflight.code };

      const admin = createSupabaseAdminClient();
      const unbanned = await admin.auth.admin.updateUserById(preflight.authUserId, { ban_duration: "none" });
      if (unbanned.error) {
        console.error("Platform account Auth reactivation failed", { code: unbanned.error.code ?? "UNKNOWN" });
        return { ok: false, code: "account_auth_reactivation_failed" };
      }
    }

    const outcome = await prisma.$transaction(async (tx) => {
      const actor = await findAccessProfile(tx, authUser.id);
      if (!actor || !hasPlatformAdministrationPermission(actor)) return "forbidden" as const;
      if (actor.id === appUserId) return "cannot_change_own_account" as const;

      const target = await tx.appUser.findUnique({
        where: { id: appUserId },
        select: {
          id: true, authUserId: true, status: true,
          memberships: {
            select: {
              id: true, scope: true, councilId: true, schoolId: true, status: true,
              startsAt: true, endsAt: true,
              roles: { select: { role: { select: { code: true } } } },
              council: { select: { status: true } },
              school: { select: { status: true } }
            }
          }
        }
      });
      if (!target) return "account_not_found" as const;
      if (transition === "OFFBOARD") {
        if (target.status !== "ACTIVE" && target.status !== "SUSPENDED") return "account_not_offboardable" as const;
      } else {
        const expectedStatus = transition === "SUSPEND" ? "ACTIVE" : "SUSPENDED";
        if (target.status !== expectedStatus) return transition === "SUSPEND" ? "account_not_active" as const : "account_not_suspended" as const;
      }

      const now = new Date();
      const effectiveMemberships = target.memberships.filter((membership) =>
        membership.status === "ACTIVE" &&
        (!membership.startsAt || membership.startsAt <= now) &&
        (!membership.endsAt || membership.endsAt > now) &&
        (membership.scope === "PLATFORM" ||
          (membership.scope === "COUNCIL" && membership.council?.status === "ACTIVE") ||
          (membership.scope === "SCHOOL" && membership.school?.status === "ACTIVE"))
      );
      if (target.status === "ACTIVE" && transition === "SUSPEND" &&
          effectiveMemberships.some((membership) => membership.scope === "PLATFORM" &&
            membership.roles.some((item) => item.role.code === "PLATFORM_ADMIN"))) {
        const remainingPlatformAdmins = await tx.membership.count({
          where: {
            scope: "PLATFORM", status: "ACTIVE", appUserId: { not: target.id },
            roles: { some: { role: { code: "PLATFORM_ADMIN" } } },
            user: { is: { status: "ACTIVE" } },
            AND: [
              { OR: [{ startsAt: null }, { startsAt: { lte: now } }] },
              { OR: [{ endsAt: null }, { endsAt: { gt: now } }] }
            ]
          }
        });
        if (remainingPlatformAdmins < 1) return "last_active_platform_admin" as const;
      }

      if ((transition === "OFFBOARD" || transition === "SUSPEND") && target.status === "ACTIVE") {
        for (const membership of effectiveMemberships) {
          const adminRoleCode = membership.scope === "PLATFORM" ? "PLATFORM_ADMIN" :
            membership.scope === "COUNCIL" ? "COUNCIL_ADMIN" :
            membership.scope === "SCHOOL" ? "SCHOOL_ADMIN" : null;
          if (!adminRoleCode || !membership.roles.some((item) => item.role.code === adminRoleCode)) continue;
          const remainingAdmins = await tx.membership.count({
            where: {
              id: { not: membership.id },
              appUserId: { not: target.id },
              scope: membership.scope,
              councilId: membership.councilId,
              schoolId: membership.schoolId,
              status: "ACTIVE",
              roles: { some: { role: { code: adminRoleCode } } },
              user: { is: { status: "ACTIVE" } },
              AND: [
                { OR: [{ startsAt: null }, { startsAt: { lte: now } }] },
                { OR: [{ endsAt: null }, { endsAt: { gt: now } }] }
              ]
            }
          });
          if (remainingAdmins < 1) {
            return membership.scope === "PLATFORM" ? "last_active_platform_admin" as const : "last_active_organisation_admin" as const;
          }
        }
      }

      if (transition === "OFFBOARD") {
        const membershipsToRevoke = target.memberships.filter((membership) =>
          membership.status === "ACTIVE" || membership.status === "SUSPENDED" || membership.status === "INVITED"
        );
        const membershipIds = membershipsToRevoke.map((membership) => membership.id);
        const pendingInvitations = membershipIds.length
          ? await tx.identityInvitation.findMany({
              where: { membershipId: { in: membershipIds }, status: "PENDING" },
              select: { id: true, membershipId: true, email: true, scope: true, councilId: true, schoolId: true }
            })
          : [];

        for (const invitation of pendingInvitations) {
          await tx.identityInvitation.update({ where: { id: invitation.id }, data: { status: "REVOKED" } });
          await tx.auditEvent.create({
            data: {
              actorUserId: actor.id,
              scopeType: invitation.scope,
              scopeId: invitation.councilId ?? invitation.schoolId,
              action: "IDENTITY_INVITATION_REVOKED",
              resourceType: "IDENTITY_INVITATION",
              resourceId: invitation.id,
              reason,
              beforeRef: { status: "PENDING" },
              afterRef: { status: "REVOKED", email: invitation.email, offboardedAppUserId: target.id }
            }
          });
        }

        for (const membership of membershipsToRevoke) {
          await tx.membership.update({ where: { id: membership.id }, data: { status: "REVOKED" } });
          await tx.auditEvent.create({
            data: {
              actorUserId: actor.id,
              scopeType: membership.scope,
              scopeId: membership.councilId ?? membership.schoolId,
              action: "MEMBERSHIP_REVOKED",
              resourceType: "MEMBERSHIP",
              resourceId: membership.id,
              reason,
              beforeRef: { status: membership.status, roleCodes: membership.roles.map((item) => item.role.code) },
              afterRef: { status: "REVOKED", roleCodes: membership.roles.map((item) => item.role.code), accountOffboarding: true }
            }
          });
        }
      }

      const nextStatus = transition === "SUSPEND" ? "SUSPENDED" :
        transition === "OFFBOARD" ? "INACTIVE" : "ACTIVE";
      await tx.appUser.update({ where: { id: target.id }, data: { status: nextStatus } });
      await tx.auditEvent.create({
        data: {
          actorUserId: actor.id,
          scopeType: "PLATFORM",
          scopeId: null,
          action: transition === "SUSPEND" ? "APPLICATION_ACCOUNT_SUSPENDED" :
            transition === "OFFBOARD" ? "APPLICATION_ACCOUNT_OFFBOARDED" : "APPLICATION_ACCOUNT_REACTIVATED",
          resourceType: "APP_USER",
          resourceId: target.id,
          reason,
          beforeRef: { status: target.status },
          afterRef: { status: nextStatus, authUserId: target.authUserId }
        }
      });
      return "success" as const;
    }, { isolationLevel: "Serializable" });

    if (outcome !== "success") return { ok: false, code: outcome };
    if (transition === "SUSPEND" || transition === "OFFBOARD") {
      const targetForBan = await prisma.appUser.findUnique({
        where: { id: appUserId },
        select: { authUserId: true }
      });
      if (!targetForBan?.authUserId) {
        return {
          ok: true,
          message: transition === "OFFBOARD" ? "account_offboarded" : "account_suspended",
          warning: "Application access is blocked, but the identity provider could not be updated because the profile disappeared."
        };
      }
      const admin = createSupabaseAdminClient();
      const banned = await admin.auth.admin.updateUserById(
        targetForBan.authUserId,
        { ban_duration: "876000h" }
      );
      if (banned.error) {
        console.error("Platform account Auth ban failed; application access remains blocked", { code: banned.error.code ?? "UNKNOWN" });
        return {
          ok: true,
          message: transition === "OFFBOARD" ? "account_offboarded" : "account_suspended",
          warning: "Application access is blocked. The identity provider could not apply its sign-in ban; existing sessions are still denied by application authorization."
        };
      }
    }

    return { ok: true, message: transition === "SUSPEND" ? "account_suspended" :
      transition === "OFFBOARD" ? "account_offboarded" : "account_reactivated" };
  } catch (caught) {
    const code = caught && typeof caught === "object" ? (caught as { code?: unknown }).code : undefined;
    console.error("Platform account lifecycle action failed", { code: typeof code === "string" ? code : "UNKNOWN" });
    return { ok: false, code: "account_lifecycle_failed" };
  } finally {
    await prisma.$disconnect().catch(() => undefined);
  }
}

export async function updatePlatformMembershipStatus(formData: FormData): Promise<PlatformLifecycleResult> {
  const membershipId = String(formData.get("membershipId") ?? "").trim();
  const transition = String(formData.get("transition") ?? "");
  const reason = String(formData.get("reason") ?? "").trim();
  if (!UUID_PATTERN.test(membershipId) || !["SUSPEND", "REVOKE", "REACTIVATE"].includes(transition) ||
      reason.length < 8 || reason.length > 500) {
    return { ok: false, code: "invalid_membership_lifecycle_input" };
  }

  const authUser = await currentPlatformActor();
  if (!authUser) return { ok: false, code: "unauthenticated" };
  const prisma = createApplicationPrisma();
  try {
    const outcome = await prisma.$transaction(async (tx) => {
      const actor = await findAccessProfile(tx, authUser.id);
      if (!actor || !hasPlatformAdministrationPermission(actor)) return "forbidden" as const;

      const membership = await tx.membership.findUnique({
        where: { id: membershipId },
        select: {
          id: true, appUserId: true, scope: true, councilId: true, schoolId: true,
          status: true, startsAt: true, endsAt: true,
          roles: { select: { role: { select: { code: true } } } },
          user: { select: { status: true } },
          council: { select: { status: true } },
          school: { select: { status: true } }
        }
      });
      if (!membership) return "membership_not_found" as const;
      if (membership.appUserId === actor.id) return "cannot_change_own_membership" as const;
      if (membership.status === "INVITED") return "use_invitation_management" as const;

      const expectedStatus = transition === "REACTIVATE" ? "SUSPENDED" : "ACTIVE";
      if (transition === "REVOKE" && membership.status === "SUSPENDED") {
        // A suspended membership can be permanently revoked without restoring access.
      } else if (membership.status !== expectedStatus) {
        return transition === "REACTIVATE" ? "membership_not_suspended" as const : "membership_not_active" as const;
      }

      const adminRoleCode = membership.scope === "PLATFORM" ? "PLATFORM_ADMIN" :
        membership.scope === "COUNCIL" ? "COUNCIL_ADMIN" :
        membership.scope === "SCHOOL" ? "SCHOOL_ADMIN" : null;
      const carriesAdminRole = Boolean(adminRoleCode && membership.roles.some((item) => item.role.code === adminRoleCode));

      const now = new Date();
      const membershipIsEffective = membership.status === "ACTIVE" &&
        membership.user.status === "ACTIVE" &&
        (!membership.startsAt || membership.startsAt <= now) &&
        (!membership.endsAt || membership.endsAt > now) &&
        (membership.scope === "PLATFORM" ||
          (membership.scope === "COUNCIL" && membership.council?.status === "ACTIVE") ||
          (membership.scope === "SCHOOL" && membership.school?.status === "ACTIVE"));

      if (transition !== "REACTIVATE" && membershipIsEffective && carriesAdminRole) {
        const remainingAdmins = await tx.membership.count({
          where: {
            id: { not: membership.id },
            appUserId: { not: membership.appUserId },
            scope: membership.scope,
            councilId: membership.councilId,
            schoolId: membership.schoolId,
            status: "ACTIVE",
            roles: { some: { role: { code: adminRoleCode! } } },
            user: { is: { status: "ACTIVE" } },
            AND: [
              { OR: [{ startsAt: null }, { startsAt: { lte: now } }] },
              { OR: [{ endsAt: null }, { endsAt: { gt: now } }] }
            ]
          }
        });
        if (remainingAdmins < 1) {
          return membership.scope === "PLATFORM" ? "last_active_platform_admin" as const : "last_active_organisation_admin" as const;
        }
      }

      if (transition === "REACTIVATE") {
        const now = new Date();
        if ((membership.startsAt && membership.startsAt > now) || (membership.endsAt && membership.endsAt <= now)) {
          return "membership_outside_effective_period" as const;
        }
        if (membership.scope === "COUNCIL" && membership.council?.status !== "ACTIVE") return "organisation_unavailable" as const;
        if (membership.scope === "SCHOOL" && membership.school?.status !== "ACTIVE") return "organisation_unavailable" as const;
        const targetUser = await tx.appUser.findUnique({ where: { id: membership.appUserId }, select: { status: true } });
        if (targetUser?.status !== "ACTIVE") return "membership_account_not_active" as const;
      }

      const nextStatus = transition === "SUSPEND" ? "SUSPENDED" : transition === "REVOKE" ? "REVOKED" : "ACTIVE";
      await tx.membership.update({ where: { id: membership.id }, data: { status: nextStatus } });
      await tx.auditEvent.create({
        data: {
          actorUserId: actor.id,
          scopeType: membership.scope,
          scopeId: membership.councilId ?? membership.schoolId,
          action: transition === "SUSPEND" ? "MEMBERSHIP_SUSPENDED" : transition === "REVOKE" ? "MEMBERSHIP_REVOKED" : "MEMBERSHIP_REACTIVATED",
          resourceType: "MEMBERSHIP",
          resourceId: membership.id,
          reason,
          beforeRef: { status: membership.status, roleCodes: membership.roles.map((item) => item.role.code) },
          afterRef: { status: nextStatus, roleCodes: membership.roles.map((item) => item.role.code) }
        }
      });
      return "success" as const;
    }, { isolationLevel: "Serializable" });

    if (outcome !== "success") return { ok: false, code: outcome };
    return { ok: true, message: transition === "SUSPEND" ? "membership_suspended" : transition === "REVOKE" ? "membership_revoked" : "membership_reactivated" };
  } catch (caught) {
    const code = caught && typeof caught === "object" ? (caught as { code?: unknown }).code : undefined;
    console.error("Platform membership lifecycle action failed", { code: typeof code === "string" ? code : "UNKNOWN" });
    return { ok: false, code: "membership_lifecycle_failed" };
  } finally {
    await prisma.$disconnect().catch(() => undefined);
  }
}
