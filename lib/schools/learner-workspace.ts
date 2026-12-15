import { createSupabaseServerClient } from "@/lib/supabase/server";
import { createApplicationPrisma } from "@/lib/db/prisma";
import { hasPermission, resolveAccessContext } from "@/lib/authz/access";
import { findAccessProfile, toAccessUser } from "@/lib/authz/repository";
import { normalizeLearnerIdentifier } from "@/lib/modules/learner-registry";
import { getSchoolLearnerPageCount, parseSchoolLearnerPage, SCHOOL_LEARNER_PAGE_SIZE } from "@/lib/modules/learner-registry";

function nairobiToday(): Date {
  const parts = new Intl.DateTimeFormat("en-GB", { timeZone: "Africa/Nairobi", year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(new Date());
  const values = Object.fromEntries(parts.map((part) => [part.type, part.value]));
  return new Date(Date.UTC(Number(values.year), Number(values.month) - 1, Number(values.day)));
}

export type SchoolLearnersWorkspace =
  | { kind: "unauthenticated" }
  | { kind: "profile_missing" }
  | { kind: "forbidden" }
  | { kind: "not_found" }
  | { kind: "unavailable" }
  | {
      kind: "ready";
      school: { id: string; name: string; officialCode: string | null };
      actorName: string;
      learners: Array<{ enrolmentId: string; learnerId: string; learnerIdentifier: string; displayName: string; genderCode: string | null; startsOn: Date }>;
      streams: Array<{ id: string; code: string; name: string }>;
      total: number;
      page: number;
      pageCount: number;
      pageSize: number;
      identifier: string;
    };

export async function getSchoolLearnersWorkspace(
  schoolId: string,
  options: { page?: unknown; identifier?: unknown } = {}
): Promise<SchoolLearnersWorkspace> {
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
    if (!context || !hasPermission(context, "school.learners.manage")) return { kind: "forbidden" };

    const school = await prisma.school.findUnique({ where: { id: schoolId }, select: { id: true, name: true, officialCode: true, status: true } });
    if (!school) return { kind: "not_found" };
    if (school.status !== "ACTIVE") return { kind: "forbidden" };

    const today = nairobiToday();
    const identifier = String(options.identifier ?? "").trim().replace(/\s+/g, " ").slice(0, 100);
    const normalizedIdentifier = normalizeLearnerIdentifier(identifier).slice(0, 64);
    const where = {
      schoolId,
      status: "ACTIVE" as const,
      startsOn: { lte: today },
      OR: [{ endsOn: null }, { endsOn: { gt: today } }],
      ...(identifier ? { learner: { is: { OR: [
        { normalizedIdentifier: { startsWith: normalizedIdentifier } },
        { displayName: { contains: identifier, mode: "insensitive" as const } }
      ] } } } : {})
    };
    const [total, streams] = await Promise.all([
      prisma.schoolEnrolment.count({ where }),
      prisma.schoolStream.findMany({ where: { schoolId, status: "ACTIVE" }, orderBy: { name: "asc" }, select: { id: true, code: true, name: true } })
    ]);
    const pageCount = getSchoolLearnerPageCount(total);
    const page = Math.min(parseSchoolLearnerPage(options.page), pageCount);
    const enrolments = await prisma.schoolEnrolment.findMany({
      where,
      orderBy: [{ learner: { displayName: "asc" } }, { learnerId: "asc" }],
      skip: (page - 1) * SCHOOL_LEARNER_PAGE_SIZE,
      take: SCHOOL_LEARNER_PAGE_SIZE,
      select: { id: true, startsOn: true, learner: { select: { id: true, learnerIdentifier: true, displayName: true, genderCode: true } } }
    });

    return {
      kind: "ready",
      school: { id: school.id, name: school.name, officialCode: school.officialCode },
      actorName: profile.displayName,
      learners: enrolments.map((item) => ({
        enrolmentId: item.id, learnerId: item.learner.id, learnerIdentifier: item.learner.learnerIdentifier,
        displayName: item.learner.displayName, genderCode: item.learner.genderCode, startsOn: item.startsOn
      })),
      streams,
      total,
      page,
      pageCount,
      pageSize: SCHOOL_LEARNER_PAGE_SIZE,
      identifier
    };
  } catch (error) {
    const value = error && typeof error === "object" ? error as { name?: unknown; code?: unknown } : {};
    console.error("School learner workspace query failed", { name: typeof value.name === "string" ? value.name : "UnknownError", code: typeof value.code === "string" ? value.code : undefined });
    return { kind: "unavailable" };
  } finally {
    await prisma.$disconnect().catch(() => undefined);
  }
}
