import { createSupabaseServerClient } from "@/lib/supabase/server";
import { createApplicationPrisma } from "@/lib/db/prisma";
import { findAccessProfile, toAccessUser } from "@/lib/authz/repository";
import {
  hasPermission,
  resolveAccessContext,
  type AccessScope,
  type AccessUser,
  type ActiveAccessContext
} from "@/lib/modules/identity-access/domain/access";

export const COUNCIL_WORKSPACE_READ = "council.workspace.read";
export const SCHOOL_WORKSPACE_READ = "school.workspace.read";

export type WorkspaceMembership = {
  id: string;
  scope: "PLATFORM" | "COUNCIL" | "SCHOOL";
  organisationId: string | null;
  organisationName: string;
  status: string;
  canOpenWorkspace: boolean;
};

export type WorkspaceOverview =
  | { kind: "unauthenticated" }
  | { kind: "profile_missing"; email: string | null }
  | { kind: "account_inactive"; displayName: string; email: string | null }
  | { kind: "no_active_memberships"; displayName: string; email: string | null }
  | { kind: "pending_school_approval"; displayName: string; email: string | null; schools: Array<{ id: string; name: string }> }
  | { kind: "unavailable" }
  | {
      kind: "ready";
      displayName: string;
      email: string | null;
      memberships: WorkspaceMembership[];
    };

export type CouncilWorkspace =
  | { kind: "unauthenticated" }
  | { kind: "profile_missing" }
  | { kind: "forbidden" }
  | { kind: "not_found" }
  | { kind: "unavailable" }
  | {
      kind: "ready";
      displayName: string;
      email: string | null;
      context: ActiveAccessContext;
      council: {
        id: string;
        name: string;
        slug: string;
        timezone: string;
        schoolCount: number;
        assessmentCount: number;
        assessments: Array<{
          id: string;
          title: string;
          periodLabel: string;
          status: string;
          startsAt: Date | null;
          closesAt: Date | null;
          createdAt: Date;
        }>;
      };
    };

function safeDatabaseFailure(error: unknown, operation: string): void {
  const value = error && typeof error === "object" ? error as { name?: unknown; code?: unknown } : {};
  console.error("Application data operation failed", {
    operation,
    name: typeof value.name === "string" ? value.name : "UnknownError",
    code: typeof value.code === "string" ? value.code : undefined
  });
}

async function getAuthenticatedIdentity() {
  try {
    const supabase = await createSupabaseServerClient();
    const { data: { user }, error } = await supabase.auth.getUser();
    if (error || !user) return null;
    return { id: user.id, email: user.email ?? null } as const;
  } catch (error) {
    safeDatabaseFailure(error, "supabase_identity_lookup");
    return { kind: "unavailable" } as const;
  }
}

function scopeForMembership(membership: AccessUser["memberships"][number]): AccessScope | null {
  if (membership.scope === "PLATFORM" && !membership.councilId && !membership.schoolId) {
    return { type: "PLATFORM" };
  }
  if (membership.scope === "COUNCIL" && membership.councilId && !membership.schoolId) {
    return { type: "COUNCIL", councilId: membership.councilId };
  }
  if (membership.scope === "SCHOOL" && membership.schoolId && !membership.councilId) {
    return { type: "SCHOOL", schoolId: membership.schoolId };
  }
  return null;
}

export async function getWorkspaceOverview(): Promise<WorkspaceOverview> {
  const identity = await getAuthenticatedIdentity();
  if (!identity) return { kind: "unauthenticated" };
  if ("kind" in identity && identity.kind === "unavailable") return { kind: "unavailable" };

  const prisma = createApplicationPrisma();
  try {
    const profile = await findAccessProfile(prisma, identity.id);
    if (!profile) return { kind: "profile_missing", email: identity.email };
    if (profile.status !== "ACTIVE") {
      return { kind: "account_inactive", displayName: profile.displayName, email: identity.email };
    }

    const accessUser = toAccessUser(profile);
    const memberships: WorkspaceMembership[] = [];

    for (const membership of accessUser.memberships) {
      const scope = scopeForMembership(membership);
      if (!scope) continue;
      const context = resolveAccessContext(accessUser, scope);
      if (!context) continue;

      const organisationName =
        scope.type === "COUNCIL"
          ? membership.council?.name ?? "Council"
          : scope.type === "SCHOOL"
            ? membership.school?.name ?? "School"
            : "Platform administration";
      const organisationId =
        scope.type === "COUNCIL" ? scope.councilId :
        scope.type === "SCHOOL" ? scope.schoolId : null;

      memberships.push({
        id: membership.id,
        scope: membership.scope,
        organisationId,
        organisationName,
        status: membership.status,
        canOpenWorkspace:
          (scope.type === "COUNCIL" && hasPermission(context, COUNCIL_WORKSPACE_READ)) ||
          (scope.type === "PLATFORM" && hasPermission(context, "platform.workspace.read")) ||
          (scope.type === "SCHOOL" && hasPermission(context, SCHOOL_WORKSPACE_READ))
      });
    }

    if (memberships.length === 0) {
      const pendingSchools = accessUser.memberships
        .filter((membership) =>
          membership.scope === "SCHOOL" &&
          membership.status === "INVITED" &&
          membership.schoolId !== null &&
          membership.councilId === null &&
          membership.school?.status === "PENDING"
        )
        .map((membership) => ({
          id: membership.schoolId!,
          name: membership.school?.name ?? "Registered school"
        }));

      if (pendingSchools.length > 0) {
        return {
          kind: "pending_school_approval",
          displayName: profile.displayName,
          email: identity.email,
          schools: pendingSchools
        };
      }

      return { kind: "no_active_memberships", displayName: profile.displayName, email: identity.email };
    }

    return {
      kind: "ready",
      displayName: profile.displayName,
      email: identity.email,
      memberships
    };
  } catch (error) {
    safeDatabaseFailure(error, "workspace_overview");
    return { kind: "unavailable" };
  } finally {
    await prisma.$disconnect().catch((error: unknown) => safeDatabaseFailure(error, "workspace_disconnect"));
  }
}

export async function getCouncilWorkspace(councilId: string): Promise<CouncilWorkspace> {
  const identity = await getAuthenticatedIdentity();
  if (!identity) return { kind: "unauthenticated" };
  if ("kind" in identity && identity.kind === "unavailable") return { kind: "unavailable" };

  const prisma = createApplicationPrisma();
  try {
    const profile = await findAccessProfile(prisma, identity.id);
    if (!profile) return { kind: "profile_missing" };

    const accessUser = toAccessUser(profile);
    const context = resolveAccessContext(accessUser, { type: "COUNCIL", councilId });
    if (!context || !hasPermission(context, COUNCIL_WORKSPACE_READ)) {
      return { kind: "forbidden" };
    }

    const council = await prisma.council.findUnique({
      where: { id: councilId },
      select: {
        id: true,
        name: true,
        slug: true,
        timezone: true,
        status: true
      }
    });
    if (!council) return { kind: "not_found" };
    if (council.status !== "ACTIVE") return { kind: "forbidden" };

    const [schoolCount, assessmentCount, assessments] = await Promise.all([
      prisma.councilSchool.count({ where: { councilId, status: "ACTIVE" } }),
      prisma.assessment.count({ where: { councilId } }),
      prisma.assessment.findMany({
        where: { councilId },
        orderBy: { createdAt: "desc" },
        take: 8,
        select: {
          id: true,
          title: true,
          periodLabel: true,
          status: true,
          startsAt: true,
          closesAt: true,
          createdAt: true
        }
      })
    ]);

    return {
      kind: "ready",
      displayName: profile.displayName,
      email: identity.email,
      context,
      council: {
        id: council.id,
        name: council.name,
        slug: council.slug,
        timezone: council.timezone,
        schoolCount,
        assessmentCount,
        assessments
      }
    };
  } catch (error) {
    safeDatabaseFailure(error, "council_workspace");
    return { kind: "unavailable" };
  } finally {
    await prisma.$disconnect().catch((error: unknown) => safeDatabaseFailure(error, "council_workspace_disconnect"));
  }
}
