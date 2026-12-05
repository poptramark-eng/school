import { createSupabaseServerClient } from "@/lib/supabase/server";
import { createApplicationPrisma } from "@/lib/db/prisma";
import { hasPermission, resolveAccessContext } from "@/lib/authz/access";
import { findAccessProfile, toAccessUser } from "@/lib/authz/repository";

export type SchoolTeachingAssignmentsWorkspace =
  | { kind: "unauthenticated" }
  | { kind: "profile_missing" }
  | { kind: "forbidden" }
  | { kind: "not_found" }
  | { kind: "unavailable" }
  | {
      kind: "ready";
      school: { id: string; name: string };
      teachers: Array<{ membershipId: string; name: string; email: string | null }>;
      streams: Array<{ id: string; name: string; code: string }>;
      assessments: Array<{
        id: string; title: string; periodLabel: string;
        grades: Array<{ id: string; label: string; areas: Array<{ id: string; code: string; name: string }> }>;
      }>;
      assignments: Array<{
        id: string; teacher: string; assessment: string; periodLabel: string;
        grade: string; area: string; stream: string | null; createdAt: Date;
      }>;
    };

export async function getSchoolTeachingAssignmentsWorkspace(schoolId: string): Promise<SchoolTeachingAssignmentsWorkspace> {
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
    if (!context || !hasPermission(context, "school.staff.manage")) return { kind: "forbidden" };

    const school = await prisma.school.findUnique({ where: { id: schoolId }, select: { id: true, name: true, status: true } });
    if (!school) return { kind: "not_found" };
    if (school.status !== "ACTIVE") return { kind: "forbidden" };

    const now = new Date();
    const [memberships, streams, participationRows, assignmentRows] = await Promise.all([
      prisma.membership.findMany({
        where: {
          scope: "SCHOOL", schoolId, councilId: null, status: "ACTIVE",
          AND: [
            { OR: [{ startsAt: null }, { startsAt: { lte: now } }] },
            { OR: [{ endsAt: null }, { endsAt: { gt: now } }] }
          ],
          roles: { some: { role: { code: "SCHOOL_TEACHER" } } },
          user: { status: "ACTIVE" }
        },
        orderBy: { user: { displayName: "asc" } },
        select: { id: true, user: { select: { displayName: true, emailSnapshot: true } } }
      }),
      prisma.schoolStream.findMany({
        where: { schoolId, status: "ACTIVE" }, orderBy: { name: "asc" },
        select: { id: true, name: true, code: true }
      }),
      prisma.assessmentSchool.findMany({
        where: {
          status: { in: ["ACCEPTED", "ACTIVE"] },
          councilSchool: { schoolId, status: "ACTIVE", school: { status: "ACTIVE" } },
          assessment: { status: { not: "ARCHIVED" }, council: { status: "ACTIVE" } }
        },
        orderBy: { assessment: { createdAt: "desc" } },
        select: {
          assessment: {
            select: {
              id: true, title: true, periodLabel: true,
              grades: {
                where: { status: "ACTIVE" }, orderBy: { gradeCode: "asc" },
                select: {
                  id: true, gradeLabel: true,
                  areas: { where: { status: "ACTIVE" }, orderBy: { displayOrder: "asc" }, select: { id: true, code: true, name: true } }
                }
              }
            }
          }
        }
      }),
      prisma.teacherAssignment.findMany({
        where: { membership: { is: { schoolId, scope: "SCHOOL" } }, status: "ACTIVE" },
        orderBy: { createdAt: "desc" },
        select: {
          id: true, createdAt: true,
          membership: { select: { user: { select: { displayName: true } } } },
          learningArea: { select: { name: true, grade: { select: { gradeLabel: true, assessment: { select: { title: true, periodLabel: true } } } } } },
          schoolStream: { select: { name: true } }
        }
      })
    ]);

    const assessments = [...new Map(participationRows.map((row) => [row.assessment.id, row.assessment])).values()];
    return {
      kind: "ready",
      school: { id: school.id, name: school.name },
      teachers: memberships.map((item) => ({ membershipId: item.id, name: item.user.displayName, email: item.user.emailSnapshot })),
      streams,
      assessments: assessments.map((assessment) => ({
        id: assessment.id, title: assessment.title, periodLabel: assessment.periodLabel,
        grades: assessment.grades.map((grade) => ({
          id: grade.id, label: grade.gradeLabel,
          areas: grade.areas
        }))
      })),
      assignments: assignmentRows.map((item) => ({
        id: item.id, teacher: item.membership.user.displayName,
        assessment: item.learningArea.grade.assessment.title,
        periodLabel: item.learningArea.grade.assessment.periodLabel,
        grade: item.learningArea.grade.gradeLabel, area: item.learningArea.name,
        stream: item.schoolStream?.name ?? null, createdAt: item.createdAt
      }))
    };
  } catch (error) {
    console.error("School teaching assignments query failed", {
      name: error instanceof Error ? error.name : "UnknownError",
      code: error && typeof error === "object" ? (error as { code?: string }).code : undefined
    });
    return { kind: "unavailable" };
  } finally {
    await prisma.$disconnect().catch(() => undefined);
  }
}
