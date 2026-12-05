"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { createApplicationPrisma } from "@/lib/db/prisma";
import { hasPermission, resolveAccessContext } from "@/lib/authz/access";
import { findAccessProfile, toAccessUser } from "@/lib/authz/repository";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

async function getAuthUserId(): Promise<string | null> {
  try {
    const supabase = await createSupabaseServerClient();
    const result = await supabase.auth.getUser();
    return result.error ? null : result.data.user?.id ?? null;
  } catch {
    return null;
  }
}

export async function createSchoolTeacherAssignment(formData: FormData): Promise<void> {
  const schoolId = String(formData.get("schoolId") ?? "");
  const membershipId = String(formData.get("membershipId") ?? "");
  const areaId = String(formData.get("areaId") ?? "");
  const rawStreamId = String(formData.get("schoolStreamId") ?? "");
  const schoolStreamId = rawStreamId || null;
  if (![schoolId, membershipId, areaId].every((value) => UUID.test(value)) ||
      (schoolStreamId !== null && !UUID.test(schoolStreamId))) {
    redirect("/workspace/schools/" + schoolId + "/teaching-assignments?error=invalid_input");
  }
  const authUserId = await getAuthUserId();
  if (!authUserId) redirect("/login");
  const prisma = createApplicationPrisma();
  try {
    const outcome = await prisma.$transaction(async (tx) => {
      const actor = await findAccessProfile(tx, authUserId);
      if (!actor || actor.status !== "ACTIVE") return "forbidden" as const;
      const context = resolveAccessContext(toAccessUser(actor), { type: "SCHOOL", schoolId });
      if (!context || !hasPermission(context, "school.staff.manage")) return "forbidden" as const;

      const teacher = await tx.membership.findFirst({
        where: {
          id: membershipId, scope: "SCHOOL", schoolId, councilId: null, status: "ACTIVE",
          AND: [
            { OR: [{ startsAt: null }, { startsAt: { lte: new Date() } }] },
            { OR: [{ endsAt: null }, { endsAt: { gt: new Date() } }] }
          ],
          user: { status: "ACTIVE" },
          roles: { some: { role: { code: "SCHOOL_TEACHER" } } }
        },
        select: { id: true }
      });
      if (!teacher) return "teacher_unavailable" as const;

      const area = await tx.assessmentLearningArea.findFirst({
        where: {
          id: areaId, status: "ACTIVE",
          grade: {
            is: {
              status: "ACTIVE",
              assessment: {
                is: {
                  status: { not: "ARCHIVED" },
                  council: { is: { status: "ACTIVE" } },
                  participations: {
                    some: {
                      status: { in: ["ACCEPTED", "ACTIVE"] },
                      councilSchool: { is: { schoolId, status: "ACTIVE", school: { is: { status: "ACTIVE" } } } }
                    }
                  }
                }
              }
            }
          }
        },
        select: { id: true }
      });
      if (!area) return "learning_area_unavailable" as const;

      if (schoolStreamId) {
        const stream = await tx.schoolStream.findFirst({
          where: { id: schoolStreamId, schoolId, status: "ACTIVE" },
          select: { id: true }
        });
        if (!stream) return "stream_unavailable" as const;
      }

      const existing = await tx.teacherAssignment.findFirst({
        where: { membershipId, assessmentLearningAreaId: areaId, schoolStreamId },
        select: { id: true, status: true }
      });
      if (existing?.status === "ACTIVE") return "already_assigned" as const;
      const assignment = existing
        ? await tx.teacherAssignment.update({
            where: { id: existing.id },
            data: { status: "ACTIVE", assignedBy: actor.id },
            select: { id: true }
          })
        : await tx.teacherAssignment.create({
            data: { membershipId, assessmentLearningAreaId: areaId, schoolStreamId, assignedBy: actor.id },
            select: { id: true }
          });

      await tx.auditEvent.create({
        data: {
          actorUserId: actor.id, scopeType: "SCHOOL", scopeId: schoolId,
          action: "SCHOOL_TEACHING_ASSIGNMENT_CREATED", resourceType: "TEACHER_ASSIGNMENT",
          resourceId: assignment.id,
          reason: "School administrator assigned a teacher to an assessment learning area and optional class stream.",
          afterRef: { membershipId, assessmentLearningAreaId: areaId, schoolStreamId }
        }
      });
      return "success" as const;
    }, { isolationLevel: "Serializable" });

    revalidatePath("/workspace/schools/" + schoolId + "/teaching-assignments");
    revalidatePath("/workspace/schools/" + schoolId + "/staff");
    if (outcome === "success") redirect("/workspace/schools/" + schoolId + "/teaching-assignments?result=assigned");
    redirect("/workspace/schools/" + schoolId + "/teaching-assignments?error=" + outcome);
  } catch (error) {
    if (error && typeof error === "object" && "digest" in error) throw error;
    console.error("School teaching assignment failed", { code: error && typeof error === "object" ? (error as { code?: string }).code : "UNKNOWN" });
    redirect("/workspace/schools/" + schoolId + "/teaching-assignments?error=assignment_failed");
  } finally {
    await prisma.$disconnect().catch(() => undefined);
  }
}

export async function deactivateSchoolTeacherAssignment(formData: FormData): Promise<void> {
  const schoolId = String(formData.get("schoolId") ?? "");
  const assignmentId = String(formData.get("assignmentId") ?? "");
  if (!UUID.test(schoolId) || !UUID.test(assignmentId)) redirect("/workspace");
  const authUserId = await getAuthUserId();
  if (!authUserId) redirect("/login");
  const prisma = createApplicationPrisma();
  try {
    const outcome = await prisma.$transaction(async (tx) => {
      const actor = await findAccessProfile(tx, authUserId);
      if (!actor || actor.status !== "ACTIVE") return "forbidden" as const;
      const context = resolveAccessContext(toAccessUser(actor), { type: "SCHOOL", schoolId });
      if (!context || !hasPermission(context, "school.staff.manage")) return "forbidden" as const;
      const assignment = await tx.teacherAssignment.findFirst({
        where: { id: assignmentId, membership: { is: { schoolId, scope: "SCHOOL" } }, status: "ACTIVE" },
        select: { id: true, membershipId: true, assessmentLearningAreaId: true, schoolStreamId: true }
      });
      if (!assignment) return "assignment_unavailable" as const;
      await tx.teacherAssignment.update({ where: { id: assignment.id }, data: { status: "INACTIVE" } });
      await tx.auditEvent.create({
        data: {
          actorUserId: actor.id, scopeType: "SCHOOL", scopeId: schoolId,
          action: "SCHOOL_TEACHING_ASSIGNMENT_DEACTIVATED", resourceType: "TEACHER_ASSIGNMENT",
          resourceId: assignment.id,
          reason: "School administrator removed a teacher's active assessment learning-area assignment.",
          beforeRef: { membershipId: assignment.membershipId, assessmentLearningAreaId: assignment.assessmentLearningAreaId, schoolStreamId: assignment.schoolStreamId },
          afterRef: { status: "INACTIVE" }
        }
      });
      return "success" as const;
    }, { isolationLevel: "Serializable" });
    revalidatePath("/workspace/schools/" + schoolId + "/teaching-assignments");
    if (outcome === "success") redirect("/workspace/schools/" + schoolId + "/teaching-assignments?result=removed");
    redirect("/workspace/schools/" + schoolId + "/teaching-assignments?error=" + outcome);
  } catch (error) {
    if (error && typeof error === "object" && "digest" in error) throw error;
    redirect("/workspace/schools/" + schoolId + "/teaching-assignments?error=assignment_failed");
  } finally {
    await prisma.$disconnect().catch(() => undefined);
  }
}
