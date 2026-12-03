import { createSupabaseServerClient } from "@/lib/supabase/server";
import { createApplicationPrisma } from "@/lib/db/prisma";
import { hasPermission, resolveAccessContext } from "@/lib/authz/access";
import { findAccessProfile, toAccessUser } from "@/lib/authz/repository";

export const PLATFORM_WORKSPACE_READ = "platform.workspace.read";
export const PLATFORM_USERS_PROVISION = "platform.users.provision";

export type PlatformWorkspace =
  | { kind: "unauthenticated" }
  | { kind: "forbidden" }
  | { kind: "unavailable" }
  | {
      kind: "ready";
      actorName: string;
      councils: Array<{ id: string; name: string; slug: string }>;
      schools: Array<{ id: string; name: string; officialCode: string | null }>;
      users: Array<{
        id: string;
        displayName: string;
        email: string | null;
        status: string;
        createdAt: Date;
        councilMemberships: Array<{ councilName: string; status: string }>;
        schoolMemberships: Array<{ schoolName: string; status: string }>;
      }>;
    };

export async function getPlatformWorkspace(): Promise<PlatformWorkspace> {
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
    if (!context || !hasPermission(context, PLATFORM_WORKSPACE_READ)) return { kind: "forbidden" };

    const [councils, schools, users] = await Promise.all([
      prisma.council.findMany({
        where: { status: "ACTIVE" },
        orderBy: { name: "asc" },
        select: { id: true, name: true, slug: true }
      }),
      prisma.school.findMany({ where: { status: "ACTIVE" }, orderBy: { name: "asc" }, select: { id: true, name: true, officialCode: true } }),
      prisma.appUser.findMany({
        orderBy: { createdAt: "desc" },
        take: 100,
        select: {
          id: true, displayName: true, emailSnapshot: true, status: true, createdAt: true,
          memberships: {
            where: { scope: "COUNCIL" },
            select: { status: true, council: { select: { name: true } } }
          },
          schoolMemberships: {
            where: { scope: "SCHOOL" },
            select: { status: true, school: { select: { name: true } } }
          }
        }
      })
    ]);

    return {
      kind: "ready",
      actorName: profile.displayName,
      councils,
      schools,
      users: users.map((user) => ({
        id: user.id,
        displayName: user.displayName,
        email: user.emailSnapshot,
        status: user.status,
        createdAt: user.createdAt,
        councilMemberships: user.memberships.map((membership) => ({
          councilName: membership.council?.name ?? "Unknown council",
          status: membership.status
        })),
        schoolMemberships: user.schoolMemberships.map((membership) => ({
          schoolName: membership.school?.name ?? "Unknown school",
          status: membership.status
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