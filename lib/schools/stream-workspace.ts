import { createSupabaseServerClient } from "@/lib/supabase/server";
import { createApplicationPrisma } from "@/lib/db/prisma";
import { hasPermission, resolveAccessContext } from "@/lib/authz/access";
import { findAccessProfile, toAccessUser } from "@/lib/authz/repository";

export type SchoolStreamsWorkspace =
  | { kind: "unauthenticated" }
  | { kind: "profile_missing" }
  | { kind: "forbidden" }
  | { kind: "not_found" }
  | { kind: "unavailable" }
  | {
      kind: "ready";
      school: { id: string; name: string };
      streams: Array<{ id: string; code: string; name: string; status: string }>;
      canManage: boolean;
    };

export async function getSchoolStreamsWorkspace(schoolId: string): Promise<SchoolStreamsWorkspace> {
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

    const school = await prisma.school.findUnique({
      where: { id: schoolId },
      select: { id: true, name: true, status: true }
    });
    if (!school) return { kind: "not_found" };
    if (school.status !== "ACTIVE") return { kind: "forbidden" };

    const streams = await prisma.schoolStream.findMany({
      where: { schoolId },
      orderBy: [{ status: "asc" }, { name: "asc" }],
      select: { id: true, code: true, name: true, status: true }
    });
    return {
      kind: "ready",
      school: { id: school.id, name: school.name },
      streams,
      canManage: hasPermission(context, "school.streams.manage")
    };
  } catch (error) {
    const value = error && typeof error === "object" ? error as { name?: unknown; code?: unknown } : {};
    console.error("School streams query failed", {
      name: typeof value.name === "string" ? value.name : "UnknownError",
      code: typeof value.code === "string" ? value.code : undefined
    });
    return { kind: "unavailable" };
  } finally {
    await prisma.$disconnect().catch(() => undefined);
  }
}
