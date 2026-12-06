import { createSupabaseServerClient } from "@/lib/supabase/server";
import { createApplicationPrisma } from "@/lib/db/prisma";
import { hasPermission, resolveAccessContext } from "@/lib/authz/access";
import { findAccessProfile, toAccessUser } from "@/lib/authz/repository";

export type SchoolStaffWorkspace =
  | { kind: "unauthenticated" }
  | { kind: "profile_missing" }
  | { kind: "forbidden" }
  | { kind: "not_found" }
  | { kind: "unavailable" }
  | {
      kind: "ready";
      school: { id: string; name: string };
      staff: Array<{ membershipId: string; userId: string; displayName: string; email: string | null; role: string }>;
      pendingInvitations: Array<{
        membershipId: string;
        displayName: string;
        email: string | null;
        status: "PENDING" | "EXPIRED" | "UNAVAILABLE";
        expiresAt: Date | null;
      }>;
      canManage: boolean;
    };

export async function getSchoolStaffWorkspace(schoolId: string): Promise<SchoolStaffWorkspace> {
  let authUserId: string;
  try {
    const supabase = await createSupabaseServerClient();
    const result = await supabase.auth.getUser();
    if (result.error || !result.data.user) return { kind: "unauthenticated" };
    authUserId = result.data.user.id;
  } catch {
    return { kind: "unavailable" };
  }

  const prisma = createApplicationPrisma();
  try {
    const profile = await findAccessProfile(prisma, authUserId);
    if (!profile) return { kind: "profile_missing" };
    const context = resolveAccessContext(toAccessUser(profile), { type: "SCHOOL", schoolId });
    if (!context || !hasPermission(context, "school.workspace.read")) return { kind: "forbidden" };

    const school = await prisma.school.findUnique({ where: { id: schoolId }, select: { id: true, name: true, status: true } });
    if (!school) return { kind: "not_found" };
    if (school.status !== "ACTIVE") return { kind: "forbidden" };

    const memberships = await prisma.membership.findMany({
      where: {
        scope: "SCHOOL",
        schoolId,
        councilId: null,
        status: { in: ["ACTIVE", "INVITED"] },
        roles: { some: { role: { code: { in: ["SCHOOL_ADMIN", "SCHOOL_TEACHER"] } } } },
        user: { status: "ACTIVE" }
      },
      orderBy: { user: { displayName: "asc" } },
      select: {
        id: true,
        status: true,
        user: { select: { id: true, displayName: true, emailSnapshot: true } },
        roles: { select: { role: { select: { code: true, name: true } } } },
        identityInvitation: { select: { status: true, expiresAt: true } }
      }
    });

    const now = new Date();
    const staff = memberships
      .filter((membership) => membership.status === "ACTIVE")
      .map((membership) => ({
        membershipId: membership.id,
        userId: membership.user.id,
        displayName: membership.user.displayName,
        email: membership.user.emailSnapshot,
        role: membership.roles.map((item) => item.role.name).join(", ")
      }));
    const pendingInvitations = memberships
      .filter((membership) => membership.status === "INVITED" && membership.roles.some((item) => item.role.code === "SCHOOL_TEACHER"))
      .map((membership) => {
        const invitation = membership.identityInvitation;
        const status = !invitation || invitation.status !== "PENDING" && invitation.status !== "EXPIRED"
          ? "UNAVAILABLE" as const
          : invitation.status === "EXPIRED" || invitation.expiresAt <= now
            ? "EXPIRED" as const
            : "PENDING" as const;
        return {
          membershipId: membership.id,
          displayName: membership.user.displayName,
          email: membership.user.emailSnapshot,
          status,
          expiresAt: invitation?.expiresAt ?? null
        };
      });

    return {
      kind: "ready",
      school: { id: school.id, name: school.name },
      staff,
      pendingInvitations,
      canManage: hasPermission(context, "school.staff.manage")
    };
  } catch (error) {
    const value = error && typeof error === "object" ? error as { name?: unknown; code?: unknown } : {};
    console.error("School staff query failed", {
      name: typeof value.name === "string" ? value.name : "UnknownError",
      code: typeof value.code === "string" ? value.code : undefined
    });
    return { kind: "unavailable" };
  } finally {
    await prisma.$disconnect().catch(() => undefined);
  }
}
