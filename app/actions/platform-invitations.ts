"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { createApplicationPrisma } from "@/lib/db/prisma";
import { hasPermission, resolveAccessContext } from "@/lib/authz/access";
import { findAccessProfile, toAccessUser } from "@/lib/authz/repository";
import { getApplicationUrl } from "@/lib/app-url";

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

async function inviteOrganisationAdministrator(formData: FormData, scope: "COUNCIL" | "SCHOOL") {
  const organisationId = String(formData.get("organisationId") ?? "").trim();
  const displayName = String(formData.get("displayName") ?? "").trim().replace(/\s+/g, " ");
  const email = String(formData.get("email") ?? "").trim().toLowerCase();
  const reason = String(formData.get("reason") ?? "").trim();
  const path = "/workspace/platform";
  if (!UUID_PATTERN.test(organisationId) || displayName.length < 2 || displayName.length > 120 ||
      email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || reason.length < 8 || reason.length > 500) {
    redirect(path + "?error=invalid_invitation");
  }

  const supabase = await createSupabaseServerClient();
  const { data: { user }, error } = await supabase.auth.getUser();
  if (error || !user) redirect("/login");

  const prisma = createApplicationPrisma();
  let invitedAuthUserId: string | null = null;
  try {
    const preflight = await prisma.$transaction(async (tx) => {
      const actor = await findAccessProfile(tx, user.id);
      if (!actor || actor.status !== "ACTIVE") return { error: "forbidden" as const };
      const context = resolveAccessContext(toAccessUser(actor), { type: "PLATFORM" });
      if (!context || !hasPermission(context, "platform.users.provision")) return { error: "forbidden" as const };

      const organisation = scope === "COUNCIL"
        ? await tx.council.findFirst({ where: { id: organisationId, status: "ACTIVE" }, select: { id: true } })
        : await tx.school.findFirst({ where: { id: organisationId, status: "ACTIVE" }, select: { id: true } });
      if (!organisation) return { error: "organisation_unavailable" as const };

      const existingProfile = await tx.appUser.findFirst({
        where: { emailSnapshot: { equals: email, mode: "insensitive" } },
        select: { id: true }
      });
      if (existingProfile) return { error: "existing_profile" as const };

      const roleCode = scope === "COUNCIL" ? "COUNCIL_ADMIN" : "SCHOOL_ADMIN";
      const role = await tx.role.findUnique({ where: { code: roleCode }, select: { id: true } });
      if (!role) return { error: "role_unavailable" as const };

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
      return { actorId: actor.id, roleId: role.id, roleCode };
    }, { isolationLevel: "Serializable" });

    if ("error" in preflight) redirect(path + "?error=" + preflight.error);

    const admin = createSupabaseAdminClient();
    const invited = await admin.auth.admin.inviteUserByEmail(email, {
      data: { display_name: displayName },
      redirectTo: new URL("/auth/accept-invite?next=/reset-password", getApplicationUrl()).toString()
    });
    if (invited.error || !invited.data.user) redirect(path + "?error=invite_failed");
    invitedAuthUserId = invited.data.user.id;

    await prisma.$transaction(async (tx) => {
      const actor = await findAccessProfile(tx, user.id);
      if (!actor || actor.status !== "ACTIVE") throw new Error("actor_access_changed");
      const context = resolveAccessContext(toAccessUser(actor), { type: "PLATFORM" });
      if (!context || !hasPermission(context, "platform.users.provision")) throw new Error("actor_access_changed");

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
    redirect(path + "?invitationSent=1&invitationScope=" + scope.toLowerCase());
  } catch (caught) {
    if (caught && typeof caught === "object" && "digest" in caught) throw caught;
    if (invitedAuthUserId) {
      try { await createSupabaseAdminClient().auth.admin.deleteUser(invitedAuthUserId); }
      catch { console.error("Auth invitation rollback failed"); }
    }
    const message = caught instanceof Error ? caught.message : "";
    if (message === "actor_access_changed") redirect(path + "?error=forbidden");
    if (message === "profile_already_exists") redirect(path + "?error=existing_profile");
    const code = caught && typeof caught === "object" ? (caught as { code?: unknown }).code : undefined;
    console.error("Organisation administrator invitation failed", { code: typeof code === "string" ? code : "UNKNOWN" });
    redirect(path + "?error=invite_failed");
  } finally {
    await prisma.$disconnect().catch(() => undefined);
  }
}

export async function inviteCouncilAdministrator(formData: FormData) {
  return inviteOrganisationAdministrator(formData, "COUNCIL");
}
export async function inviteSchoolAdministrator(formData: FormData) {
  return inviteOrganisationAdministrator(formData, "SCHOOL");
}
