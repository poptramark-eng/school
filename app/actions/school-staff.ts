function invitationRedirectUrl(invitationId: string): string {
  const url = new URL("/auth/accept-invite?next=/reset-password", getApplicationUrl());
  url.searchParams.set("invitation_id", invitationId);
  return url.toString();
}

"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { createApplicationPrisma } from "@/lib/db/prisma";
import { hasPermission, resolveAccessContext } from "@/lib/authz/access";
import { findAccessProfile, toAccessUser } from "@/lib/authz/repository";
import { parseSchoolTeacherInput } from "@/lib/schools/staff-validation";
import { getApplicationUrl } from "@/lib/app-url";
import { getInvitationFailureCode } from "@/lib/auth/invitation-errors";

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export async function inviteSchoolTeacher(formData: FormData): Promise<void> {
  const schoolId = String(formData.get("schoolId") ?? "");
  const parsed = parseSchoolTeacherInput({ displayName: formData.get("displayName"), email: formData.get("email") });
  if (!UUID_PATTERN.test(schoolId)) redirect("/workspace");
  if (!parsed) redirect("/workspace/schools/" + schoolId + "/staff?error=invalid_input");

  const supabase = await createSupabaseServerClient();
  const { data: { user }, error } = await supabase.auth.getUser();
  if (error || !user) redirect("/login");

  const prisma = createApplicationPrisma();
  let invitedAuthUserId: string | null = null;
  let identityInvitationId: string | null = null;
  try {
    const actor = await findAccessProfile(prisma, user.id);
    if (!actor || actor.status !== "ACTIVE") redirect("/workspace/schools/" + schoolId + "/staff?error=forbidden");
    const context = resolveAccessContext(toAccessUser(actor), { type: "SCHOOL", schoolId });
    if (!context || !hasPermission(context, "school.staff.manage")) {
      redirect("/workspace/schools/" + schoolId + "/staff?error=forbidden");
    }

    const school = await prisma.school.findFirst({ where: { id: schoolId, status: "ACTIVE" }, select: { id: true, name: true } });
    if (!school) redirect("/workspace/schools/" + schoolId + "/staff?error=school_unavailable");
    const role = await prisma.role.findUnique({ where: { code: "SCHOOL_TEACHER" }, select: { id: true } });
    if (!role) redirect("/workspace/schools/" + schoolId + "/staff?error=setup_unavailable");

    const matchingProfiles = await prisma.appUser.findMany({
      where: { emailSnapshot: { equals: parsed.email, mode: "insensitive" } },
      take: 2,
      select: { id: true, authUserId: true, displayName: true, status: true }
    });
    if (matchingProfiles.length > 1) redirect("/workspace/schools/" + schoolId + "/staff?error=ambiguous_profile");
    const profile = matchingProfiles[0] ?? null;
    let createdAuthIdentity = false;

    if (!profile) {
      const admin = createSupabaseAdminClient();
      identityInvitationId = crypto.randomUUID();
      const invited = await admin.auth.admin.inviteUserByEmail(parsed.email, {
        data: {
          display_name: parsed.displayName,
          organisation_name: school.name,
          role_name: "Teacher"
        },
        redirectTo: invitationRedirectUrl(identityInvitationId)
      });
      if (invited.error || !invited.data.user) {
        if (invited.data.user?.id) {
          try {
            await admin.auth.admin.deleteUser(invited.data.user.id);
          } catch (cleanupError) {
            console.error("Rejected teacher invitation identity cleanup failed", {
              name: cleanupError && typeof cleanupError === "object" && "name" in cleanupError ? String(cleanupError.name) : "UnknownError"
            });
          }
        }
        redirect("/workspace/schools/" + schoolId + "/staff?error=" + getInvitationFailureCode(invited.error));
      }
      invitedAuthUserId = invited.data.user.id;
      createdAuthIdentity = true;
    } else if (profile.status !== "ACTIVE") {
      redirect("/workspace/schools/" + schoolId + "/staff?error=profile_inactive");
    }

    const outcome = await prisma.$transaction(async (tx) => {
      let appUserId = profile?.id;
      if (!appUserId && invitedAuthUserId) {
        const created = await tx.appUser.create({
          data: {
            authUserId: invitedAuthUserId,
            displayName: parsed.displayName,
            emailSnapshot: parsed.email,
            status: "ACTIVE"
          },
          select: { id: true }
        });
        appUserId = created.id;
      }
      if (!appUserId) return "profile_unavailable" as const;

      const memberships = await tx.membership.findMany({
        where: { appUserId, scope: "SCHOOL", schoolId, councilId: null },
        select: { id: true, status: true }
      });
      if (memberships.length > 1) return "ambiguous_membership" as const;
      let membership = memberships[0];
      if (membership) {
        if (membership.status !== "ACTIVE") return "membership_inactive" as const;
      } else {
        membership = await tx.membership.create({
          data: { appUserId, scope: "SCHOOL", schoolId, status: createdAuthIdentity ? "INVITED" : "ACTIVE" },
          select: { id: true, status: true }
        });
      }

      const existingRole = await tx.membershipRole.findUnique({
        where: { membershipId_roleId: { membershipId: membership.id, roleId: role.id } },
        select: { membershipId: true }
      });
      if (existingRole) return "already_staff" as const;

      await tx.membershipRole.create({ data: { membershipId: membership.id, roleId: role.id } });
      if (createdAuthIdentity && invitedAuthUserId) {
        await tx.identityInvitation.create({
          data: {
            id: identityInvitationId!,
            email: parsed.email,
            normalizedEmail: parsed.email.toLowerCase(),
            displayName: parsed.displayName,
            scope: "SCHOOL",
            schoolId,
            roleId: role.id,
            membershipId: membership.id,
            invitedByAppUserId: actor.id,
            authUserId: invitedAuthUserId,
            status: "PENDING",
            expiresAt: new Date(Date.now() + 60 * 60 * 1000)
          }
        });
      }
      await tx.auditEvent.create({
        data: {
          actorUserId: actor.id,
          scopeType: "SCHOOL",
          scopeId: schoolId,
          action: "SCHOOL_TEACHER_ASSIGNED",
          resourceType: "MEMBERSHIP",
          resourceId: membership.id,
          reason: "School administrator added a teacher to the school's staff membership.",
          afterRef: { appUserId, membershipId: membership.id, roleCode: "SCHOOL_TEACHER", email: parsed.email, invited: createdAuthIdentity }
        }
      });
      return createdAuthIdentity ? "invited" as const : "added" as const;
    }, { isolationLevel: "Serializable" });

    if (outcome !== "invited" && invitedAuthUserId) {
      try {
        const admin = createSupabaseAdminClient();
        await admin.auth.admin.deleteUser(invitedAuthUserId);
      } catch (cleanupError) {
        console.error("Unused teacher invitation cleanup failed", {
          name: cleanupError && typeof cleanupError === "object" && "name" in cleanupError ? String(cleanupError.name) : "UnknownError"
        });
      }
      invitedAuthUserId = null;
    }

    if (outcome === "invited" || outcome === "added") {
      revalidatePath("/workspace");
      revalidatePath("/workspace/schools/" + schoolId);
      revalidatePath("/workspace/schools/" + schoolId + "/staff");
      redirect("/workspace/schools/" + schoolId + "/staff?result=" + outcome);
    }
    redirect("/workspace/schools/" + schoolId + "/staff?error=" + outcome);
  } catch (caught) {
    if (caught && typeof caught === "object" && "digest" in caught) throw caught;
    if (invitedAuthUserId) {
      try {
        const admin = createSupabaseAdminClient();
        await admin.auth.admin.deleteUser(invitedAuthUserId);
      } catch (cleanupError) {
        console.error("Teacher invitation cleanup failed", {
          name: cleanupError && typeof cleanupError === "object" && "name" in cleanupError ? String(cleanupError.name) : "UnknownError"
        });
      }
    }
    const code = caught && typeof caught === "object" ? (caught as { code?: unknown }).code : undefined;
    console.error("School teacher invitation failed", { code: typeof code === "string" ? code : "UNKNOWN" });
    redirect("/workspace/schools/" + schoolId + "/staff?error=invite_failed");
  } finally {
    await prisma.$disconnect().catch(() => undefined);
  }
}

export async function reissueSchoolTeacherInvitation(formData: FormData): Promise<void> {
  const schoolId = String(formData.get("schoolId") ?? "");
  const membershipId = String(formData.get("membershipId") ?? "");
  const destination = "/workspace/schools/" + schoolId + "/staff";
  if (![schoolId, membershipId].every((value) => UUID_PATTERN.test(value))) redirect("/workspace");

  const supabase = await createSupabaseServerClient();
  const { data: { user }, error } = await supabase.auth.getUser();
  if (error || !user) redirect("/login");

  const prisma = createApplicationPrisma();
  let invitation: {
    id: string;
    authUserId: string;
    email: string;
    displayName: string;
    schoolName: string;
    actorId: string;
  } | null = null;
  let claimExpiry: Date | null = null;
  let providerAccepted = false;

  try {
    const preflight = await prisma.$transaction(async (tx) => {
      const actor = await findAccessProfile(tx, user.id);
      if (!actor || actor.status !== "ACTIVE") return { error: "forbidden" as const };
      const context = resolveAccessContext(toAccessUser(actor), { type: "SCHOOL", schoolId });
      if (!context || !hasPermission(context, "school.staff.manage")) return { error: "forbidden" as const };

      const school = await tx.school.findFirst({ where: { id: schoolId, status: "ACTIVE" }, select: { id: true, name: true } });
      if (!school) return { error: "school_unavailable" as const };

      const membership = await tx.membership.findFirst({
        where: {
          id: membershipId,
          scope: "SCHOOL",
          schoolId,
          councilId: null,
          status: "INVITED",
          user: { status: "ACTIVE" },
          roles: { some: { role: { code: "SCHOOL_TEACHER" } } }
        },
        select: {
          id: true,
          user: { select: { authUserId: true, displayName: true, emailSnapshot: true } },
          identityInvitation: {
            select: { id: true, email: true, normalizedEmail: true, displayName: true, authUserId: true, scope: true, schoolId: true, status: true, expiresAt: true, role: { select: { code: true } } }
          }
        }
      });
      const current = membership?.identityInvitation;
      if (!membership || !current || current.scope !== "SCHOOL" || current.schoolId !== schoolId || current.role.code !== "SCHOOL_TEACHER" ||
          !membership.user.authUserId || current.authUserId !== membership.user.authUserId ||
          !membership.user.emailSnapshot || current.normalizedEmail !== membership.user.emailSnapshot.toLowerCase()) {
        return { error: "invitation_unavailable" as const };
      }
      const now = new Date();
      if (current.status !== "EXPIRED" && current.status !== "PENDING") return { error: "invitation_unavailable" as const };

      const reservedUntil = new Date(Math.max(
        now.getTime() + 24 * 60 * 60 * 1000,
        current.expiresAt.getTime() + 60 * 1000
      ));
      const claimed = await tx.identityInvitation.updateMany({
        where: {
          id: current.id,
          membershipId,
          scope: "SCHOOL",
          schoolId,
          status: current.status,
          expiresAt: current.expiresAt
        },
        data: { status: "PENDING", expiresAt: reservedUntil }
      });
      if (claimed.count !== 1) return { error: "invitation_active" as const };

      return {
        invitation: {
          id: current.id,
          schoolName: school.name,
          authUserId: membership.user.authUserId,
          email: current.email,
          displayName: current.displayName,
          actorId: actor.id
        },
        reservedUntil
      } as const;
    }, { isolationLevel: "Serializable" });

    if ("error" in preflight) redirect(destination + "?error=" + preflight.error);
    invitation = preflight.invitation;
    claimExpiry = preflight.reservedUntil;

    const admin = createSupabaseAdminClient();
    const existingAuthUser = await admin.auth.admin.getUserById(invitation.authUserId);
    if (existingAuthUser.error || !existingAuthUser.data.user) {
      await prisma.identityInvitation.updateMany({
        where: { id: invitation.id, status: "PENDING", expiresAt: claimExpiry },
        data: { status: "EXPIRED", expiresAt: new Date() }
      });
      redirect(destination + "?error=reissue_failed");
    }

    let deliveryError: unknown = null;
    if (existingAuthUser.data.user.email_confirmed_at) {
      const recovery = await admin.auth.resetPasswordForEmail(invitation.email, {
        redirectTo: invitationRedirectUrl(invitation.id)
      });
      deliveryError = recovery.error;
      if (!deliveryError) providerAccepted = true;
    } else {
      const resent = await admin.auth.admin.inviteUserByEmail(invitation.email, {
        data: {
          display_name: invitation.displayName,
          organisation_name: invitation.schoolName,
          role_name: "School teacher"
        },
        redirectTo: new URL("/auth/accept-invite?next=/reset-password", getApplicationUrl()).toString()
      });
      deliveryError = resent.error;
      if (!deliveryError && resent.data.user?.id === invitation.authUserId) {
        providerAccepted = true;
      } else if (resent.data.user && resent.data.user.id !== invitation.authUserId) {
        await admin.auth.admin.deleteUser(resent.data.user.id).catch(() => undefined);
        await prisma.identityInvitation.updateMany({
          where: { id: invitation.id, status: "PENDING", expiresAt: claimExpiry },
          data: { status: "EXPIRED", expiresAt: new Date() }
        });
        redirect(destination + "?error=invitation_identity_mismatch");
      }
    }

    if (deliveryError || !providerAccepted) {
      await prisma.identityInvitation.updateMany({
        where: { id: invitation.id, status: "PENDING", expiresAt: claimExpiry },
        data: { status: "EXPIRED", expiresAt: new Date() }
      });
      const failure = getInvitationFailureCode(deliveryError);
      redirect(destination + "?error=" + (failure === "email_rate_limited" ? failure : "reissue_failed"));
    }

    const completed = await prisma.$transaction(async (tx) => {
      const current = await tx.identityInvitation.findFirst({
        where: { id: invitation!.id, status: "PENDING", expiresAt: claimExpiry! },
        select: { id: true }
      });
      if (!current) return false;
      await tx.auditEvent.create({
        data: {
          actorUserId: invitation!.actorId,
          scopeType: "SCHOOL",
          scopeId: schoolId,
          action: "SCHOOL_TEACHER_INVITATION_REISSUED",
          resourceType: "MEMBERSHIP",
          resourceId: membershipId,
          reason: "School administrator requested a replacement invitation for a pending or expired teacher invitation.",
          afterRef: { invitationId: invitation!.id, membershipId, expiresAt: claimExpiry!.toISOString() }
        }
      });
      return true;
    }, { isolationLevel: "Serializable" });

    if (!completed) redirect(destination + "?error=reissue_failed");
    revalidatePath(destination);
    revalidatePath("/workspace/schools/" + schoolId);
    redirect(destination + "?result=reissued");
  } catch (caught) {
    if (caught && typeof caught === "object" && "digest" in caught) throw caught;
    if (invitation && claimExpiry && !providerAccepted) {
      await prisma.identityInvitation.updateMany({
        where: { id: invitation.id, status: "PENDING", expiresAt: claimExpiry },
        data: { status: "EXPIRED", expiresAt: new Date() }
      }).catch(() => undefined);
    }
    const code = caught && typeof caught === "object" ? (caught as { code?: unknown }).code : undefined;
    console.error("School teacher invitation reissue failed", { code: typeof code === "string" ? code : "UNKNOWN" });
    redirect(destination + "?error=reissue_failed");
  } finally {
    await prisma.$disconnect().catch(() => undefined);
  }
}
