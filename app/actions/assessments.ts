"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { createApplicationPrisma } from "@/lib/db/prisma";
import { hasPermission, resolveAccessContext } from "@/lib/authz/access";
import { findAccessProfile, toAccessUser } from "@/lib/authz/repository";
import { ASSESSMENT_GRADE_OPTIONS, parseCreateAssessmentInput, slugifyAssessment } from "@/lib/modules/assessment-management";

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export type CreateCouncilAssessmentState = { kind: "idle" } | { kind: "error"; code: string };

export async function createCouncilAssessment(formData: FormData): Promise<CreateCouncilAssessmentState> {
  const councilId = String(formData.get("councilId") ?? "").trim();
  const parsed = parseCreateAssessmentInput({
    title: formData.get("title"),
    periodLabel: formData.get("periodLabel"),
    gradeCodes: formData.getAll("gradeCodes")
  });
  if (!UUID_PATTERN.test(councilId) || !parsed) return { kind: "error", code: "invalid_input" };

  const supabase = await createSupabaseServerClient();
  const { data: { user }, error } = await supabase.auth.getUser();
  if (error || !user) redirect("/login");

  const prisma = createApplicationPrisma();
  try {
    const outcome = await prisma.$transaction(async (tx) => {
      const actor = await findAccessProfile(tx, user.id);
      if (!actor || actor.status !== "ACTIVE") return "forbidden" as const;
      const context = resolveAccessContext(toAccessUser(actor), { type: "COUNCIL", councilId });
      if (!context || !hasPermission(context, "council.assessments.create")) return "forbidden" as const;

      const council = await tx.council.findUnique({ where: { id: councilId }, select: { id: true, status: true } });
      if (!council || council.status !== "ACTIVE") return "council_unavailable" as const;

      const gradeDefinitions = parsed.gradeCodes.map((code) => {
        const grade = ASSESSMENT_GRADE_OPTIONS.find((item) => item.code === code);
        if (!grade) throw new Error("Validated grade option was not found.");
        return { gradeCode: grade.code, gradeLabel: grade.label, status: "ACTIVE" as const };
      });
      const slug = slugifyAssessment(parsed.title, parsed.periodLabel);
      const assessment = await tx.assessment.create({
        data: {
          councilId,
          title: parsed.title,
          slug,
          periodLabel: parsed.periodLabel,
          status: "DRAFT",
          createdBy: actor.id,
          grades: { create: gradeDefinitions }
        },
        select: { id: true, title: true, slug: true, periodLabel: true, status: true }
      });

      await tx.auditEvent.create({
        data: {
          actorUserId: actor.id,
          scopeType: "COUNCIL",
          scopeId: councilId,
          action: "ASSESSMENT_CREATED",
          resourceType: "ASSESSMENT",
          resourceId: assessment.id,
          reason: "Draft assessment created by an authorised council member.",
          afterRef: {
            assessmentId: assessment.id,
            title: assessment.title,
            slug: assessment.slug,
            periodLabel: assessment.periodLabel,
            status: assessment.status,
            grades: gradeDefinitions.map((grade) => grade.gradeCode)
          }
        }
      });
      return "success" as const;
    }, { isolationLevel: "Serializable" });

    if (outcome === "success") {
      revalidatePath("/workspace/councils/" + councilId);
      redirect("/workspace/councils/" + councilId + "?created=1");
    }
    const errorCode = outcome === "forbidden" ? "forbidden" : "council_unavailable";
    return { kind: "error", code: errorCode };
  } catch (caught) {
    if (caught && typeof caught === "object" && "digest" in caught) throw caught;
    const code = caught && typeof caught === "object" ? (caught as { code?: unknown }).code : undefined;
    if (code === "P2002") return { kind: "error", code: "duplicate_assessment" };
    console.error("Council assessment creation failed", { code: typeof code === "string" ? code : "UNKNOWN" });
    return { kind: "error", code: "assessment_create_failed" };
  } finally {
    await prisma.$disconnect().catch(() => undefined);
  }
}