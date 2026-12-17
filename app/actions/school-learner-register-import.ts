"use server";

import { revalidatePath } from "next/cache";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { createApplicationPrisma } from "@/lib/db/prisma";
import type { Prisma } from "@/generated/prisma/client";
import { hasPermission, resolveAccessContext } from "@/lib/authz/access";
import { findAccessProfile, toAccessUser } from "@/lib/authz/repository";
import {
  normalizeLearnerIdentifier,
  previewLearnerRegisterImport,
  type LearnerRegisterImportRowInput,
  type LearnerRegisterImportPreview
} from "@/lib/modules/learner-registry";
import { parseLearnerRegisterWorkbook, LearnerRegisterWorkbookError } from "@/lib/schools/learner-register-workbook";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const MAX_UPLOAD_BYTES = 8 * 1024 * 1024;

function nairobiToday(): Date {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Africa/Nairobi", year: "numeric", month: "2-digit", day: "2-digit"
  }).formatToParts(new Date());
  const values = Object.fromEntries(parts.map((part) => [part.type, part.value]));
  return new Date(Date.UTC(Number(values.year), Number(values.month) - 1, Number(values.day)));
}

async function authenticatedUserId(): Promise<string | null> {
  try {
    const supabase = await createSupabaseServerClient();
    const result = await supabase.auth.getUser();
    return result.error ? null : result.data.user?.id ?? null;
  } catch {
    return null;
  }
}

async function getSchoolImportActor(
  tx: Prisma.TransactionClient,
  authUserId: string,
  schoolId: string
) {
  const actor = await findAccessProfile(tx, authUserId);
  if (!actor || actor.status !== "ACTIVE") return null;
  const context = resolveAccessContext(toAccessUser(actor), { type: "SCHOOL", schoolId });
  if (!context || !hasPermission(context, "school.learners.manage")) return null;
  const school = await tx.school.findFirst({
    where: { id: schoolId, status: "ACTIVE" },
    select: { id: true, name: true }
  });
  return school ? { actor, school } : null;
}

function validateRows(rows: unknown): rows is LearnerRegisterImportRowInput[] {
  return Array.isArray(rows) && rows.length > 0 && rows.length <= 1_000 &&
    rows.every((row) => row && typeof row === "object" &&
      Number.isSafeInteger((row as LearnerRegisterImportRowInput).rowNumber) &&
      (row as LearnerRegisterImportRowInput).rowNumber > 0 &&
      typeof (row as LearnerRegisterImportRowInput).learnerIdentifier === "string" &&
      typeof (row as LearnerRegisterImportRowInput).displayName === "string" &&
      ((row as LearnerRegisterImportRowInput).genderCode === undefined ||
       (row as LearnerRegisterImportRowInput).genderCode === null ||
       typeof (row as LearnerRegisterImportRowInput).genderCode === "string") &&
      ((row as LearnerRegisterImportRowInput).included === undefined ||
       typeof (row as LearnerRegisterImportRowInput).included === "boolean"));
}

async function loadExistingLearners(
  tx: Prisma.TransactionClient,
  rows: LearnerRegisterImportRowInput[],
  today: Date
) {
  const identifiers = [...new Set(rows
    .filter((row) => row.included !== false)
    .map((row) => normalizeLearnerIdentifier(String(row.learnerIdentifier ?? "")))
    .filter(Boolean))];
  const learners = identifiers.length ? await tx.learner.findMany({
    where: { normalizedIdentifier: { in: identifiers } },
    select: {
      id: true, displayName: true, genderCode: true,
      enrolments: {
        where: { OR: [{ endsOn: null }, { endsOn: { gt: today } }] },
        select: { id: true, schoolId: true, startsOn: true, status: true }
      }
    }
  }) : [];
  return new Map(learners.map((learner) => [ 
    learners.length ? normalizeLearnerIdentifier(
      // The unique identifier is not exposed in this projection yet; use the row-to-ID map below.
      ""
    ) : "", learner
  ]));
}

export type LearnerRegisterWorkbookParseResult =
  | { ok: true; rows: LearnerRegisterImportRowInput[] }
  | { ok: false; code: string; message: string };

export async function parseSchoolLearnerRegisterWorkbook(
  schoolId: string,
  file: File
): Promise<LearnerRegisterWorkbookParseResult> {
  if (!UUID.test(schoolId) || !file || file.size < 22 || file.size > MAX_UPLOAD_BYTES ||
      !file.name.toLowerCase().endsWith(".xlsx")) {
    return { ok: false, code: "invalid_file", message: "Choose an XLSX workbook no larger than 8 MiB." };
  }
  const authUserId = await authenticatedUserId();
  if (!authUserId) return { ok: false, code: "unauthenticated", message: "Sign in again before importing a register." };
  const prisma = createApplicationPrisma();
  try {
    const access = await prisma.$transaction((tx) => getSchoolImportActor(tx, authUserId, schoolId));
    if (!access) return { ok: false, code: "forbidden", message: "You do not have permission to manage this school's learner register." };
    const rows = parseLearnerRegisterWorkbook(new Uint8Array(await file.arrayBuffer()));
    return { ok: true, rows };
  } catch (error) {
    if (error instanceof LearnerRegisterWorkbookError) {
      return { ok: false, code: error.code.toLowerCase(), message: error.message };
    }
    console.error("Learner register workbook parsing failed", { code: error instanceof Error ? error.name : "UNKNOWN" });
    return { ok: false, code: "workbook_unavailable", message: "The workbook could not be processed. Check the file and try again." };
  } finally {
    await prisma.$disconnect().catch(() => undefined);
  }
}

export type LearnerRegisterImportPreviewResult =
  | { ok: true; preview: LearnerRegisterImportPreview }
  | { ok: false; code: string; message: string };

export async function previewSchoolLearnerRegisterImport(
  schoolId: string,
  rows: LearnerRegisterImportRowInput[]
): Promise<LearnerRegisterImportPreviewResult> {
  if (!UUID.test(schoolId) || !validateRows(rows)) {
    return { ok: false, code: "invalid_input", message: "The learner register rows are invalid or exceed the 1,000-row limit." };
  }
  const authUserId = await authenticatedUserId();
  if (!authUserId) return { ok: false, code: "unauthenticated", message: "Sign in again before continuing." };
  const prisma = createApplicationPrisma();
  try {
    const result = await prisma.$transaction(async (tx) => {
      const access = await getSchoolImportActor(tx, authUserId, schoolId);
      if (!access) return null;
      const today = nairobiToday();
      const identifiers = [...new Set(rows.filter((row) => row.included !== false)
        .map((row) => normalizeLearnerIdentifier(row.learnerIdentifier)).filter(Boolean))];
      const learners = identifiers.length ? await tx.learner.findMany({
        where: { normalizedIdentifier: { in: identifiers } },
        select: {
          id: true, normalizedIdentifier: true, displayName: true, genderCode: true,
          enrolments: {
            where: { OR: [{ endsOn: null }, { endsOn: { gt: today } }] },
            select: { id: true, schoolId: true, startsOn: true, status: true }
          }
        }
      }) : [];
      const existingByIdentifier = new Map(learners.map((learner) => [learner.normalizedIdentifier, learner]));
      return previewLearnerRegisterImport({ rows, existingByIdentifier, schoolId, effectiveDate: today });
    }, { isolationLevel: "Serializable" });
    return result ? { ok: true, preview: result } :
      { ok: false, code: "forbidden", message: "You do not have permission to manage this school's learner register." };
  } catch (error) {
    console.error("Learner register preview failed", { code: error instanceof Error ? error.name : "UNKNOWN" });
    return { ok: false, code: "preview_unavailable", message: "The learner register could not be validated. Try again." };
  } finally {
    await prisma.$disconnect().catch(() => undefined);
  }
}

export type CommitSchoolLearnerRegisterResult =
  | { ok: true; created: number; enrolled: number; matched: number; alreadyEnrolled: number; excluded: number }
  | { ok: false; code: string; message: string; preview?: LearnerRegisterImportPreview };

export async function commitSchoolLearnerRegisterImport(
  schoolId: string,
  rows: LearnerRegisterImportRowInput[]
): Promise<CommitSchoolLearnerRegisterResult> {
  if (!UUID.test(schoolId) || !validateRows(rows)) {
    return { ok: false, code: "invalid_input", message: "The learner register rows are invalid or exceed the 1,000-row limit." };
  }
  const authUserId = await authenticatedUserId();
  if (!authUserId) return { ok: false, code: "unauthenticated", message: "Sign in again before committing." };
  const prisma = createApplicationPrisma();
  try {
    const outcome = await prisma.$transaction(async (tx) => {
      const access = await getSchoolImportActor(tx, authUserId, schoolId);
      if (!access) return { kind: "forbidden" as const };
      const included = rows.filter((row) => row.included !== false);
      const identifiers = [...new Set(included.map((row) => normalizeLearnerIdentifier(row.learnerIdentifier)).filter(Boolean))].sort();
      for (const identifier of identifiers) {
        await tx.$queryRaw`SELECT pg_advisory_xact_lock(hashtextextended('learner_register_import:' || ${identifier}, 0))`;
      }
      const today = nairobiToday();
      const learners = identifiers.length ? await tx.learner.findMany({
        where: { normalizedIdentifier: { in: identifiers } },
        select: {
          id: true, normalizedIdentifier: true, displayName: true, genderCode: true,
          enrolments: {
            where: { OR: [{ endsOn: null }, { endsOn: { gt: today } }] },
            select: { id: true, schoolId: true, startsOn: true, status: true }
          }
        }
      }) : [];
      const existingByIdentifier = new Map(learners.map((learner) => [learner.normalizedIdentifier, learner]));
      const preview = previewLearnerRegisterImport({ rows, existingByIdentifier, schoolId, effectiveDate: today });
      if (!preview.canCommit) return { kind: "invalid" as const, preview };

      let created = 0;
      let enrolled = 0;
      let matched = 0;
      let alreadyEnrolled = 0;
      let excluded = rows.filter((row) => row.included === false).length;

      for (const row of preview.rows) {
        if (!row.included || row.status === "EXCLUDED") continue;
        if (row.status === "ALREADY_ENROLLED") {
          alreadyEnrolled++;
          const learner = row.normalizedIdentifier ? existingByIdentifier.get(row.normalizedIdentifier) : null;
          if (learner && learner.genderCode === null && row.genderCode) {
            const updated = await tx.learner.updateMany({
              where: { id: learner.id, genderCode: null },
              data: { genderCode: row.genderCode }
            });
            if (updated.count === 1) {
              await tx.auditEvent.create({
                data: {
                  actorUserId: access.actor.id, scopeType: "SCHOOL", scopeId: schoolId,
                  action: "SCHOOL_LEARNER_GENDER_RECORDED", resourceType: "LEARNER", resourceId: learner.id,
                  reason: "School administrator recorded a previously unrecorded learner gender value through a validated register import.",
                  beforeRef: { genderCode: null }, afterRef: { genderCode: row.genderCode }
                }
              });
            }
          }
          continue;
        }

        const identifier = row.normalizedIdentifier!;
        let learner = existingByIdentifier.get(identifier);
        if (!learner) {
          learner = await tx.learner.create({
            data: {
              learnerIdentifier: row.learnerIdentifier,
              normalizedIdentifier: identifier,
              displayName: row.displayName,
              genderCode: row.genderCode
            },
            select: {
              id: true, normalizedIdentifier: true, displayName: true, genderCode: true,
              enrolments: { select: { id: true, schoolId: true, startsOn: true, status: true } }
            }
          });
          existingByIdentifier.set(identifier, learner);
          created++;
        } else {
          matched++;
        }

        const enrolment = await tx.schoolEnrolment.create({
          data: { learnerId: learner.id, schoolId, startsOn: today, status: "ACTIVE" }
        });
        await tx.auditEvent.create({
          data: {
            actorUserId: access.actor.id, scopeType: "SCHOOL", scopeId: schoolId,
            action: "SCHOOL_LEARNER_ENROLLED", resourceType: "SCHOOL_ENROLMENT", resourceId: enrolment.id,
            reason: "School administrator enrolled a learner through a validated bulk register import.",
            afterRef: { learnerId: learner.id, schoolId, startsOn: today.toISOString().slice(0, 10), source: "BULK_REGISTER_IMPORT", sourceRow: row.rowNumber }
          }
        });
        enrolled++;
      }
      return { kind: "success" as const, created, enrolled, matched, alreadyEnrolled, excluded };
    }, { isolationLevel: "Serializable" });

    if (outcome.kind === "forbidden") {
      return { ok: false, code: "forbidden", message: "You do not have permission to manage this school's learner register." };
    }
    if (outcome.kind === "invalid") {
      return { ok: false, code: "validation_failed", message: "The register changed or contains rows that need correction. Review the refreshed validation before committing.", preview: outcome.preview };
    }
    revalidatePath("/workspace/schools/" + schoolId);
    revalidatePath("/workspace/schools/" + schoolId + "/learners");
    return { ok: true, created: outcome.created, enrolled: outcome.enrolled, matched: outcome.matched, alreadyEnrolled: outcome.alreadyEnrolled, excluded: outcome.excluded };
  } catch (error) {
    console.error("Bulk learner register commit failed", { code: error instanceof Error ? error.name : "UNKNOWN" });
    return { ok: false, code: "commit_failed", message: "The import was not committed. No partial enrolment changes were saved; review the register and try again." };
  } finally {
    await prisma.$disconnect().catch(() => undefined);
  }
}
