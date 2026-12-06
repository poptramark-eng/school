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
      invitations: Array<{ id: string; membershipId: string | null; displayName: string; email: string; status: "PENDING" | "EXPIRED"; createdAt: string; expiresAt: string }>;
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

    const canManage = hasPermission(context, "school.staff.manage");
    const memberships = await prisma.membership.findMany({
      where: {
        scope: "SCHOOL",
        schoolId,
        councilId: null,
        status: "ACTIVE",
        roles: { some: { role: { code: { in: ["SCHOOL_ADMIN", "SCHOOL_TEACHER"] } } } },
        user: { status: "ACTIVE" }
      },
      orderBy: { user: { displayName: "asc" } },
      select: {
        id: true,
        user: { select: { id: true, displayName: true, emailSnapshot: true } },
        roles: { select: { role: { select: { code: true, name: true } } } }
      }
    });

    const invitationRows = canManage ? await prisma.identityInvitation.findMany({
      where: {
        scope: "SCHOOL",
        schoolId,
        councilId: null,
        status: { in: ["PENDING", "EXPIRED"] },
        role: { is: { code: "SCHOOL_TEACHER" } }
      },
      orderBy: { createdAt: "desc" },
      take: 50,
      select: { id: true, membershipId: true, displayName: true, email: true, status: true, createdAt: true, expiresAt: true }
    }) : [];
    const now = Date.now();

    return {
      kind: "ready",
      school: { id: school.id, name: school.name },
      staff: memberships.map((membership) => ({
        membershipId: membership.id,
        userId: membership.user.id,
        displayName: membership.user.displayName,
        email: membership.user.emailSnapshot,
        role: membership.roles.map((item) => item.role.name).join(", ")
      })),
      invitations: invitationRows.map((invitation) => ({
        id: invitation.id,
        membershipId: invitation.membershipId,
        displayName: invitation.displayName,
        email: invitation.email,
        status: invitation.status === "EXPIRED" || invitation.expiresAt.getTime() <= now ? "EXPIRED" as const : "PENDING" as const,
        createdAt: invitation.createdAt.toISOString(),
        expiresAt: invitation.expiresAt.toISOString()
      })),
      canManage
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
