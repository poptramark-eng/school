"use server";

import { redirect } from "next/navigation";
import { createClient } from "@supabase/supabase-js";
import { revalidatePath } from "next/cache";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { createApplicationPrisma } from "@/lib/db/prisma";
import { hasPermission, resolveAccessContext } from "@/lib/authz/access";
import { findAccessProfile, toAccessUser } from "@/lib/authz/repository";
import { getApplicationUrl } from "@/lib/app-url";
import { getInvitationFailureCode } from "@/lib/auth/invitation-errors";

function createUnauthenticatedSupabaseClient() {
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const publishableKey = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  if (!supabaseUrl || !publishableKey) {
    throw new Error("Public Supabase configuration is missing for invitation recovery.");
  }
  return createClient(supabaseUrl, publishableKey, {
    auth: { autoRefreshToken: false, persistSession: false, detectSessionInUrl: false }
  });
}

function invitationRedirectUrl(invitationId: string): string {
  const url = new URL("/auth/accept-invite?next=/reset-password", getApplicationUrl());
  url.searchParams.set("invitation_id", invitationId);
  return url.toString();
}

export type PlatformInvitationResult = { ok: true; message: "administrator_assigned" | "invitation_sent" | "invitation_reissued" } | { ok: false; code: string };

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

async function inviteOrganisationAdministrator(formData: FormData, scope: "COUNCIL" | "SCHOOL"): Promise<PlatformInvitationResult> {
  const organisationId = String(formData.get("organisationId") ?? "").trim();
  const displayName = String(formData.get("displayName") ?? "").trim().replace(/\s+/g, " ");
  const email = String(formData.get("email") ?? "").trim().toLowerCase();
  const reason = String(formData.get("reason") ?? "").trim();
  if (!UUID_PATTERN.test(organisationId) || displayName.length < 2 || displayName.length > 120 ||
      email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || reason.length < 8 || reason.length > 500) {
    return { ok: false, code: "invalid_invitation" };
  }

  const supabase = await createSupabaseServerClient();
  const { data: { user }, error } = await supabase.auth.getUser();
  if (error || !user) redirect("/login");

  const prisma = createApplicationPrisma();
  let invitedAuthUserId: string | null = null;
  let reissueClaim: { invitationId: string; expiresAt: Date; previousStatus: "PENDING" | "REVOKED" | "EXPIRED"; previousExpiresAt: Date } | null = null;
  let reissueProviderAccepted = false;
  try {
    const preflight = await prisma.$transaction(async (tx) => {
      const actor = await findAccessProfile(tx, user.id);
      if (!actor || actor.status !== "ACTIVE") return { error: "forbidden" as const };
      const context = resolveAccessContext(toAccessUser(actor), { type: "PLATFORM" });
      if (!context || !hasPermission(context, "platform.users.provision")) return { error: "forbidden" as const };

      const organisation = scope === "COUNCIL"
        ? await tx.council.findFirst({ where: { id: organisationId, status: "ACTIVE" }, select: { id: true, name: true } })
        : await tx.school.findFirst({ where: { id: organisationId, status: "ACTIVE" }, select: { id: true, name: true } });
      if (!organisation) return { error: "organisation_unavailable" as const };

      const existingProfiles = await tx.appUser.findMany({
        where: { emailSnapshot: { equals: email, mode: "insensitive" } },
        take: 2,
        select: { id: true, status: true, authUserId: true }
      });
      if (existingProfiles.length > 1) return { error: "ambiguous_profile" as const };
      const existingProfile = existingProfiles[0] ?? null;
      if (existingProfile && existingProfile.status !== "ACTIVE") return { error: "profile_inactive" as const };

      const roleCode = scope === "COUNCIL" ? "COUNCIL_ADMIN" : "SCHOOL_ADMIN";
      const role = await tx.role.findUnique({ where: { code: roleCode }, select: { id: true } });
      if (!role) return { error: "role_unavailable" as const };

      if (existingProfile) {
        const memberships = await tx.membership.findMany({
          where: {
            appUserId: existingProfile.id,
            scope,
            councilId: scope === "COUNCIL" ? organisationId : null,
            schoolId: scope === "SCHOOL" ? organisationId : null
          },
          select: {
            id: true,
            status: true,
            roles: { where: { roleId: role.id }, select: { membershipId: true } },
            user: { select: { authUserId: true, displayName: true, emailSnapshot: true } },
            identityInvitation: {
              select: {
                id: true,
                email: true,
                normalizedEmail: true,
                displayName: true,
                authUserId: true,
                scope: true,
                schoolId: true,
                councilId: true,
                status: true,
                expiresAt: true,
                role: { select: { code: true } }
              }
            }
          }
        });
        if (memberships.length > 1) return { error: "ambiguous_membership" as const };
        const membership = memberships[0] ?? null;

        if (membership && (membership.status === "INVITED" || membership.status === "REVOKED" || membership.status === "EXPIRED")) {
          const current = membership.identityInvitation;
          const invitationStateMatches = current && (
            (membership.status === "INVITED" && (current.status === "PENDING" || current.status === "EXPIRED")) ||
            (membership.status === "REVOKED" && current.status === "REVOKED") ||
            (membership.status === "EXPIRED" && current.status === "EXPIRED")
          );
          if (!current || current.status === "ACCEPTED" || !membership.user.authUserId ||
              current.authUserId !== membership.user.authUserId ||
              current.authUserId !== existingProfile.authUserId ||
              !membership.user.emailSnapshot ||
              current.normalizedEmail !== membership.user.emailSnapshot.toLowerCase() ||
              current.normalizedEmail !== email ||
              current.scope !== scope ||
              current.schoolId !== (scope === "SCHOOL" ? organisationId : null) ||
              current.councilId !== (scope === "COUNCIL" ? organisationId : null) ||
              current.role.code !== roleCode ||
              !membership.roles.length ||
              !invitationStateMatches) {
            return { error: "membership_not_active" as const };
          }

          const now = new Date();
          const reservedUntil = new Date(Math.max(
            now.getTime() + 24 * 60 * 60 * 1000,
            current.expiresAt.getTime() + 60 * 1000
          ));
          // Prisma Date values have millisecond precision while PostgreSQL
          // timestamptz(6) can retain microseconds. Compare within the observed
          // millisecond bucket, preserving an optimistic concurrency guard.
          const expiresAtStart = new Date(current.expiresAt.getTime());
          const expiresAtEnd = new Date(expiresAtStart.getTime() + 1);
          const claimed = await tx.identityInvitation.updateMany({
            where: {
              id: current.id,
              membershipId: membership.id,
              scope,
              councilId: scope === "COUNCIL" ? organisationId : null,
              schoolId: scope === "SCHOOL" ? organisationId : null,
              status: current.status,
              expiresAt: { gte: expiresAtStart, lt: expiresAtEnd }
            },
            data: { status: "PENDING", expiresAt: reservedUntil }
          });
          if (claimed.count !== 1) return { error: "membership_not_active" as const };
          return {
            actorId: actor.id,
            roleId: role.id,
            roleCode,
            organisationName: organisation.name,
            existingProfileId: existingProfile.id,
            reissue: {
              invitationId: current.id,
              membershipId: membership.id,
              authUserId: existingProfile.authUserId,
              email: current.email,
              displayName: current.displayName,
              expiresAt: reservedUntil,
              previousExpiresAt: current.expiresAt,
              previousStatus: current.status as "PENDING" | "EXPIRED" | "REVOKED",
              previousMembershipStatus: membership.status
            }
          } as const;
        }

        if (membership && membership.status !== "ACTIVE") return { error: "membership_not_active" as const };
        if (membership?.roles.length) return { error: "already_provisioned" as const };
        return { actorId: actor.id, roleId: role.id, roleCode, organisationName: organisation.name, existingProfileId: existingProfile.id };
      }

      await tx.identityInvitation.updateMany({
        where: {
          normalizedEmail: email,
          scope,
          councilId: scope === "COUNCIL" ? organisationId : null,
          schoolId: scope === "SCHOOL" ? organisationId : null,
          status: "PENDING",
          expiresAt: { lte: new Date() }
        },
        data: { status: "EXPIRED" }
      });
      const pending = await tx.identityInvitation.findFirst({
        where: {
          normalizedEmail: email,
          scope,
          councilId: scope === "COUNCIL" ? organisationId : null,
          schoolId: scope === "SCHOOL" ? organisationId : null,
          status: "PENDING",
          expiresAt: { gt: new Date() }
        },
        select: { id: true }
      });
      if (pending) return { error: "already_invited" as const };
      return { actorId: actor.id, roleId: role.id, roleCode, organisationName: organisation.name, existingProfileId: null as string | null };
    }, { isolationLevel: "Serializable" });

    if ("error" in preflight && typeof preflight.error === "string") return { ok: false, code: preflight.error };

    if ("reissue" in preflight && preflight.reissue) {
      const reissue = preflight.reissue;
      reissueClaim = { invitationId: reissue.invitationId, expiresAt: reissue.expiresAt, previousStatus: reissue.previousStatus, previousExpiresAt: reissue.previousExpiresAt };
      const admin = createSupabaseAdminClient();
      const existingAuthUser = await admin.auth.admin.getUserById(reissue.authUserId);
      if (existingAuthUser.error || !existingAuthUser.data.user) {
        await prisma.identityInvitation.updateMany({
          where: { id: reissue.invitationId, status: "PENDING", expiresAt: reissue.expiresAt },
          data: { status: reissue.previousStatus, expiresAt: reissue.previousExpiresAt }
        });
        return { ok: false, code: "reissue_failed" };
      }

      let deliveryError: unknown = null;
      if (existingAuthUser.data.user.email_confirmed_at) {
        const recoveryClient = createUnauthenticatedSupabaseClient();
        const recovery = await recoveryClient.auth.resetPasswordForEmail(reissue.email, {
          redirectTo: invitationRedirectUrl(reissue.invitationId)
        });
        deliveryError = recovery.error;
        if (!deliveryError) reissueProviderAccepted = true;
      } else {
        // The existing Auth identity was created by the invite flow. Use the
        // admin invite endpoint to issue a fresh invite token for that identity;
        // the public resend endpoint only handles signup/email-change OTPs.
        const resent = await admin.auth.admin.inviteUserByEmail(reissue.email, {
          data: {
            display_name: reissue.displayName,
            organisation_name: preflight.organisationName,
            role_name: scope === "SCHOOL" ? "School administrator" : "Council administrator"
          },
          redirectTo: invitationRedirectUrl(reissue.invitationId)
        });
        deliveryError = resent.error;
        if (!deliveryError && resent.data.user?.id === reissue.authUserId) {
          reissueProviderAccepted = true;
        } else if (resent.data.user && resent.data.user.id !== reissue.authUserId) {
          await admin.auth.admin.deleteUser(resent.data.user.id).catch(() => undefined);
          await prisma.identityInvitation.updateMany({
            where: { id: reissue.invitationId, status: "PENDING", expiresAt: reissue.expiresAt },
            data: { status: reissue.previousStatus, expiresAt: reissue.previousExpiresAt }
          });
          return { ok: false, code: "invitation_identity_mismatch" };
        }
      }

      if (deliveryError || !reissueProviderAccepted) {
        await prisma.identityInvitation.updateMany({
          where: { id: reissue.invitationId, status: "PENDING", expiresAt: reissue.expiresAt },
          data: { status: reissue.previousStatus, expiresAt: reissue.previousExpiresAt }
        });
        const failure = getInvitationFailureCode(deliveryError);
        return { ok: false, code: failure === "email_rate_limited" ? failure : "reissue_failed" };
      }

      const completed = await prisma.$transaction(async (tx) => {
        const actor = await findAccessProfile(tx, user.id);
        if (!actor || actor.status !== "ACTIVE") return false;
        const context = resolveAccessContext(toAccessUser(actor), { type: "PLATFORM" });
        if (!context || !hasPermission(context, "platform.users.provision")) return false;
        const activeOrganisation = scope === "COUNCIL"
          ? await tx.council.findFirst({ where: { id: organisationId, status: "ACTIVE" }, select: { id: true } })
          : await tx.school.findFirst({ where: { id: organisationId, status: "ACTIVE" }, select: { id: true } });
        if (!activeOrganisation) return false;

        const current = await tx.identityInvitation.findFirst({
          where: { id: reissue.invitationId, membershipId: reissue.membershipId, status: "PENDING", expiresAt: reissue.expiresAt },
          select: { id: true }
        });
        if (!current) return false;
        const membershipReactivated = await tx.membership.updateMany({
          where: { id: reissue.membershipId, status: reissue.previousMembershipStatus },
          data: { status: "INVITED" }
        });
        if (membershipReactivated.count !== 1) return false;
        await tx.auditEvent.create({
          data: {
            actorUserId: actor.id,
            scopeType: scope,
            scopeId: organisationId,
            action: preflight.roleCode + "_INVITATION_REISSUED",
            resourceType: "MEMBERSHIP",
            resourceId: reissue.membershipId,
            reason,
            afterRef: {
              invitationId: reissue.invitationId,
              membershipId: reissue.membershipId,
              roleCode: preflight.roleCode,
              email: reissue.email,
              previousInvitationStatus: reissue.previousStatus,
              previousMembershipStatus: reissue.previousMembershipStatus,
              previousExpiresAt: reissue.previousExpiresAt.toISOString(),
              expiresAt: reissue.expiresAt.toISOString()
            }
          }
        });
        return true;
      }, { isolationLevel: "Serializable" });

      if (!completed) {
        await prisma.identityInvitation.updateMany({
          where: { id: reissue.invitationId, status: "PENDING", expiresAt: reissue.expiresAt },
          data: { status: reissue.previousStatus, expiresAt: reissue.previousExpiresAt }
        }).catch(() => undefined);
        return { ok: false, code: "reissue_failed" };
      }
      revalidatePath("/workspace/platform");
      revalidatePath("/workspace");
      return { ok: true, message: "invitation_reissued" };
    }

    if (preflight.existingProfileId) {
      await prisma.$transaction(async (tx) => {
        const actor = await findAccessProfile(tx, user.id);
        if (!actor || actor.status !== "ACTIVE") throw new Error("actor_access_changed");
        const context = resolveAccessContext(toAccessUser(actor), { type: "PLATFORM" });
        if (!context || !hasPermission(context, "platform.users.provision")) throw new Error("actor_access_changed");

        const activeOrganisation = scope === "COUNCIL"
          ? await tx.council.findFirst({ where: { id: organisationId, status: "ACTIVE" }, select: { id: true } })
          : await tx.school.findFirst({ where: { id: organisationId, status: "ACTIVE" }, select: { id: true } });
        if (!activeOrganisation) throw new Error("organisation_unavailable");

        const profile = await tx.appUser.findFirst({
          where: { id: preflight.existingProfileId!, status: "ACTIVE" },
          select: { id: true }
        });
        if (!profile) throw new Error("profile_no_longer_active");
        const memberships = await tx.membership.findMany({
          where: {
            appUserId: profile.id,
            scope,
            councilId: scope === "COUNCIL" ? organisationId : null,
            schoolId: scope === "SCHOOL" ? organisationId : null
          },
          select: { id: true, status: true, roles: { where: { roleId: preflight.roleId }, select: { membershipId: true } } }
        });
        if (memberships.length > 1) throw new Error("ambiguous_membership");
        let membership = memberships[0];
        if (membership && membership.status !== "ACTIVE") throw new Error("membership_not_active");
        if (membership?.roles.length) throw new Error("already_provisioned");
        if (!membership) {
          membership = await tx.membership.create({
            data: {
              appUserId: profile.id,
              scope,
              councilId: scope === "COUNCIL" ? organisationId : null,
              schoolId: scope === "SCHOOL" ? organisationId : null,
              status: "ACTIVE"
            },
            select: { id: true, status: true, roles: { select: { membershipId: true } } }
          });
        }
        await tx.membershipRole.create({ data: { membershipId: membership.id, roleId: preflight.roleId } });
        await tx.auditEvent.create({
          data: {
            actorUserId: actor.id,
            scopeType: scope,
            scopeId: organisationId,
            action: "ORGANISATION_ADMINISTRATOR_ASSIGNED",
            resourceType: "MEMBERSHIP",
            resourceId: membership.id,
            reason,
            afterRef: { membershipId: membership.id, roleCode: preflight.roleCode, email, existingAccount: true }
          }
        });
        return;
      }, { isolationLevel: "Serializable" });

      revalidatePath("/workspace/platform");
      revalidatePath("/workspace");
      return { ok: true, message: "administrator_assigned" };
    }

    const admin = createSupabaseAdminClient();
    const invitationId = crypto.randomUUID();
    const invited = await admin.auth.admin.inviteUserByEmail(email, {
      data: {
        display_name: displayName,
        organisation_name: preflight.organisationName,
        role_name: scope === "SCHOOL" ? "School administrator" : "Council administrator"
      },
      redirectTo: invitationRedirectUrl(invitationId)
    });
    if (invited.error || !invited.data.user) {
      if (invited.data.user?.id) {
        try {
          await admin.auth.admin.deleteUser(invited.data.user.id);
        } catch (cleanupError) {
          console.error("Rejected administrator invitation identity cleanup failed", {
            name: cleanupError && typeof cleanupError === "object" && "name" in cleanupError ? String(cleanupError.name) : "UnknownError"
          });
        }
      }
      return { ok: false, code: getInvitationFailureCode(invited.error) };
    }
    invitedAuthUserId = invited.data.user.id;

    await prisma.$transaction(async (tx) => {
      const actor = await findAccessProfile(tx, user.id);
      if (!actor || actor.status !== "ACTIVE") throw new Error("actor_access_changed");
      const context = resolveAccessContext(toAccessUser(actor), { type: "PLATFORM" });
      if (!context || !hasPermission(context, "platform.users.provision")) throw new Error("actor_access_changed");

      const activeOrganisation = scope === "COUNCIL"
        ? await tx.council.findFirst({ where: { id: organisationId, status: "ACTIVE" }, select: { id: true } })
        : await tx.school.findFirst({ where: { id: organisationId, status: "ACTIVE" }, select: { id: true } });
      if (!activeOrganisation) throw new Error("organisation_unavailable");

      const existing = await tx.appUser.findFirst({
        where: { emailSnapshot: { equals: email, mode: "insensitive" } },
        select: { id: true }
      });
      if (existing) throw new Error("profile_already_exists");

      const profile = await tx.appUser.create({
        data: { authUserId: invitedAuthUserId!, displayName, emailSnapshot: email, status: "ACTIVE" },
        select: { id: true }
      });
      const membership = await tx.membership.create({
        data: {
          appUserId: profile.id,
          scope,
          councilId: scope === "COUNCIL" ? organisationId : null,
          schoolId: scope === "SCHOOL" ? organisationId : null,
          status: "INVITED"
        },
        select: { id: true }
      });
      await tx.membershipRole.create({ data: { membershipId: membership.id, roleId: preflight.roleId } });
      const invitation = await tx.identityInvitation.create({
        data: {
          id: invitationId,
          email, normalizedEmail: email, displayName, scope,
          councilId: scope === "COUNCIL" ? organisationId : null,
          schoolId: scope === "SCHOOL" ? organisationId : null,
          roleId: preflight.roleId,
          membershipId: membership.id,
          invitedByAppUserId: actor.id,
          authUserId: invitedAuthUserId!,
          status: "PENDING",
          expiresAt: new Date(Date.now() + 60 * 60 * 1000)
        },
        select: { id: true }
      });
      await tx.auditEvent.create({
        data: {
          actorUserId: actor.id,
          scopeType: scope,
          scopeId: organisationId,
          action: "IDENTITY_INVITATION_SENT",
          resourceType: "IDENTITY_INVITATION",
          resourceId: invitation.id,
          reason,
          afterRef: { invitationId: invitation.id, membershipId: membership.id, roleCode: preflight.roleCode, email }
        }
      });
      return;
    }, { isolationLevel: "Serializable" });

    invitedAuthUserId = null;
    revalidatePath("/workspace/platform");
    revalidatePath("/workspace");
    return { ok: true, message: "invitation_sent" };
  } catch (caught) {
    if (caught && typeof caught === "object" && "digest" in caught) throw caught;
    if (reissueClaim) {
      await prisma.identityInvitation.updateMany({
        where: { id: reissueClaim.invitationId, status: "PENDING", expiresAt: reissueClaim.expiresAt },
        data: { status: reissueClaim.previousStatus, expiresAt: reissueClaim.previousExpiresAt }
      }).catch(() => undefined);
    }
    if (invitedAuthUserId) {
      try { await createSupabaseAdminClient().auth.admin.deleteUser(invitedAuthUserId); }
      catch { console.error("Auth invitation rollback failed"); }
    }
    const message = caught instanceof Error ? caught.message : "";
    if (message === "actor_access_changed") return { ok: false, code: "forbidden" };
    if (message === "organisation_unavailable") return { ok: false, code: "organisation_unavailable" };
    if (message === "profile_already_exists") return { ok: false, code: "ambiguous_profile" };
    if (message === "profile_no_longer_active") return { ok: false, code: "profile_inactive" };
    if (message === "ambiguous_membership") return { ok: false, code: "ambiguous_membership" };
    if (message === "membership_not_active") return { ok: false, code: "membership_not_active" };
    if (message === "already_provisioned") return { ok: false, code: "already_provisioned" };
    const code = caught && typeof caught === "object" ? (caught as { code?: unknown }).code : undefined;
    console.error("Organisation administrator invitation failed", { code: typeof code === "string" ? code : "UNKNOWN" });
    return { ok: false, code: "invite_failed" };
  } finally {
    await prisma.$disconnect().catch(() => undefined);
  }
}

export async function inviteCouncilAdministrator(formData: FormData): Promise<PlatformInvitationResult> {
  return inviteOrganisationAdministrator(formData, "COUNCIL");
}
export async function inviteSchoolAdministrator(formData: FormData): Promise<PlatformInvitationResult> {
  return inviteOrganisationAdministrator(formData, "SCHOOL");
}


export async function revokePendingAdministratorInvitation(formData: FormData): Promise<void> {
  const invitationId = String(formData.get("invitationId") ?? "").trim();
  const reason = String(formData.get("reason") ?? "").trim();
  if (!UUID_PATTERN.test(invitationId) || reason.length < 8 || reason.length > 500) {
    redirect("/workspace/platform?error=invalid_invitation_revocation");
  }

  const supabase = await createSupabaseServerClient();
  const { data: { user }, error } = await supabase.auth.getUser();
  if (error || !user) redirect("/login");

  const prisma = createApplicationPrisma();
  try {
    const outcome = await prisma.$transaction(async (tx) => {
      const actor = await findAccessProfile(tx, user.id);
      if (!actor || actor.status !== "ACTIVE") return "forbidden" as const;
      const context = resolveAccessContext(toAccessUser(actor), { type: "PLATFORM" });
      if (!context || !hasPermission(context, "platform.users.provision")) return "forbidden" as const;

      const invitation = await tx.identityInvitation.findUnique({
        where: { id: invitationId },
        select: {
          id: true, email: true, scope: true, councilId: true, schoolId: true,
          status: true, expiresAt: true, membershipId: true,
          role: { select: { code: true } },
          membership: {
            select: {
              id: true, status: true, scope: true, councilId: true, schoolId: true,
              roles: { select: { role: { select: { code: true } } } }
            }
          }
        }
      });
      if (!invitation) return "invitation_not_found" as const;
      const expectedRoleCode = invitation.scope === "COUNCIL" ? "COUNCIL_ADMIN" :
        invitation.scope === "SCHOOL" ? "SCHOOL_ADMIN" : null;
      if (!expectedRoleCode || invitation.role.code !== expectedRoleCode) return "invitation_not_administrator" as const;
      if (invitation.status !== "PENDING") return "invitation_not_pending" as const;
      if (!invitation.membership || invitation.membership.status !== "INVITED" ||
          !invitation.membership.roles.some((item) => item.role.code === expectedRoleCode) ||
          invitation.membership.scope !== invitation.scope ||
          invitation.membership.councilId !== invitation.councilId ||
          invitation.membership.schoolId !== invitation.schoolId) {
        return "invitation_state_conflict" as const;
      }

      const now = new Date();
      const expired = invitation.expiresAt <= now;
      await tx.identityInvitation.update({
        where: { id: invitation.id },
        data: { status: expired ? "EXPIRED" : "REVOKED" }
      });
      await tx.membership.update({
        where: { id: invitation.membership.id },
        data: { status: expired ? "EXPIRED" : "REVOKED" }
      });
      await tx.auditEvent.create({
        data: {
          actorUserId: actor.id,
          scopeType: invitation.scope,
          scopeId: invitation.councilId ?? invitation.schoolId,
          action: expired ? "IDENTITY_INVITATION_EXPIRED" : "IDENTITY_INVITATION_REVOKED",
          resourceType: "IDENTITY_INVITATION",
          resourceId: invitation.id,
          reason: expired ? "Invitation had expired before the administrator attempted to revoke it." : reason,
          beforeRef: { invitationStatus: "PENDING", membershipStatus: "INVITED" },
          afterRef: {
            invitationStatus: expired ? "EXPIRED" : "REVOKED",
            membershipStatus: expired ? "EXPIRED" : "REVOKED",
            email: invitation.email,
            membershipId: invitation.membership.id
          }
        }
      });
      return expired ? "expired" as const : "revoked" as const;
    }, { isolationLevel: "Serializable" });

    revalidatePath("/workspace/platform");
    revalidatePath("/workspace");
    if (outcome === "revoked") redirect("/workspace/platform?invitationRevoked=1");
    if (outcome === "expired") redirect("/workspace/platform?error=invitation_expired");
    redirect("/workspace/platform?error=" + outcome);
  } catch (caught) {
    if (caught && typeof caught === "object" && "digest" in caught) throw caught;
    const code = caught && typeof caught === "object" ? (caught as { code?: unknown }).code : undefined;
    console.error("Pending administrator invitation revocation failed", {
      code: typeof code === "string" ? code : "UNKNOWN"
    });
    redirect("/workspace/platform?error=invitation_revocation_failed");
  } finally {
    await prisma.$disconnect().catch(() => undefined);
  }
}
