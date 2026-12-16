import { createSupabaseServerClient } from "@/lib/supabase/server";
import type { Prisma } from "@/generated/prisma/client";
import { createApplicationPrisma } from "@/lib/db/prisma";
import { hasPermission, resolveAccessContext } from "@/lib/modules/identity-access";
import { findAccessProfile, toAccessUser } from "@/lib/authz/repository";
import { getSchoolLearnerPageCount, parseSchoolLearnerPage, SCHOOL_LEARNER_PAGE_SIZE } from "@/lib/schools/learner-pagination";

export const PLATFORM_WORKSPACE_READ = "platform.workspace.read";
export const PLATFORM_USERS_PROVISION = "platform.users.provision";
export const PLATFORM_GEOGRAPHY_MANAGE = "platform.geography.manage";

export type PlatformWorkspace =
  | { kind: "unauthenticated" }
  | { kind: "forbidden" }
  | { kind: "unavailable" }
  | {
      kind: "ready";
      actorName: string;
      councils: Array<{ id: string; name: string; slug: string }>;
      schools: Array<{ id: string; name: string; officialCode: string | null }>;
      pendingSchoolSearch: string;
      pendingSchoolCount: number;
      pendingSchoolPage: number;
      pendingSchoolPageCount: number;
      pendingSchoolPageSize: number;
      pendingSchools: Array<{
        id: string; name: string; officialCode: string | null; schoolType: string;
        administrator: { name: string; email: string | null } | null;
      }>;
      affiliationSearch: string;
      affiliationStatus: string;
      affiliationCount: number;
      affiliationPage: number;
      affiliationPageCount: number;
      affiliationPageSize: number;
      affiliations: Array<{ id: string; councilName: string; schoolName: string; status: string; startsAt: Date | null; endsAt: Date | null }>;
      invitationSearch: string;
      invitationStatus: string;
      invitationCount: number;
      invitationPage: number;
      invitationPageCount: number;
      invitationPageSize: number;
      invitations: Array<{
        id: string; email: string; displayName: string; scope: string; status: string;
        expiresAt: Date; acceptedAt: Date | null; createdAt: Date; organisationName: string;
        roleCode: string; invitedByName: string; membershipStatus: string | null;
      }>;
      users: Array<{
        id: string;
        displayName: string;
        email: string | null;
        status: string;
        createdAt: Date;
        councilMemberships: Array<{ councilName: string; status: string }>;
        schoolMemberships: Array<{ schoolName: string; status: string }>;
        memberships: Array<{
          id: string; scope: "PLATFORM" | "COUNCIL" | "SCHOOL"; organisationName: string;
          status: string; roleCodes: string[]; startsAt: Date | null; endsAt: Date | null;
        }>;
      }>;
      userSearch: string;
      userPage: number;
      userPageCount: number;
      userPageSize: number;
      matchedUserCount: number;
    };

export async function getPlatformWorkspace(options: { userPage?: unknown; userSearch?: unknown; pendingSchoolPage?: unknown; pendingSchoolSearch?: unknown; affiliationPage?: unknown; affiliationSearch?: unknown; affiliationStatus?: unknown; invitationPage?: unknown; invitationSearch?: unknown; invitationStatus?: unknown } = {}): Promise<PlatformWorkspace> {
  let authUser;
  try {
    const supabase = await createSupabaseServerClient();
    const result = await supabase.auth.getUser();
    if (result.error || !result.data.user) return { kind: "unauthenticated" };
    authUser = result.data.user;
  } catch (error) {
    const value = error && typeof error === "object" ? error as { name?: unknown; code?: unknown; status?: unknown } : {};
    console.error("Platform workspace identity lookup failed", {
      name: typeof value.name === "string" ? value.name : "UnknownError",
      code: typeof value.code === "string" ? value.code : undefined,
      status: typeof value.status === "number" ? value.status : undefined
    });
    return { kind: "unavailable" };
  }

  const prisma = createApplicationPrisma();
  try {
    const profile = await findAccessProfile(prisma, authUser.id);
    if (!profile || profile.status !== "ACTIVE") return { kind: "forbidden" };
    const context = resolveAccessContext(toAccessUser(profile), { type: "PLATFORM" });
    if (!context || !hasPermission(context, PLATFORM_WORKSPACE_READ)) return { kind: "forbidden" };

    const userSearch = String(options.userSearch ?? "").trim().replace(/\s+/g, " ").slice(0, 100);
    const userWhere = userSearch ? { OR: [
      { displayName: { contains: userSearch, mode: "insensitive" as const } },
      { emailSnapshot: { contains: userSearch, mode: "insensitive" as const } }
    ] } : {};
    const pendingSchoolSearch = String(options.pendingSchoolSearch ?? "").trim().replace(/\s+/g, " ").slice(0, 100);
    const affiliationSearch = String(options.affiliationSearch ?? "").trim().replace(/\s+/g, " ").slice(0, 100);
    const requestedAffiliationStatus = String(options.affiliationStatus ?? "ALL").trim().toUpperCase();
    const affiliationStatus = ["ALL", "ACTIVE", "INACTIVE", "SUSPENDED"].includes(requestedAffiliationStatus)
      ? requestedAffiliationStatus : "ALL";
    const invitationSearch = String(options.invitationSearch ?? "").trim().replace(/\s+/g, " ").slice(0, 100);
    const requestedInvitationStatus = String(options.invitationStatus ?? "ALL").toUpperCase();
    const invitationStatus = ["ALL", "PENDING", "ACCEPTED", "REVOKED", "EXPIRED"].includes(requestedInvitationStatus)
      ? requestedInvitationStatus : "ALL";
    const now = new Date();
    const invitationStatusWhere: Prisma.IdentityInvitationWhereInput = invitationStatus === "ALL"
      ? {}
      : invitationStatus === "EXPIRED"
        ? { OR: [{ status: "EXPIRED" }, { status: "PENDING", expiresAt: { lte: now } }] }
        : invitationStatus === "PENDING"
          ? { status: "PENDING", expiresAt: { gt: now } }
          : { status: invitationStatus as "ACCEPTED" | "REVOKED" };
    const invitationWhere: Prisma.IdentityInvitationWhereInput = {
      AND: [
        { role: { is: { code: { in: ["COUNCIL_ADMIN", "SCHOOL_ADMIN"] } } } },
        invitationStatusWhere,
        ...(invitationSearch ? [{
          OR: [
            { email: { contains: invitationSearch, mode: "insensitive" as const } },
            { displayName: { contains: invitationSearch, mode: "insensitive" as const } },
            { council: { is: { name: { contains: invitationSearch, mode: "insensitive" as const } } } },
            { school: { is: { name: { contains: invitationSearch, mode: "insensitive" as const } } } }
          ]
        }] : [])
      ]
    };
    const pendingSchoolWhere: Prisma.SchoolWhereInput = {
      status: "PENDING",
      ...(pendingSchoolSearch ? { OR: [
        { name: { contains: pendingSchoolSearch, mode: "insensitive" } },
        { officialCode: { contains: pendingSchoolSearch, mode: "insensitive" } },
        { memberships: { some: {
          scope: "SCHOOL",
          roles: { some: { role: { code: "SCHOOL_ADMIN" } } },
          user: { is: { OR: [
            { displayName: { contains: pendingSchoolSearch, mode: "insensitive" } },
            { emailSnapshot: { contains: pendingSchoolSearch, mode: "insensitive" } }
          ] } }
        } } }
      ] } : {})
    };
    const affiliationWhere: Prisma.CouncilSchoolWhereInput = {
      ...(affiliationStatus !== "ALL" ? { status: affiliationStatus as "ACTIVE" | "INACTIVE" | "SUSPENDED" } : {}),
      ...(affiliationSearch ? { OR: [
        { council: { is: { name: { contains: affiliationSearch, mode: "insensitive" } } } },
        { school: { is: { OR: [
          { name: { contains: affiliationSearch, mode: "insensitive" } },
          { officialCode: { contains: affiliationSearch, mode: "insensitive" } }
        ] } } }
      ] } : {})
    };
    const [councils, schools, pendingSchoolCount, affiliationCount, invitationCount, matchedUserCount] = await Promise.all([
      prisma.council.findMany({
        where: { status: "ACTIVE" },
        orderBy: { name: "asc" },
        select: { id: true, name: true, slug: true }
      }),
      prisma.school.findMany({ where: { status: "ACTIVE" }, orderBy: { name: "asc" }, select: { id: true, name: true, officialCode: true } }),
      prisma.school.count({ where: pendingSchoolWhere }),
      prisma.councilSchool.count({ where: affiliationWhere }),
      prisma.identityInvitation.count({ where: invitationWhere }),
      prisma.appUser.count({ where: userWhere })
    ]);
    const pendingSchoolPageCount = getSchoolLearnerPageCount(pendingSchoolCount);
    const pendingSchoolPage = Math.min(parseSchoolLearnerPage(options.pendingSchoolPage), pendingSchoolPageCount);
    const affiliationPageCount = getSchoolLearnerPageCount(affiliationCount);
    const affiliationPage = Math.min(parseSchoolLearnerPage(options.affiliationPage), affiliationPageCount);
    const invitationPageCount = getSchoolLearnerPageCount(invitationCount);
    const invitationPage = Math.min(parseSchoolLearnerPage(options.invitationPage), invitationPageCount);
    const [pendingSchools, affiliations, invitations] = await Promise.all([
      prisma.school.findMany({
        where: pendingSchoolWhere,
        orderBy: [{ name: "asc" }, { id: "asc" }],
        skip: (pendingSchoolPage - 1) * SCHOOL_LEARNER_PAGE_SIZE,
        take: SCHOOL_LEARNER_PAGE_SIZE,
        select: {
          id: true, name: true, officialCode: true, schoolType: true,
          memberships: {
            where: { scope: "SCHOOL", roles: { some: { role: { code: "SCHOOL_ADMIN" } } } },
            take: 1,
            select: { user: { select: { displayName: true, emailSnapshot: true } } }
          }
        }
      }),
      prisma.councilSchool.findMany({
        where: affiliationWhere,
        orderBy: [{ council: { name: "asc" } }, { school: { name: "asc" } }, { id: "asc" }],
        skip: (affiliationPage - 1) * SCHOOL_LEARNER_PAGE_SIZE,
        take: SCHOOL_LEARNER_PAGE_SIZE,
        select: { id: true, status: true, startsAt: true, endsAt: true, council: { select: { name: true } }, school: { select: { name: true } } }
      }),
      prisma.identityInvitation.findMany({
        where: invitationWhere,
        orderBy: [{ createdAt: "desc" }, { id: "desc" }],
        skip: (invitationPage - 1) * SCHOOL_LEARNER_PAGE_SIZE,
        take: SCHOOL_LEARNER_PAGE_SIZE,
        select: {
          id: true, email: true, displayName: true, scope: true, status: true,
          expiresAt: true, acceptedAt: true, createdAt: true,
          council: { select: { name: true } }, school: { select: { name: true } },
          role: { select: { code: true } }, invitedBy: { select: { displayName: true } },
          membership: { select: { status: true } }
        }
      })
    ]);
    const userPageCount = getSchoolLearnerPageCount(matchedUserCount);
    const userPage = Math.min(parseSchoolLearnerPage(options.userPage), userPageCount);
    const users = await prisma.appUser.findMany({
      where: userWhere,
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      skip: (userPage - 1) * SCHOOL_LEARNER_PAGE_SIZE,
      take: SCHOOL_LEARNER_PAGE_SIZE,
      select: {
        id: true, displayName: true, emailSnapshot: true, status: true, createdAt: true,
        memberships: {
          select: {
            id: true, scope: true, status: true, startsAt: true, endsAt: true,
            council: { select: { name: true } }, school: { select: { name: true } },
            roles: { select: { role: { select: { code: true } } } }
          }
        }
      }
    });

    return {
      kind: "ready",
      actorName: profile.displayName,
      councils,
      schools,
      pendingSchoolSearch,
      pendingSchoolCount,
      pendingSchoolPage,
      pendingSchoolPageCount,
      pendingSchoolPageSize: SCHOOL_LEARNER_PAGE_SIZE,
      pendingSchools: pendingSchools.map((school) => ({
        id: school.id,
        name: school.name,
        officialCode: school.officialCode,
        schoolType: school.schoolType,
        administrator: school.memberships[0]
          ? { name: school.memberships[0].user.displayName, email: school.memberships[0].user.emailSnapshot }
          : null
      })),
      affiliationSearch,
      affiliationStatus,
      affiliationCount,
      affiliationPage,
      affiliationPageCount,
      affiliationPageSize: SCHOOL_LEARNER_PAGE_SIZE,
      affiliations: affiliations.map((item) => ({
        id: item.id, councilName: item.council.name, schoolName: item.school.name,
        status: item.status, startsAt: item.startsAt, endsAt: item.endsAt
      })),
      invitationSearch,
      invitationStatus,
      invitationCount,
      invitationPage,
      invitationPageCount,
      invitationPageSize: SCHOOL_LEARNER_PAGE_SIZE,
      invitations: invitations.map((item) => ({
        id: item.id,
        email: item.email,
        displayName: item.displayName,
        scope: item.scope,
        status: item.status === "PENDING" && item.expiresAt <= now ? "EXPIRED" : item.status,
        expiresAt: item.expiresAt,
        acceptedAt: item.acceptedAt,
        createdAt: item.createdAt,
        organisationName: item.council?.name ?? item.school?.name ?? "Organisation unavailable",
        roleCode: item.role.code,
        invitedByName: item.invitedBy.displayName,
        membershipStatus: item.membership?.status ?? null
      })),
      userSearch,
      userPage,
      userPageCount,
      userPageSize: SCHOOL_LEARNER_PAGE_SIZE,
      matchedUserCount,
      users: users.map((user) => ({
        id: user.id,
        displayName: user.displayName,
        email: user.emailSnapshot,
        status: user.status,
        createdAt: user.createdAt,
        councilMemberships: user.memberships.filter((membership) => membership.scope === "COUNCIL").map((membership) => ({
          councilName: membership.council?.name ?? "Unknown council",
          status: membership.status
        })),
        schoolMemberships: user.memberships.filter((membership) => membership.scope === "SCHOOL").map((membership) => ({
          schoolName: membership.school?.name ?? "Unknown school",
          status: membership.status
        })),
        memberships: user.memberships.map((membership) => ({
          id: membership.id,
          scope: membership.scope,
          organisationName: membership.scope === "PLATFORM" ? "Platform" :
            membership.scope === "COUNCIL" ? membership.council?.name ?? "Unknown council" :
            membership.school?.name ?? "Unknown school",
          status: membership.status,
          roleCodes: membership.roles.map((item) => item.role.code),
          startsAt: membership.startsAt,
          endsAt: membership.endsAt
        }))
      }))
    };
  } catch (error) {
    const value = error && typeof error === "object" ? error as { name?: unknown; code?: unknown } : {};
    console.error("Platform workspace query failed", {
      name: typeof value.name === "string" ? value.name : "UnknownError",
      code: typeof value.code === "string" ? value.code : undefined
    });
    return { kind: "unavailable" };
  } finally {
    await prisma.$disconnect().catch(() => undefined);
  }
}

export type PlatformGeographyWorkspace =
  | { kind: "unauthenticated" }
  | { kind: "forbidden" }
  | { kind: "unavailable" }
  | {
      kind: "ready";
      actorName: string;
      schoolCount: number;
      fullyAssignedSchoolCount: number;
      partiallyAssignedSchoolCount: number;
      invalidAssignedSchoolCount: number;
      unassignedSchoolCount: number;
      nodesByLevel: Record<string, number>;
      schools: Array<{
        id: string;
        name: string;
        officialCode: string | null;
        levels: Record<string, { code: string; name: string } | null>;
      }>;
      schoolSearch: string;
      schoolPage: number;
      schoolPageCount: number;
      schoolPageSize: number;
      matchedSchoolCount: number;
    };

export async function getPlatformGeographyWorkspace(options: { page?: unknown; search?: unknown } = {}): Promise<PlatformGeographyWorkspace> {
  let authUser;
  try {
    const supabase = await createSupabaseServerClient();
    const result = await supabase.auth.getUser();
    if (result.error || !result.data.user) return { kind: "unauthenticated" };
    authUser = result.data.user;
  } catch {
    return { kind: "unavailable" };
  }

  const prisma = createApplicationPrisma();
  try {
    const profile = await findAccessProfile(prisma, authUser.id);
    if (!profile || profile.status !== "ACTIVE") return { kind: "forbidden" };
    const context = resolveAccessContext(toAccessUser(profile), { type: "PLATFORM" });
    if (!context || !hasPermission(context, PLATFORM_GEOGRAPHY_MANAGE)) return { kind: "forbidden" };

    const now = new Date();
    const schoolSearch = String(options.search ?? "").trim().replace(/\s+/g, " ").slice(0, 80);
    const normalizedCodeSearch = schoolSearch.replace(/\s+/g, "").toUpperCase();
    const schoolWhere = {
      status: "ACTIVE" as const,
      ...(schoolSearch ? {
        OR: [
          { name: { contains: schoolSearch, mode: "insensitive" as const } },
          ...(normalizedCodeSearch ? [{ normalizedOfficialCode: { startsWith: normalizedCodeSearch } }] : [])
        ]
      } : {})
    };
    const [schoolCount, activeAssignments, nodeCounts, matchedSchoolCount] = await Promise.all([
      prisma.school.count({ where: { status: "ACTIVE" } }),
      prisma.schoolGeography.findMany({
        where: {
          school: { status: "ACTIVE" },
          validFrom: { lte: now },
          OR: [{ validTo: null }, { validTo: { gt: now } }]
        },
        select: { schoolId: true, level: true, geographyNodeId: true, node: { select: { parentId: true } } }
      }),
      prisma.geographyNode.groupBy({ by: ["level"], _count: { _all: true } }),
      prisma.school.count({ where: schoolWhere })
    ]);
    const schoolPageCount = getSchoolLearnerPageCount(matchedSchoolCount);
    const schoolPage = Math.min(parseSchoolLearnerPage(options.page), schoolPageCount);
    const schools = await prisma.school.findMany({
      where: schoolWhere,
      orderBy: [{ name: "asc" }, { id: "asc" }],
      skip: (schoolPage - 1) * SCHOOL_LEARNER_PAGE_SIZE,
      take: SCHOOL_LEARNER_PAGE_SIZE,
      select: {
        id: true, name: true, officialCode: true,
        geography: {
          where: { validFrom: { lte: now }, OR: [{ validTo: null }, { validTo: { gt: now } }] },
          select: { level: true, node: { select: { code: true, name: true } } }
        }
      }
    });

    const assignmentsBySchool = new Map<string, Map<string, { nodeId: string; parentId: string | null }>>();
    for (const assignment of activeAssignments) {
      const levels = assignmentsBySchool.get(assignment.schoolId) ?? new Map();
      levels.set(assignment.level, { nodeId: assignment.geographyNodeId, parentId: assignment.node.parentId });
      assignmentsBySchool.set(assignment.schoolId, levels);
    }
    let fullyAssignedSchoolCount = 0;
    let partiallyAssignedSchoolCount = 0;
    let invalidAssignedSchoolCount = 0;
    for (const levels of assignmentsBySchool.values()) {
      if (levels.size < 5) {
        partiallyAssignedSchoolCount += 1;
        continue;
      }
      const region = levels.get("REGION");
      const county = levels.get("COUNTY");
      const subcounty = levels.get("SUBCOUNTY");
      const zone = levels.get("ZONE");
      const cluster = levels.get("CLUSTER");
      const valid = region?.parentId === null &&
        county?.parentId === region?.nodeId &&
        subcounty?.parentId === county?.nodeId &&
        zone?.parentId === subcounty?.nodeId &&
        cluster?.parentId === zone?.nodeId;
      if (valid) fullyAssignedSchoolCount += 1;
      else invalidAssignedSchoolCount += 1;
    }
    const assignedSchoolCount = assignmentsBySchool.size;
    const unassignedSchoolCount = Math.max(0, schoolCount - assignedSchoolCount);

    const nodesByLevel: Record<string, number> = { REGION: 0, COUNTY: 0, SUBCOUNTY: 0, ZONE: 0, CLUSTER: 0 };
    for (const item of nodeCounts) nodesByLevel[item.level] = item._count._all;

    return {
      kind: "ready",
      actorName: profile.displayName,
      schoolCount,
      fullyAssignedSchoolCount,
      partiallyAssignedSchoolCount,
      invalidAssignedSchoolCount,
      unassignedSchoolCount,
      nodesByLevel,
      schoolSearch,
      schoolPage,
      schoolPageCount,
      schoolPageSize: SCHOOL_LEARNER_PAGE_SIZE,
      matchedSchoolCount,
      schools: schools.map((school) => {
        const levels: Record<string, { code: string; name: string } | null> = {
          REGION: null, COUNTY: null, SUBCOUNTY: null, ZONE: null, CLUSTER: null
        };
        for (const assignment of school.geography) levels[assignment.level] = assignment.node;
        return { id: school.id, name: school.name, officialCode: school.officialCode, levels };
      })
    };
  } catch (error) {
    const value = error && typeof error === "object" ? error as { name?: unknown; code?: unknown } : {};
    console.error("Platform geography workspace query failed", {
      name: typeof value.name === "string" ? value.name : "UnknownError",
      code: typeof value.code === "string" ? value.code : undefined
    });
    return { kind: "unavailable" };
  } finally {
    await prisma.$disconnect().catch(() => undefined);
  }
}
