"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { createApplicationPrisma } from "@/lib/db/prisma";
import { hasPermission, resolveAccessContext } from "@/lib/authz/access";
import { findAccessProfile, toAccessUser } from "@/lib/authz/repository";
import { slugifyCouncilName } from "@/lib/schools/registration";

export type PlatformActionResult = { ok: true; message: string } | { ok: false; code: string };

async function platformActor() {
  const supabase = await createSupabaseServerClient();
  const { data: { user }, error } = await supabase.auth.getUser();
  if (error || !user) redirect("/login");
  const prisma = createApplicationPrisma();
  const profile = await findAccessProfile(prisma, user.id);
  if (!profile || profile.status !== "ACTIVE") {
    await prisma.$disconnect().catch(() => undefined);
    redirect("/workspace");
  }
  const context = resolveAccessContext(toAccessUser(profile), { type: "PLATFORM" });
  if (!context || !hasPermission(context, "platform.users.provision")) {
    await prisma.$disconnect().catch(() => undefined);
    redirect("/workspace");
  }
  return { prisma, actor: profile, authUserId: user.id };
}

export async function createCouncil(formData: FormData): Promise<PlatformActionResult> {
  const name = String(formData.get("name") ?? "").trim().replace(/\s+/g, " ");
  const slug = slugifyCouncilName(name);
  if (name.length < 3 || name.length > 160 || slug.length < 3) return { ok: false, code: "invalid_council" };
  const { prisma, authUserId } = await platformActor();
  try {
    await prisma.$transaction(async (tx) => {
      const actor = await findAccessProfile(tx, authUserId);
      if (!actor || actor.status !== "ACTIVE") throw new Error("actor_access_changed");
      const context = resolveAccessContext(toAccessUser(actor), { type: "PLATFORM" });
      if (!context || !hasPermission(context, "platform.users.provision")) throw new Error("actor_access_changed");

      const council = await tx.council.create({
        data: { name, slug, timezone: "Africa/Nairobi", status: "ACTIVE" },
        select: { id: true, name: true, slug: true, status: true }
      });
      await tx.auditEvent.create({
        data: {
          actorUserId: actor.id,
          scopeType: "PLATFORM",
          scopeId: null,
          action: "COUNCIL_CREATED",
          resourceType: "COUNCIL",
          resourceId: council.id,
          afterRef: { name: council.name, slug: council.slug, status: council.status }
        }
      });
    }, { isolationLevel: "Serializable" });
    revalidatePath("/workspace");
    revalidatePath("/workspace/platform");
    return { ok: true, message: "council_created" };
  } catch (caught) {
    if (caught && typeof caught === "object" && "digest" in caught) throw caught;
    const code = caught && typeof caught === "object" ? (caught as { code?: unknown }).code : undefined;
    if (code === "P2002") return { ok: false, code: "council_exists" };
    if (caught instanceof Error && caught.message === "actor_access_changed") return { ok: false, code: "forbidden" };
    console.error("Council creation failed", { code: typeof code === "string" ? code : "UNKNOWN" });
    return { ok: false, code: "council_create_failed" };
  } finally {
    await prisma.$disconnect().catch(() => undefined);
  }
}

export async function approveSchoolRegistration(formData: FormData): Promise<void> {
  const schoolId = String(formData.get("schoolId") ?? "");
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(schoolId)) {
    redirect("/workspace/platform?error=invalid_school");
  }
  const { prisma, authUserId } = await platformActor();
  try {
    const outcome = await prisma.$transaction(async (tx) => {
      const actor = await findAccessProfile(tx, authUserId);
      if (!actor || actor.status !== "ACTIVE") return "forbidden" as const;
      const context = resolveAccessContext(toAccessUser(actor), { type: "PLATFORM" });
      if (!context || !hasPermission(context, "platform.users.provision")) return "forbidden" as const;

      const school = await tx.school.findUnique({ where: { id: schoolId }, select: { id: true, name: true, status: true } });
      if (!school || school.status !== "PENDING") return "school_not_pending" as const;
      const memberships = await tx.membership.findMany({
        where: {
          scope: "SCHOOL", schoolId, status: "INVITED",
          roles: { some: { role: { code: "SCHOOL_ADMIN" } } }
        },
        select: { id: true }
      });
      if (!memberships.length) return "school_registration_incomplete" as const;
      await tx.school.update({ where: { id: schoolId }, data: { status: "ACTIVE" } });
      await tx.membership.updateMany({
        where: { id: { in: memberships.map((item) => item.id) }, status: "INVITED" },
        data: { status: "ACTIVE" }
      });
      await tx.auditEvent.create({
        data: {
          actorUserId: actor.id,
          scopeType: "PLATFORM",
          scopeId: null,
          action: "SCHOOL_REGISTRATION_APPROVED",
          resourceType: "SCHOOL",
          resourceId: school.id,
          beforeRef: { status: "PENDING" },
          afterRef: { status: "ACTIVE", name: school.name, activatedMembershipIds: memberships.map((item) => item.id) }
        }
      });
      return "success" as const;
    }, { isolationLevel: "Serializable" });
    if (outcome === "success") {
      revalidatePath("/workspace/platform");
      revalidatePath("/workspace");
      redirect("/workspace/platform?schoolApproved=1");
    }
    redirect("/workspace/platform?error=" + outcome);
  } catch (caught) {
    if (caught && typeof caught === "object" && "digest" in caught) throw caught;
    const code = caught && typeof caught === "object" ? (caught as { code?: unknown }).code : undefined;
    console.error("School approval failed", { code: typeof code === "string" ? code : "UNKNOWN" });
    redirect("/workspace/platform?error=school_approval_failed");
  } finally {
    await prisma.$disconnect().catch(() => undefined);
  }
}

export async function affiliateSchoolToCouncil(formData: FormData): Promise<PlatformActionResult> {
  const councilId = String(formData.get("councilId") ?? "");
  const schoolId = String(formData.get("schoolId") ?? "");
  const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
  if (!uuid.test(councilId) || !uuid.test(schoolId)) return { ok: false, code: "invalid_affiliation" };
  const { prisma, authUserId } = await platformActor();
  try {
    const outcome = await prisma.$transaction(async (tx) => {
      const actor = await findAccessProfile(tx, authUserId);
      if (!actor || actor.status !== "ACTIVE") return "forbidden" as const;
      const context = resolveAccessContext(toAccessUser(actor), { type: "PLATFORM" });
      if (!context || !hasPermission(context, "platform.users.provision")) return "forbidden" as const;

      const [council, school] = await Promise.all([
        tx.council.findFirst({ where: { id: councilId, status: "ACTIVE" }, select: { id: true, name: true } }),
        tx.school.findFirst({ where: { id: schoolId, status: "ACTIVE" }, select: { id: true, name: true } })
      ]);
      if (!council || !school) return "organisation_unavailable" as const;
      const startsAt = new Date();
      const affiliation = await tx.councilSchool.create({
        data: { councilId, schoolId, status: "ACTIVE", startsAt },
        select: { id: true, startsAt: true, status: true }
      });
      await tx.auditEvent.create({
        data: {
          actorUserId: actor.id,
          scopeType: "COUNCIL",
          scopeId: councilId,
          action: "SCHOOL_AFFILIATED_TO_COUNCIL",
          resourceType: "COUNCIL_SCHOOL",
          resourceId: affiliation.id,
          afterRef: {
            councilId, councilName: council.name,
            schoolId, schoolName: school.name,
            status: affiliation.status,
            startsAt: affiliation.startsAt?.toISOString() ?? null
          }
        }
      });
      return "success" as const;
    }, { isolationLevel: "Serializable" });
    if (outcome !== "success") return { ok: false, code: outcome };
    revalidatePath("/workspace/platform");
    revalidatePath("/workspace/councils/" + councilId);
    return { ok: true, message: "affiliation_created" };
  } catch (caught) {
    if (caught && typeof caught === "object" && "digest" in caught) throw caught;
    const code = caught && typeof caught === "object" ? (caught as { code?: unknown }).code : undefined;
    if (code === "P2002") return { ok: false, code: "affiliation_exists" };
    console.error("School council affiliation failed", { code: typeof code === "string" ? code : "UNKNOWN" });
    return { ok: false, code: "affiliation_failed" };
  } finally {
    await prisma.$disconnect().catch(() => undefined);
  }
}
