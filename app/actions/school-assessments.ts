"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { createApplicationPrisma } from "@/lib/db/prisma";
import { hasPermission, resolveAccessContext } from "@/lib/authz/access";
import { findAccessProfile, toAccessUser } from "@/lib/authz/repository";

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export async function respondToAssessmentInvitation(formData: FormData): Promise<void> {
  const schoolId = String(formData.get("schoolId") ?? "");
  const participationId = String(formData.get("participationId") ?? "");
  const response = String(formData.get("response") ?? "");
  if (![schoolId, participationId].every((value) => UUID_PATTERN.test(value)) || (response !== "ACCEPTED" && response !== "DECLINED")) {
    redirect("/workspace?error=invalid_invitation_response");
  }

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
      const context = resolveAccessContext(toAccessUser(actor), { type: "SCHOOL", schoolId });
      if (!context || !hasPermission(context, "school.assessments.respond")) return "forbidden" as const;

      const now = new Date();
      const school = await tx.school.findUnique({ where: { id: schoolId }, select: { id: true, status: true } });
      if (!school || school.status !== "ACTIVE") return "school_unavailable" as const;

      const invitation = await tx.assessmentSchool.findFirst({
        where: {
          id: participationId,
          status: "INVITED",
          councilSchool: { schoolId, status: "ACTIVE", school: { status: "ACTIVE" }, AND: [{ OR: [{ startsAt: null }, { startsAt: { lte: now } }] }, { OR: [{ endsAt: null }, { endsAt: { gt: now } }] }] },
          assessment: { status: "CONFIGURED", startsAt: { gt: now }, closesAt: { gt: now }, council: { status: "ACTIVE" } }
        },
        select: {
          id: true, assessmentId: true, councilId: true, status: true,
          assessment: { select: { title: true, periodLabel: true } }
        }
      });
      if (!invitation) return "invitation_unavailable" as const;

      const changed = await tx.assessmentSchool.updateMany({
        where: { id: invitation.id, status: "INVITED" },
        data: { status: response, acceptedAt: response === "ACCEPTED" ? now : null }
      });
      if (changed.count !== 1) return "already_responded" as const;

      await tx.auditEvent.create({
        data: {
          actorUserId: actor.id,
          scopeType: "SCHOOL",
          scopeId: schoolId,
          action: response === "ACCEPTED" ? "ASSESSMENT_INVITATION_ACCEPTED" : "ASSESSMENT_INVITATION_DECLINED",
          resourceType: "ASSESSMENT_SCHOOL",
          resourceId: invitation.id,
          reason: response === "ACCEPTED" ? "School administrator accepted a configured council assessment invitation." : "School administrator declined a configured council assessment invitation.",
          beforeRef: { status: "INVITED" },
          afterRef: {
            status: response,
            assessmentId: invitation.assessmentId,
            councilId: invitation.councilId,
            assessmentTitle: invitation.assessment.title,
            periodLabel: invitation.assessment.periodLabel,
            acceptedAt: response === "ACCEPTED" ? now.toISOString() : null
          }
        }
      });
      return "success" as const;
    }, { isolationLevel: "Serializable" });

    if (outcome === "success") {
      revalidatePath("/workspace/schools/" + schoolId);
      revalidatePath("/workspace");
      redirect("/workspace/schools/" + schoolId + "?responded=" + response.toLowerCase());
    }
    redirect("/workspace/schools/" + schoolId + "?error=" + outcome);
  } catch (caught) {
    if (caught && typeof caught === "object" && "digest" in caught) throw caught;
    const code = caught && typeof caught === "object" ? (caught as { code?: unknown }).code : undefined;
    console.error("Assessment invitation response failed", { code: typeof code === "string" ? code : "UNKNOWN" });
    redirect("/workspace/schools/" + schoolId + "?error=invitation_response_failed");
  } finally {
    await prisma.$disconnect().catch(() => undefined);
  }
}
