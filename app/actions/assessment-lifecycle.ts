"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { createApplicationPrisma } from "@/lib/db/prisma";
import { hasPermission, resolveAccessContext } from "@/lib/authz/access";
import { findAccessProfile, toAccessUser } from "@/lib/authz/repository";
import { getAssessmentCloseBlocker, getAssessmentOpenBlocker } from "@/lib/assessments/lifecycle";
import { buildSchoolGeographySnapshot, GEOGRAPHY_LEVELS } from "@/lib/geography/snapshot";
import type { Prisma } from "@/generated/prisma/client";

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

async function lockSchoolGeographyAssignments(
  tx: Prisma.TransactionClient,
  schoolIds: string[]
): Promise<void> {
  for (const schoolId of [...new Set(schoolIds)].sort()) {
    for (const level of GEOGRAPHY_LEVELS) {
      await tx.$queryRaw`SELECT pg_advisory_xact_lock(
        hashtextextended('school_geography:' || ${schoolId}::text || ':' || ${level}::text, 0)
      )`;
    }
  }
}

export async function openCouncilAssessment(formData: FormData): Promise<void> {
  const councilId = String(formData.get("councilId") ?? "");
  const assessmentId = String(formData.get("assessmentId") ?? "");
  if (![councilId, assessmentId].every((value) => UUID_PATTERN.test(value))) redirect("/workspace");

  let authUserId: string | null = null;
  try {
    const supabase = await createSupabaseServerClient();
    const result = await supabase.auth.getUser();
    if (!result.error && result.data.user) authUserId = result.data.user.id;
  } catch {
    authUserId = null;
  }
  if (!authUserId) redirect("/login");

  const prisma = createApplicationPrisma();
  try {
    const outcome = await prisma.$transaction(async (tx) => {
      const actor = await findAccessProfile(tx, authUserId);
      if (!actor || actor.status !== "ACTIVE") return "forbidden" as const;
      const context = resolveAccessContext(toAccessUser(actor), { type: "COUNCIL", councilId });
      if (!context || !hasPermission(context, "council.assessments.open")) return "forbidden" as const;

      const now = new Date();
      const assessment = await tx.assessment.findFirst({
        where: { id: assessmentId, councilId },
        select: {
          id: true, status: true, startsAt: true, closesAt: true,
          grades: {
            where: { status: "ACTIVE" },
            select: { id: true, areas: { where: { status: "ACTIVE" }, select: { id: true } } }
          },
          participations: {
            select: {
              id: true, status: true, requiredSubmission: true, geographySnapshot: true,
              grades: { select: { assessmentGradeId: true } },
              councilSchool: {
                select: {
                  schoolId: true, status: true, startsAt: true, endsAt: true,
                  school: { select: { status: true } }
                }
              }
            }
          }
        }
      });
      if (!assessment) return "not_found" as const;

      const blocker = getAssessmentOpenBlocker({
        status: assessment.status,
        startsAt: assessment.startsAt,
        closesAt: assessment.closesAt,
        now,
        gradeIds: assessment.grades.map((grade) => grade.id),
        gradeIdsWithAreas: new Set(assessment.grades.filter((grade) => grade.areas.length > 0).map((grade) => grade.id)),
        participants: assessment.participations.map((participation) => ({
          status: participation.status,
          requiredSubmission: participation.requiredSubmission,
          affiliationActive:
            participation.councilSchool.status === "ACTIVE" &&
            (!participation.councilSchool.startsAt || participation.councilSchool.startsAt <= now) &&
            (!participation.councilSchool.endsAt || participation.councilSchool.endsAt > now),
          schoolActive: participation.councilSchool.school.status === "ACTIVE",
          gradeIds: participation.grades.map((grade) => grade.assessmentGradeId)
        }))
      });
      if (blocker) return blocker;

      const participatingSchools = assessment.participations.filter((item) =>
        item.status === "ACCEPTED" || item.status === "ACTIVE"
      );
      if (participatingSchools.some((item) => item.geographySnapshot !== null)) return "geography_snapshot_conflict" as const;

      await lockSchoolGeographyAssignments(
        tx,
        participatingSchools.map((item) => item.councilSchool.schoolId)
      );
      const schoolIds = [...new Set(participatingSchools.map((item) => item.councilSchool.schoolId))];
      const geographyAssignments = await tx.schoolGeography.findMany({
        where: {
          schoolId: { in: schoolIds },
          validFrom: { lte: now },
          OR: [{ validTo: null }, { validTo: { gt: now } }]
        },
        select: {
          id: true, schoolId: true, level: true, validFrom: true, validTo: true,
          node: { select: { id: true, level: true, code: true, name: true, sourceVersion: true, parentId: true } }
        }
      });
      const geographyNodeIds = [...new Set(geographyAssignments.map((assignment) => assignment.node.id))].sort();
      for (const nodeId of geographyNodeIds) {
        await tx.$queryRaw`SELECT id FROM geography_node WHERE id = ${nodeId}::uuid FOR SHARE`;
      }
      const geographyNodes = geographyNodeIds.length ? await tx.geographyNode.findMany({
        where: { id: { in: geographyNodeIds } },
        select: { id: true, code: true, name: true, sourceVersion: true, parentId: true }
      }) : [];
      const geographyNodeById = new Map(geographyNodes.map((node) => [node.id, node]));

      const assignmentsBySchool = new Map<string, typeof geographyAssignments>();
      for (const assignment of geographyAssignments) {
        const current = assignmentsBySchool.get(assignment.schoolId) ?? [];
        current.push(assignment);
        assignmentsBySchool.set(assignment.schoolId, current);
      }

      const geographySnapshotCounts: Record<string, number> = {
        COMPLETE: 0, INCOMPLETE: 0, UNASSIGNED: 0, INVALID: 0
      };
      for (const participation of participatingSchools) {
        const schoolAssignments = assignmentsBySchool.get(participation.councilSchool.schoolId) ?? [];
        const geographySnapshot = buildSchoolGeographySnapshot({
          effectiveAt: now,
          capturedAt: now,
          assignments: schoolAssignments.map((assignment) => ({
            assignmentId: assignment.id,
            nodeId: assignment.node.id,
            level: assignment.level,
            code: geographyNodeById.get(assignment.node.id)?.code ?? assignment.node.code,
            name: geographyNodeById.get(assignment.node.id)?.name ?? assignment.node.name,
            sourceVersion: geographyNodeById.get(assignment.node.id)?.sourceVersion ?? assignment.node.sourceVersion,
            parentNodeId: geographyNodeById.get(assignment.node.id)?.parentId ?? assignment.node.parentId,
            validFrom: assignment.validFrom,
            validTo: assignment.validTo
          }))
        });
        const saved = await tx.assessmentSchool.updateMany({
          where: { id: participation.id, assessmentId, status: participation.status },
          data: { geographySnapshot: geographySnapshot as Prisma.InputJsonValue }
        });
        if (saved.count !== 1) return "geography_snapshot_conflict" as const;
        geographySnapshotCounts[geographySnapshot.status] += 1;
      }

      const changed = await tx.assessment.updateMany({
        where: { id: assessmentId, councilId, status: "CONFIGURED" },
        data: { status: "OPEN" }
      });
      if (changed.count !== 1) return "not_configured" as const;

      const acceptedRequired = assessment.participations.filter((item) => item.requiredSubmission && (item.status === "ACCEPTED" || item.status === "ACTIVE"));
      await tx.auditEvent.create({
        data: {
          actorUserId: actor.id,
          scopeType: "COUNCIL",
          scopeId: councilId,
          action: "ASSESSMENT_OPENED",
          resourceType: "ASSESSMENT",
          resourceId: assessmentId,
          reason: "Configured assessment opened after scheduled-window, active-affiliation, learning-area, grade-coverage and required-school acceptance checks. Accepted participations received immutable effective-dated geography snapshots.",
          beforeRef: { status: "CONFIGURED" },
          afterRef: {
            status: "OPEN",
            startsAt: assessment.startsAt?.toISOString(),
            closesAt: assessment.closesAt?.toISOString(),
            requiredSchoolCount: acceptedRequired.length,
            gradeCount: assessment.grades.length,
            geographySnapshotSchemaVersion: 1,
            geographySnapshotEffectiveAt: now.toISOString(),
            geographySnapshotCounts
          }
        }
      });
      return "success" as const;
    }, { isolationLevel: "Serializable" });

    if (outcome === "success") {
      revalidatePath("/workspace/councils/" + councilId);
      revalidatePath("/workspace/councils/" + councilId + "/assessments/" + assessmentId);
      redirect("/workspace/councils/" + councilId + "/assessments/" + assessmentId + "?opened=1");
    }
    redirect("/workspace/councils/" + councilId + "/assessments/" + assessmentId + "?error=" + outcome);
  } catch (caught) {
    if (caught && typeof caught === "object" && "digest" in caught) throw caught;
    const code = caught && typeof caught === "object" ? (caught as { code?: unknown }).code : undefined;
    console.error("Council assessment opening failed", { code: typeof code === "string" ? code : "UNKNOWN" });
    redirect("/workspace/councils/" + councilId + "/assessments/" + assessmentId + "?error=open_failed");
  } finally {
    await prisma.$disconnect().catch(() => undefined);
  }
}


export async function closeCouncilAssessment(formData: FormData): Promise<void> {
  const councilId = String(formData.get("councilId") ?? "");
  const assessmentId = String(formData.get("assessmentId") ?? "");
  if (![councilId, assessmentId].every((value) => UUID_PATTERN.test(value))) redirect("/workspace");

  let authUserId: string | null = null;
  try {
    const supabase = await createSupabaseServerClient();
    const result = await supabase.auth.getUser();
    if (!result.error && result.data.user) authUserId = result.data.user.id;
  } catch {
    authUserId = null;
  }
  if (!authUserId) redirect("/login");

  const prisma = createApplicationPrisma();
  try {
    const outcome = await prisma.$transaction(async (tx) => {
      const actor = await findAccessProfile(tx, authUserId);
      if (!actor || actor.status !== "ACTIVE") return "forbidden" as const;
      const context = resolveAccessContext(toAccessUser(actor), { type: "COUNCIL", councilId });
      if (!context || !hasPermission(context, "council.assessments.close")) return "forbidden" as const;

      const assessment = await tx.assessment.findFirst({
        where: { id: assessmentId, councilId },
        select: {
          id: true,
          status: true,
          closesAt: true,
          participations: {
            select: { status: true, submission: { select: { status: true } } }
          }
        }
      });
      if (!assessment) return "not_found" as const;

      const now = new Date();
      const blocker = getAssessmentCloseBlocker({
        status: assessment.status,
        closesAt: assessment.closesAt,
        now
      });
      if (blocker) return blocker;

      const changed = await tx.assessment.updateMany({
        where: { id: assessmentId, councilId, status: "OPEN", closesAt: { lte: now } },
        data: { status: "CLOSED_TO_SUBMISSIONS" }
      });
      if (changed.count !== 1) return "not_open" as const;

      const submissionCounts = assessment.participations.reduce<Record<string, number>>((counts, participation) => {
        const status = participation.submission?.status ?? "NOT_STARTED";
        counts[status] = (counts[status] ?? 0) + 1;
        return counts;
      }, {});
      const participationCounts = assessment.participations.reduce<Record<string, number>>((counts, participation) => {
        counts[participation.status] = (counts[participation.status] ?? 0) + 1;
        return counts;
      }, {});

      await tx.auditEvent.create({
        data: {
          actorUserId: actor.id,
          scopeType: "COUNCIL",
          scopeId: councilId,
          action: "ASSESSMENT_CLOSED_TO_SUBMISSIONS",
          resourceType: "ASSESSMENT",
          resourceId: assessmentId,
          reason: "Council administrator closed assessment intake after the configured closing time. Existing school submission and participation states were preserved.",
          beforeRef: { status: "OPEN", closesAt: assessment.closesAt?.toISOString() },
          afterRef: {
            status: "CLOSED_TO_SUBMISSIONS",
            closedAt: now.toISOString(),
            participationCounts,
            submissionCounts
          }
        }
      });
      return "success" as const;
    }, { isolationLevel: "Serializable" });

    if (outcome === "success") {
      revalidatePath("/workspace/councils/" + councilId);
      revalidatePath("/workspace/councils/" + councilId + "/assessments/" + assessmentId);
      redirect("/workspace/councils/" + councilId + "/assessments/" + assessmentId + "?closed=1");
    }
    redirect("/workspace/councils/" + councilId + "/assessments/" + assessmentId + "?error=" + outcome);
  } catch (caught) {
    if (caught && typeof caught === "object" && "digest" in caught) throw caught;
    const code = caught && typeof caught === "object" ? (caught as { code?: unknown }).code : undefined;
    console.error("Council assessment closure failed", { code: typeof code === "string" ? code : "UNKNOWN" });
    redirect("/workspace/councils/" + councilId + "/assessments/" + assessmentId + "?error=close_failed");
  } finally {
    await prisma.$disconnect().catch(() => undefined);
  }
}
