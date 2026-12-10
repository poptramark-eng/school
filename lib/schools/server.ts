import { createSupabaseServerClient } from "@/lib/supabase/server";
import { createApplicationPrisma } from "@/lib/db/prisma";
import { hasPermission, resolveAccessContext } from "@/lib/authz/access";
import { findAccessProfile, toAccessUser } from "@/lib/authz/repository";

export type SchoolWorkspace =
  | { kind: "unauthenticated" }
  | { kind: "profile_missing" }
  | { kind: "forbidden" }
  | { kind: "not_found" }
  | { kind: "unavailable" }
  | {
      kind: "ready";
      actorName: string;
      canRespond: boolean;
      canManageLearners: boolean;
      canManageStreams: boolean;
      canManageStaff: boolean;
      teacherAssignments: Array<{
        id: string; assessmentId: string; title: string; periodLabel: string;
        assessmentStatus: string; grade: string; area: string; stream: string | null; closesAt: Date | null;
      }>;
      publishedAssessmentIds: string[];
      school: { id: string; name: string; officialCode: string | null };
      invitations: Array<{
        id: string;
        status: string;
        invitedAt: Date | null;
        acceptedAt: Date | null;
        requiredSubmission: boolean;
        canRespond: boolean;
        assessment: {
          id: string;
          title: string;
          periodLabel: string;
          status: string;
          startsAt: Date | null;
          closesAt: Date | null;
          councilName: string;
          timezone: string;
        };
        grades: Array<{ gradeCode: string; gradeLabel: string }>;
      }>;
    };

export async function getSchoolWorkspace(schoolId: string): Promise<SchoolWorkspace> {
  let identity;
  try {
    const supabase = await createSupabaseServerClient();
    const result = await supabase.auth.getUser();
    if (result.error || !result.data.user) return { kind: "unauthenticated" };
    identity = result.data.user;
  } catch {
    return { kind: "unavailable" };
  }

  const prisma = createApplicationPrisma();
  try {
    const profile = await findAccessProfile(prisma, identity.id);
    if (!profile) return { kind: "profile_missing" };
    const context = resolveAccessContext(toAccessUser(profile), { type: "SCHOOL", schoolId });
    if (!context || !hasPermission(context, "school.workspace.read")) return { kind: "forbidden" };

    const school = await prisma.school.findUnique({
      where: { id: schoolId },
      select: { id: true, name: true, officialCode: true, status: true }
    });
    if (!school) return { kind: "not_found" };
    if (school.status !== "ACTIVE") return { kind: "forbidden" };

    const now = new Date();
    const rows = await prisma.assessmentSchool.findMany({
      where: {
        councilSchool: { schoolId, status: "ACTIVE", school: { status: "ACTIVE" }, AND: [{ OR: [{ startsAt: null }, { startsAt: { lte: now } }] }, { OR: [{ endsAt: null }, { endsAt: { gt: now } }] }] },
        assessment: { status: { in: ["CONFIGURED", "OPEN", "CLOSED_TO_SUBMISSIONS", "UNDER_REVIEW", "APPROVED", "PUBLISHED", "ARCHIVED"] }, council: { status: "ACTIVE" } },
        status: { in: ["INVITED", "ACCEPTED", "DECLINED", "ACTIVE"] }
      },
      orderBy: [{ assessment: { startsAt: "asc" } }, { invitedAt: "desc" }],
      take: 100,
      select: {
        id: true, status: true, invitedAt: true, acceptedAt: true, requiredSubmission: true,
        assessment: {
          select: {
            id: true, title: true, periodLabel: true, status: true, startsAt: true, closesAt: true,
            council: { select: { name: true, timezone: true } }
          }
        },
        grades: { select: { grade: { select: { gradeCode: true, gradeLabel: true } } } }
      }
    });

    const canRespond = hasPermission(context, "school.assessments.respond");
    const canManageStaff = hasPermission(context, "school.staff.manage");
    const acceptedAssessmentIds = [...new Set(rows.filter((row) => row.status === "ACCEPTED" || row.status === "ACTIVE").map((row) => row.assessment.id))];
    const teacherAssignmentRows = !canManageStaff && acceptedAssessmentIds.length
      ? await prisma.teacherAssignment.findMany({
          where: {
            membershipId: context.membership.id,
            status: "ACTIVE",
            learningArea: {
              is: {
                status: "ACTIVE",
                grade: { is: { status: "ACTIVE", assessmentId: { in: acceptedAssessmentIds } } }
              }
            }
          },
          orderBy: [{ learningArea: { grade: { assessment: { startsAt: "asc" } } } }, { learningArea: { name: "asc" } }],
          select: {
            id: true,
            schoolStream: { select: { name: true } },
            learningArea: {
              select: {
                name: true,
                grade: {
                  select: {
                    gradeLabel: true,
                    assessment: { select: { id: true, title: true, periodLabel: true, status: true, closesAt: true } }
                  }
                }
              }
            }
          }
        })
      : [];
    const published = rows.length ? await prisma.publication.findMany({
      where: { status: "PUBLISHED", snapshot: { reportRun: { assessmentId: { in: rows.map((row) => row.assessment.id) } } } },
      select: { snapshot: { select: { reportRun: { select: { assessmentId: true } } } } }
    }) : [];
    const publishedAssessmentIds = [...new Set(published.map((item) => item.snapshot.reportRun.assessmentId))];
    return {
      kind: "ready",
      actorName: profile.displayName,
      canRespond,
      canManageLearners: hasPermission(context, "school.learners.manage"),
      canManageStreams: hasPermission(context, "school.streams.manage"),
      canManageStaff,
      teacherAssignments: teacherAssignmentRows.map((item) => ({
        id: item.id,
        assessmentId: item.learningArea.grade.assessment.id,
        title: item.learningArea.grade.assessment.title,
        periodLabel: item.learningArea.grade.assessment.periodLabel,
        assessmentStatus: item.learningArea.grade.assessment.status,
        grade: item.learningArea.grade.gradeLabel,
        area: item.learningArea.name,
        stream: item.schoolStream?.name ?? null,
        closesAt: item.learningArea.grade.assessment.closesAt
      })),
      publishedAssessmentIds,
      school: { id: school.id, name: school.name, officialCode: school.officialCode },
      invitations: rows.map((row) => ({
        id: row.id,
        status: row.status,
        invitedAt: row.invitedAt,
        acceptedAt: row.acceptedAt,
        requiredSubmission: row.requiredSubmission,
        canRespond: canRespond && row.status === "INVITED" && row.assessment.status === "CONFIGURED" && !!row.assessment.closesAt && row.assessment.closesAt > now,
        assessment: {
          id: row.assessment.id,
          title: row.assessment.title,
          periodLabel: row.assessment.periodLabel,
          status: row.assessment.status,
          startsAt: row.assessment.startsAt,
          closesAt: row.assessment.closesAt,
          councilName: row.assessment.council.name,
          timezone: row.assessment.council.timezone
        },
        grades: row.grades.map((item) => item.grade)
      }))
    };
  } catch (error) {
    const value = error && typeof error === "object" ? error as { name?: unknown; code?: unknown } : {};
    console.error("School workspace query failed", {
      name: typeof value.name === "string" ? value.name : "UnknownError",
      code: typeof value.code === "string" ? value.code : undefined
    });
    return { kind: "unavailable" };
  } finally {
    await prisma.$disconnect().catch(() => undefined);
  }
}
