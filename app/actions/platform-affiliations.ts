"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { createApplicationPrisma } from "@/lib/db/prisma";
import { hasPermission, resolveAccessContext } from "@/lib/authz/access";
import { findAccessProfile, toAccessUser } from "@/lib/authz/repository";

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export async function updateSchoolCouncilAffiliation(formData: FormData): Promise<void> {
  const affiliationId = String(formData.get("affiliationId") ?? "").trim();
  const transition = String(formData.get("transition") ?? "");
  const reason = String(formData.get("reason") ?? "").trim();
  if (!UUID_PATTERN.test(affiliationId) || !["END", "REACTIVATE"].includes(transition) ||
      reason.length < 8 || reason.length > 500) {
    redirect("/workspace/platform?error=invalid_affiliation_lifecycle");
  }

  const supabase = await createSupabaseServerClient();
  const { data: { user }, error } = await supabase.auth.getUser();
  if (error || !user) redirect("/login");

  const prisma = createApplicationPrisma();
  try {
    const outcome = await prisma.$transaction(async (tx) => {
      const actor = await findAccessProfile(tx, user.id);
      if (!actor || actor.status !== "ACTIVE") return "forbidden" as const;
      const context = resolveAccessContext(toAccessUser(actor), { type: "PLATFORM" });
      if (!context || !hasPermission(context, "platform.users.provision")) return "forbidden" as const;

      const affiliation = await tx.councilSchool.findUnique({
        where: { id: affiliationId },
        select: {
          id: true, councilId: true, schoolId: true, status: true, startsAt: true, endsAt: true,
          council: { select: { name: true, status: true } },
          school: { select: { name: true, status: true } },
          participations: {
            where: {
              status: { in: ["INVITED", "ACCEPTED", "ACTIVE"] },
              assessment: { is: { status: { notIn: ["PUBLISHED", "ARCHIVED"] } } }
            },
            select: { id: true, status: true, assessment: { select: { status: true } } }
          }
        }
      });
      if (!affiliation) return "affiliation_not_found" as const;

      if (transition === "END") {
        if (affiliation.status !== "ACTIVE") return "affiliation_not_active" as const;
        const now = new Date();
        if ((affiliation.startsAt && affiliation.startsAt > now) ||
            (affiliation.endsAt && affiliation.endsAt <= now)) {
          return "affiliation_outside_effective_period" as const;
        }
        if (affiliation.participations.length > 0) return "active_assessment_participation" as const;

        await tx.councilSchool.update({
          where: { id: affiliation.id },
          data: { status: "INACTIVE", endsAt: now }
        });
        await tx.auditEvent.create({
          data: {
            actorUserId: actor.id,
            scopeType: "COUNCIL",
            scopeId: affiliation.councilId,
            action: "SCHOOL_COUNCIL_AFFILIATION_ENDED",
            resourceType: "COUNCIL_SCHOOL",
            resourceId: affiliation.id,
            reason,
            beforeRef: {
              status: affiliation.status,
              startsAt: affiliation.startsAt?.toISOString() ?? null,
              endsAt: affiliation.endsAt?.toISOString() ?? null
            },
            afterRef: {
              status: "INACTIVE",
              startsAt: affiliation.startsAt?.toISOString() ?? null,
              endsAt: now.toISOString(),
              councilId: affiliation.councilId,
              schoolId: affiliation.schoolId,
              councilName: affiliation.council.name,
              schoolName: affiliation.school.name
            }
          }
        });
        return { status: "ended" as const, councilId: affiliation.councilId };
      }

      if (affiliation.status !== "INACTIVE") return "affiliation_not_inactive" as const;
      if (affiliation.council.status !== "ACTIVE" || affiliation.school.status !== "ACTIVE") {
        return "organisation_unavailable" as const;
      }
      const now = new Date(Math.max(Date.now(), (affiliation.endsAt?.getTime() ?? 0) + 1));
      await tx.councilSchool.update({
        where: { id: affiliation.id },
        data: { status: "ACTIVE", startsAt: now, endsAt: null }
      });
      await tx.auditEvent.create({
        data: {
          actorUserId: actor.id,
          scopeType: "COUNCIL",
          scopeId: affiliation.councilId,
          action: "SCHOOL_COUNCIL_AFFILIATION_REACTIVATED",
          resourceType: "COUNCIL_SCHOOL",
          resourceId: affiliation.id,
          reason,
          beforeRef: {
            status: affiliation.status,
            startsAt: affiliation.startsAt?.toISOString() ?? null,
            endsAt: affiliation.endsAt?.toISOString() ?? null
          },
          afterRef: {
            status: "ACTIVE",
            startsAt: now.toISOString(),
            endsAt: null,
            councilId: affiliation.councilId,
            schoolId: affiliation.schoolId,
            councilName: affiliation.council.name,
            schoolName: affiliation.school.name
          }
        }
      });
      return { status: "reactivated" as const, councilId: affiliation.councilId };
    }, { isolationLevel: "Serializable" });

    if (typeof outcome === "object" && outcome.status === "ended") {
      revalidatePath("/workspace/platform");
      revalidatePath("/workspace");
      revalidatePath("/workspace/councils/" + outcome.councilId);
      redirect("/workspace/platform?affiliationEnded=1");
    }
    if (typeof outcome === "object" && outcome.status === "reactivated") {
      revalidatePath("/workspace/platform");
      revalidatePath("/workspace");
      revalidatePath("/workspace/councils/" + outcome.councilId);
      redirect("/workspace/platform?affiliationReactivated=1");
    }
    redirect("/workspace/platform?error=" + outcome);
  } catch (caught) {
    if (caught && typeof caught === "object" && "digest" in caught) throw caught;
    const code = caught && typeof caught === "object" ? (caught as { code?: unknown }).code : undefined;
    console.error("School council affiliation lifecycle failed", {
      code: typeof code === "string" ? code : "UNKNOWN"
    });
    redirect("/workspace/platform?error=affiliation_lifecycle_failed");
  } finally {
    await prisma.$disconnect().catch(() => undefined);
  }
}
