"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { createApplicationPrisma } from "@/lib/db/prisma";
import { hasPermission, resolveAccessContext } from "@/lib/authz/access";
import { findAccessProfile, toAccessUser } from "@/lib/authz/repository";
import { parseCouncilAdminProvisionInput } from "@/lib/admin/validation";

export async function provisionCouncilAdministrator(formData: FormData): Promise<void> {
  const parsed = parseCouncilAdminProvisionInput({
    authUserId: formData.get("authUserId"),
    displayName: formData.get("displayName"),
    email: formData.get("email"),
    councilId: formData.get("councilId"),
    reason: formData.get("reason")
  });
  if (!parsed) redirect("/workspace/platform?error=invalid_input");

  const supabase = await createSupabaseServerClient();
  const { data: { user }, error } = await supabase.auth.getUser();
  if (error || !user) redirect("/login");

  const prisma = createApplicationPrisma();
  try {
    const outcome = await prisma.$transaction(async (tx) => {
      const actor = await findAccessProfile(tx, user.id);
      if (!actor || actor.status !== "ACTIVE") return "forbidden" as const;
      const actorContext = resolveAccessContext(toAccessUser(actor), { type: "PLATFORM" });
      if (!actorContext || !hasPermission(actorContext, "platform.users.provision")) return "forbidden" as const;

      const council = await tx.council.findUnique({ where: { id: parsed.councilId }, select: { id: true, status: true } });
      if (!council || council.status !== "ACTIVE") return "council_unavailable" as const;
      const role = await tx.role.findUnique({ where: { code: "COUNCIL_ADMIN" }, select: { id: true } });
      if (!role) return "configuration_missing" as const;

      const existingProfile = await tx.appUser.findUnique({ where: { authUserId: parsed.authUserId } });
      if (existingProfile && existingProfile.status !== "ACTIVE") return "profile_inactive" as const;
      const profile = existingProfile ?? await tx.appUser.create({
        data: { authUserId: parsed.authUserId, displayName: parsed.displayName, emailSnapshot: parsed.email, status: "ACTIVE" }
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
        if (membership.status !== "ACTIVE" || (membership.startsAt && membership.startsAt > now) || (membership.endsAt && membership.endsAt <= now)) {
          return "membership_not_active" as const;
        }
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
            actorUserId: actor.id, scopeType: "PLATFORM", scopeId: null,
            action: "APPLICATION_USER_PROVISIONED", resourceType: "APP_USER", resourceId: profile.id,
            reason: parsed.reason, afterRef: { appUserId: profile.id, authUserId: parsed.authUserId }
          }
        });
      }
      await tx.auditEvent.create({
        data: {
          actorUserId: actor.id, scopeType: "COUNCIL", scopeId: parsed.councilId,
          action: "COUNCIL_ADMIN_PROVISIONED", resourceType: "MEMBERSHIP", resourceId: membership.id,
          reason: parsed.reason,
          afterRef: { appUserId: profile.id, membershipId: membership.id, roleCode: "COUNCIL_ADMIN", membershipCreated }
        }
      });
      return "success" as const;
    }, { isolationLevel: "Serializable" });

    if (outcome === "success") {
      revalidatePath("/workspace");
      revalidatePath("/workspace/platform");
      redirect("/workspace/platform?provisioned=1");
    }
    const errorCode = outcome === "forbidden" ? "forbidden" :
      outcome === "council_unavailable" ? "council_unavailable" :
      outcome === "configuration_missing" ? "configuration_missing" :
      outcome === "profile_inactive" ? "profile_inactive" :
      outcome === "membership_not_active" ? "membership_not_active" :
      outcome === "ambiguous_membership" ? "ambiguous_membership" : "already_provisioned";
    redirect("/workspace/platform?error=" + errorCode);
  } catch (caught) {
    if (caught && typeof caught === "object" && "digest" in caught) throw caught;
    const code = caught && typeof caught === "object" ? (caught as { code?: unknown }).code : undefined;
    console.error("Council administrator provisioning failed", { code: typeof code === "string" ? code : "UNKNOWN" });
    redirect("/workspace/platform?error=provisioning_failed");
  } finally {
    await prisma.$disconnect().catch(() => undefined);
  }
}

export async function provisionSchoolAdministrator(formData: FormData): Promise<void> {
  const { parseSchoolAdminProvisionInput } = await import("@/lib/admin/validation");
  const parsed = parseSchoolAdminProvisionInput({
    authUserId: formData.get("authUserId"),
    displayName: formData.get("displayName"),
    email: formData.get("email"),
    schoolId: formData.get("schoolId"),
    reason: formData.get("reason")
  });
  if (!parsed) redirect("/workspace/platform?error=invalid_school_input");

  const supabase = await createSupabaseServerClient();
  const { data: { user }, error } = await supabase.auth.getUser();
  if (error || !user) redirect("/login");

  const prisma = createApplicationPrisma();
  try {
    const outcome = await prisma.$transaction(async (tx) => {
      const actor = await findAccessProfile(tx, user.id);
      if (!actor || actor.status !== "ACTIVE") return "forbidden" as const;
      const actorContext = resolveAccessContext(toAccessUser(actor), { type: "PLATFORM" });
      if (!actorContext || !hasPermission(actorContext, "platform.users.provision")) return "forbidden" as const;

      const school = await tx.school.findUnique({ where: { id: parsed.schoolId }, select: { id: true, status: true } });
      if (!school || school.status !== "ACTIVE") return "school_unavailable" as const;
      const role = await tx.role.findUnique({ where: { code: "SCHOOL_ADMIN" }, select: { id: true } });
      if (!role) return "school_role_missing" as const;

      const existingProfile = await tx.appUser.findUnique({ where: { authUserId: parsed.authUserId } });
      if (existingProfile && existingProfile.status !== "ACTIVE") return "profile_inactive" as const;
      const profile = existingProfile ?? await tx.appUser.create({
        data: { authUserId: parsed.authUserId, displayName: parsed.displayName, emailSnapshot: parsed.email, status: "ACTIVE" }
      });

      const memberships = await tx.membership.findMany({
        where: { appUserId: profile.id, scope: "SCHOOL", schoolId: parsed.schoolId, councilId: null },
        select: { id: true, status: true, startsAt: true, endsAt: true }
      });
      if (memberships.length > 1) return "ambiguous_school_membership" as const;
      let membership = memberships[0];
      let membershipCreated = false;
      if (membership) {
        const now = new Date();
        if (membership.status !== "ACTIVE" || (membership.startsAt && membership.startsAt > now) || (membership.endsAt && membership.endsAt <= now)) {
          return "school_membership_not_active" as const;
        }
      } else {
        membership = await tx.membership.create({
          data: { appUserId: profile.id, scope: "SCHOOL", schoolId: parsed.schoolId, status: "ACTIVE" },
          select: { id: true, status: true, startsAt: true, endsAt: true }
        });
        membershipCreated = true;
      }

      const existingRole = await tx.membershipRole.findUnique({
        where: { membershipId_roleId: { membershipId: membership.id, roleId: role.id } },
        select: { membershipId: true }
      });
      if (existingRole) return "already_school_admin" as const;
      await tx.membershipRole.create({ data: { membershipId: membership.id, roleId: role.id } });

      if (!existingProfile) {
        await tx.auditEvent.create({
          data: {
            actorUserId: actor.id, scopeType: "PLATFORM", scopeId: null,
            action: "APPLICATION_USER_PROVISIONED", resourceType: "APP_USER", resourceId: profile.id,
            reason: parsed.reason, afterRef: { appUserId: profile.id, authUserId: parsed.authUserId }
          }
        });
      }
      await tx.auditEvent.create({
        data: {
          actorUserId: actor.id, scopeType: "SCHOOL", scopeId: parsed.schoolId,
          action: "SCHOOL_ADMIN_PROVISIONED", resourceType: "MEMBERSHIP", resourceId: membership.id,
          reason: parsed.reason,
          afterRef: { appUserId: profile.id, membershipId: membership.id, roleCode: "SCHOOL_ADMIN", membershipCreated }
        }
      });
      return "success" as const;
    }, { isolationLevel: "Serializable" });

    if (outcome === "success") {
      revalidatePath("/workspace");
      revalidatePath("/workspace/platform");
      redirect("/workspace/platform?schoolProvisioned=1");
    }
    redirect("/workspace/platform?error=" + outcome);
  } catch (caught) {
    if (caught && typeof caught === "object" && "digest" in caught) throw caught;
    const code = caught && typeof caught === "object" ? (caught as { code?: unknown }).code : undefined;
    console.error("School administrator provisioning failed", { code: typeof code === "string" ? code : "UNKNOWN" });
    redirect("/workspace/platform?error=school_provisioning_failed");
  } finally {
    await prisma.$disconnect().catch(() => undefined);
  }
}
