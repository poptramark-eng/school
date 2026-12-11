import { createSupabaseServerClient } from "@/lib/supabase/server";
import type { Prisma } from "@/generated/prisma/client";
import { createApplicationPrisma } from "@/lib/db/prisma";
import { hasPermission, resolveAccessContext } from "@/lib/authz/access";
import { findAccessProfile, toAccessUser } from "@/lib/authz/repository";
import { getSchoolLearnerPageCount, parseSchoolLearnerPage, SCHOOL_LEARNER_PAGE_SIZE } from "@/lib/schools/learner-pagination";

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
      staffSearch: string;
      staffTotal: number;
      staffPage: number;
      staffPageCount: number;
      staffPageSize: number;
      invitationSearch: string;
      invitationsTotal: number;
      invitationPage: number;
      invitationPageCount: number;
      invitationPageSize: number;
      pendingInvitationCount: number;
      expiredInvitationCount: number;
    };

export async function getSchoolStaffWorkspace(schoolId: string, options: { staffPage?: unknown; staffSearch?: unknown; invitationPage?: unknown; invitationSearch?: unknown } = {}): Promise<SchoolStaffWorkspace> {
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
    const now = new Date();
    const staffSearch = String(options.staffSearch ?? "").trim().replace(/\s+/g, " ").slice(0, 100);
    const invitationSearch = String(options.invitationSearch ?? "").trim().replace(/\s+/g, " ").slice(0, 100);
    const staffWhere = {
      scope: "SCHOOL" as const,
      schoolId,
      councilId: null,
      status: "ACTIVE" as const,
      AND: [{ OR: [{ startsAt: null }, { startsAt: { lte: now } }] }, { OR: [{ endsAt: null }, { endsAt: { gt: now } }] }],
      roles: { some: { role: { code: { in: ["SCHOOL_ADMIN", "SCHOOL_TEACHER"] } } } },
      user: {
        status: "ACTIVE" as const,
        ...(staffSearch ? { OR: [
          { displayName: { contains: staffSearch, mode: "insensitive" as const } },
          { emailSnapshot: { contains: staffSearch, mode: "insensitive" as const } }
        ] } : {})
      }
    };
    const invitationBaseWhere: Prisma.IdentityInvitationWhereInput = {
      scope: "SCHOOL" as const,
      schoolId,
      councilId: null,
      status: { in: ["PENDING", "EXPIRED"] as const },
      role: { is: { code: "SCHOOL_TEACHER" } }
    };
    const invitationWhere: Prisma.IdentityInvitationWhereInput = {
      ...invitationBaseWhere,
      ...(invitationSearch ? { OR: [
        { displayName: { contains: invitationSearch, mode: "insensitive" as const } },
        { email: { contains: invitationSearch, mode: "insensitive" as const } }
      ] } : {})
    };
    const [staffTotal, invitationsTotal, pendingInvitationCount, expiredInvitationCount] = await Promise.all([
      prisma.membership.count({ where: staffWhere }),
      canManage ? prisma.identityInvitation.count({ where: invitationWhere }) : Promise.resolve(0),
      canManage ? prisma.identityInvitation.count({ where: { ...invitationBaseWhere, status: "PENDING", expiresAt: { gt: now } } }) : Promise.resolve(0),
      canManage ? prisma.identityInvitation.count({ where: { ...invitationBaseWhere, OR: [{ status: "EXPIRED" }, { expiresAt: { lte: now } }] } }) : Promise.resolve(0)
    ]);
    const staffPageCount = getSchoolLearnerPageCount(staffTotal);
    const staffPage = Math.min(parseSchoolLearnerPage(options.staffPage), staffPageCount);
    const invitationPageCount = getSchoolLearnerPageCount(invitationsTotal);
    const invitationPage = Math.min(parseSchoolLearnerPage(options.invitationPage), invitationPageCount);
    const [memberships, invitationRows] = await Promise.all([
      prisma.membership.findMany({
        where: staffWhere,
        orderBy: [{ user: { displayName: "asc" } }, { id: "asc" }],
        skip: (staffPage - 1) * SCHOOL_LEARNER_PAGE_SIZE,
        take: SCHOOL_LEARNER_PAGE_SIZE,
        select: {
          id: true,
          user: { select: { id: true, displayName: true, emailSnapshot: true } },
          roles: { select: { role: { select: { code: true, name: true } } } }
        }
      }),
      canManage ? prisma.identityInvitation.findMany({
        where: invitationWhere,
        orderBy: [{ createdAt: "desc" }, { id: "desc" }],
        skip: (invitationPage - 1) * SCHOOL_LEARNER_PAGE_SIZE,
        take: SCHOOL_LEARNER_PAGE_SIZE,
        select: { id: true, membershipId: true, displayName: true, email: true, status: true, createdAt: true, expiresAt: true }
      }) : Promise.resolve([])
    ]);
    const nowTimestamp = now.getTime();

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
        status: invitation.status === "EXPIRED" || invitation.expiresAt.getTime() <= nowTimestamp ? "EXPIRED" as const : "PENDING" as const,
        createdAt: invitation.createdAt.toISOString(),
        expiresAt: invitation.expiresAt.toISOString()
      })),
      canManage,
      staffSearch,
      staffTotal,
      staffPage,
      staffPageCount,
      staffPageSize: SCHOOL_LEARNER_PAGE_SIZE,
      invitationSearch,
      invitationsTotal,
      invitationPage,
      invitationPageCount,
      invitationPageSize: SCHOOL_LEARNER_PAGE_SIZE,
      pendingInvitationCount,
      expiredInvitationCount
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
