import { createSupabaseServerClient } from "@/lib/supabase/server";
import { createApplicationPrisma } from "@/lib/db/prisma";
import type { Prisma } from "@/generated/prisma/client";
import { hasPermission, resolveAccessContext } from "@/lib/authz/access";
import { findAccessProfile, toAccessUser } from "@/lib/authz/repository";
import { normalizeLearnerIdentifier, parseSchoolLearnerInput, learnerNamesMatch, decideLearnerEnrolment } from "@/lib/modules/learner-registry";

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function nairobiToday(): Date {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Africa/Nairobi",
    year: "numeric",
    month: "2-digit",
    day: "2-digit"
  }).formatToParts(new Date());
  const values = Object.fromEntries(parts.map((part) => [part.type, part.value]));
  return new Date(Date.UTC(Number(values.year), Number(values.month) - 1, Number(values.day)));
}

async function getActor(authUserId: string, schoolId: string, permission: string, tx: Prisma.TransactionClient) {
  const actor = await findAccessProfile(tx, authUserId);
  if (!actor || actor.status !== "ACTIVE") return null;
  const context = resolveAccessContext(toAccessUser(actor), { type: "SCHOOL", schoolId });
  if (!context || !hasPermission(context, permission)) return null;
  return actor;
}

async function getAuthUserId(): Promise<string | null> {
  try {
    const supabase = await createSupabaseServerClient();
    const result = await supabase.auth.getUser();
    return result.error ? null : result.data.user?.id ?? null;
  } catch {
    return null;
  }
}

export type EnrolSchoolLearnerState =
  | { kind: "error"; code: string }
  | { kind: "success"; result: "success" | "already_enrolled" | "gender_recorded" };

export async function enrolSchoolLearnerFromForm(formData: FormData): Promise<EnrolSchoolLearnerState> {
  const schoolId = String(formData.get("schoolId") ?? "");
  const parsed = parseSchoolLearnerInput({
    learnerIdentifier: formData.get("learnerIdentifier"),
    displayName: formData.get("displayName"),
    genderCode: formData.get("genderCode")
  });
  if (!UUID_PATTERN.test(schoolId) || !parsed) return { kind: "error", code: "invalid_input" };
  const authUserId = await getAuthUserId();
  if (!authUserId) return { kind: "error", code: "unauthenticated" };

  const prisma = createApplicationPrisma();
  try {
    const outcome = await prisma.$transaction(async (tx) => {
      const actor = await getActor(authUserId, schoolId, "school.learners.manage", tx);
      if (!actor) return "forbidden" as const;

      const school = await tx.school.findFirst({ where: { id: schoolId, status: "ACTIVE" }, select: { id: true, name: true } });
      if (!school) return "school_unavailable" as const;

      const normalizedIdentifier = normalizeLearnerIdentifier(parsed.learnerIdentifier);
      const today = nairobiToday();
      let learner = await tx.learner.findUnique({ where: { normalizedIdentifier } });
      if (learner && !learnerNamesMatch(learner.displayName, parsed.displayName)) {
        return "identity_conflict" as const;
      }

      if (!learner) {
        learner = await tx.learner.create({
          data: {
            learnerIdentifier: parsed.learnerIdentifier,
            normalizedIdentifier,
            displayName: parsed.displayName,
            genderCode: parsed.genderCode
          }
        });
      }

      await tx.$queryRaw`SELECT pg_advisory_xact_lock(hashtextextended('school_enrolment:' || ${learner.id}::text, 0)) IS NULL AS lock_acquired`;

      const existing = await tx.schoolEnrolment.findMany({
        where: { learnerId: learner.id, OR: [{ endsOn: null }, { endsOn: { gt: today } }] },
        select: { id: true, schoolId: true, startsOn: true, status: true }
      });
      const recordMissingGender = async () => {
        if (parsed.genderCode === null) return false;
        const updated = await tx.learner.updateMany({
          where: { id: learner.id, genderCode: null },
          data: { genderCode: parsed.genderCode }
        });
        if (updated.count !== 1) return false;
        await tx.auditEvent.create({
          data: {
            actorUserId: actor.id,
            scopeType: "SCHOOL",
            scopeId: schoolId,
            action: "SCHOOL_LEARNER_GENDER_RECORDED",
            resourceType: "LEARNER",
            resourceId: learner.id,
            reason: "School administrator recorded a previously unrecorded learner gender value for assessment reporting.",
            beforeRef: { genderCode: null },
            afterRef: { genderCode: parsed.genderCode }
          }
        });
        return true;
      };
      const enrolmentDecision = decideLearnerEnrolment({ existing, schoolId, effectiveDate: today });
      if (enrolmentDecision.kind === "ALREADY_ENROLLED") {
        return await recordMissingGender() ? "gender_recorded" as const : "already_enrolled" as const;
      }
      if (enrolmentDecision.kind === "CONFLICT") return "enrolment_conflict" as const;
      await recordMissingGender();

      const enrolment = await tx.schoolEnrolment.create({
        data: { learnerId: learner.id, schoolId, startsOn: today, status: "ACTIVE" }
      });
      await tx.auditEvent.create({
        data: {
          actorUserId: actor.id,
          scopeType: "SCHOOL",
          scopeId: schoolId,
          action: "SCHOOL_LEARNER_ENROLLED",
          resourceType: "SCHOOL_ENROLMENT",
          resourceId: enrolment.id,
          reason: "School administrator added an existing or new learner identity to the school's active register.",
          afterRef: { learnerId: learner.id, schoolId, startsOn: today.toISOString().slice(0, 10) }
        }
      });
      return "success" as const;
    }, { isolationLevel: "Serializable" });

    if (outcome === "success" || outcome === "already_enrolled" || outcome === "gender_recorded") {
      return { kind: "success", result: outcome };
    }
    return { kind: "error", code: outcome };
  } catch (caught) {
    const code = caught && typeof caught === "object" ? (caught as { code?: unknown }).code : undefined;
    const meta = caught && typeof caught === "object" && "meta" in caught ? (caught as { meta?: { code?: unknown } }).meta : undefined;
    console.error("School learner enrolment failed", {
      code: typeof code === "string" ? code : "UNKNOWN",
      databaseCode: typeof meta?.code === "string" ? meta.code : "UNKNOWN"
    });
    return { kind: "error", code: "enrolment_failed" };
  } finally {
    await prisma.$disconnect().catch(() => undefined);
  }
}
