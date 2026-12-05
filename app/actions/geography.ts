"use server";

import { revalidatePath } from "next/cache";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { createApplicationPrisma } from "@/lib/db/prisma";
import { hasPermission, resolveAccessContext } from "@/lib/authz/access";
import { findAccessProfile, toAccessUser } from "@/lib/authz/repository";
import { GEOGRAPHY_LEVELS, type GeographyLevel } from "@/lib/geography/snapshot";
import { KENYA_COUNTIES, KENYA_REFERENCE_VERSION, KENYA_REGIONS, KENYA_SUBCOUNTIES } from "@/lib/geography/kenya-reference";
import { parseGeographyCsv, type GeographyImportIssue, type GeographyImportRow } from "@/lib/geography/import";
import { planGeographyAssignment } from "@/lib/geography/assignment-plan";
import type { GeographyImportActionState } from "@/lib/geography/import-state";
import type { Prisma } from "@/generated/prisma/client";

const MAX_FILE_BYTES = 1 * 1024 * 1024;

class GeographyImportFailure extends Error {
  constructor(readonly issues: GeographyImportIssue[]) {
    super("Geography import validation failed");
  }
}

function normalizeSchoolCode(value: string | null): string {
  return (value ?? "").trim().replace(/\s+/g, "").toUpperCase();
}

function normalizeName(value: string): string {
  return value.trim().replace(/\s+/g, " ").toLocaleLowerCase("en");
}

async function lockSchoolGeographyAssignments(tx: Prisma.TransactionClient, schoolIds: string[]): Promise<void> {
  for (const schoolId of [...new Set(schoolIds)].sort()) {
    await tx.$queryRaw`SELECT pg_advisory_xact_lock(
      hashtextextended('school_geography:' || ${schoolId}::text || ':' || lock_level.level, 0)
    )
    FROM unnest(ARRAY['REGION', 'COUNTY', 'SUBCOUNTY', 'ZONE', 'CLUSTER']::text[])
      WITH ORDINALITY AS lock_level(level, position)
    ORDER BY lock_level.position`;
  }
}

export async function importSchoolGeography(
  _previousState: GeographyImportActionState,
  formData: FormData
): Promise<GeographyImportActionState> {
  const file = formData.get("file");
  if (!(file instanceof File) || !file.name.toLowerCase().endsWith(".csv") || file.size === 0 || file.size > MAX_FILE_BYTES) {
    return { status: "error", message: "Choose a non-empty CSV file no larger than 1 MiB.", issues: [], summary: null };
  }

  let parsed;
  try {
    parsed = parseGeographyCsv(await file.text());
  } catch {
    return { status: "error", message: "The CSV file could not be read. Save it as UTF-8 CSV and try again.", issues: [], summary: null };
  }
  if (parsed.issues.length) {
    return { status: "error", message: "The CSV contains validation errors. Correct the listed rows and upload it again.", issues: parsed.issues, summary: null };
  }

  let authUserId: string;
  try {
    const supabase = await createSupabaseServerClient();
    const identity = await supabase.auth.getUser();
    if (identity.error || !identity.data.user) {
      return { status: "error", message: "Your session has expired. Sign in again before importing geography.", issues: [], summary: null };
    }
    authUserId = identity.data.user.id;
  } catch {
    return { status: "error", message: "Authentication is temporarily unavailable. No geography was imported.", issues: [], summary: null };
  }

  const prisma = createApplicationPrisma();
  try {
    const summary = await prisma.$transaction(async (tx) => {
      const actor = await findAccessProfile(tx, authUserId);
      if (!actor || actor.status !== "ACTIVE") {
        throw new GeographyImportFailure([{ rowNumber: null, code: "FORBIDDEN", message: "An active platform administrator is required." }]);
      }
      const context = resolveAccessContext(toAccessUser(actor), { type: "PLATFORM" });
      if (!context || !hasPermission(context, "platform.geography.manage")) {
        throw new GeographyImportFailure([{ rowNumber: null, code: "FORBIDDEN", message: "Your account does not have permission to manage platform geography." }]);
      }

      const rows: GeographyImportRow[] = parsed.rows;
      const schoolCodes = [...new Set(rows.map((row) => row.schoolCode))];
      const rawSchoolCodes = [...new Set(rows.map((row) => row.schoolCodeRaw))];
      const schools = await tx.school.findMany({
        where: {
          status: "ACTIVE",
          OR: [
            { normalizedOfficialCode: { in: schoolCodes } },
            { officialCode: { in: rawSchoolCodes } }
          ]
        },
        select: { id: true, name: true, officialCode: true, normalizedOfficialCode: true }
      });
      const schoolsByCode = new Map<string, typeof schools>();
      for (const school of schools) {
        const keys = new Set([normalizeSchoolCode(school.normalizedOfficialCode), normalizeSchoolCode(school.officialCode)]);
        for (const key of keys) {
          if (!key || !schoolCodes.includes(key)) continue;
          const current = schoolsByCode.get(key) ?? [];
          current.push(school);
          schoolsByCode.set(key, current);
        }
      }

      const resolvedRows = rows.map((row) => {
        const matches = schoolsByCode.get(row.schoolCode) ?? [];
        if (matches.length !== 1) {
          throw new GeographyImportFailure([{
            rowNumber: row.rowNumber,
            code: matches.length ? "AMBIGUOUS_SCHOOL" : "SCHOOL_NOT_FOUND",
            message: matches.length
              ? "School code " + row.schoolCode + " matches more than one active school."
              : "No active school matches official code " + row.schoolCode + "."
          }]);
        }
        const school = matches[0];
        if (row.schoolName && normalizeName(row.schoolName) !== normalizeName(school.name)) {
          throw new GeographyImportFailure([{
            rowNumber: row.rowNumber,
            code: "SCHOOL_NAME_MISMATCH",
            message: "The supplied school name does not match the registered school for code " + row.schoolCode + "."
          }]);
        }
        return { row, school };
      });

      const sourceVersion = rows[0].sourceVersion;
      if (sourceVersion === KENYA_REFERENCE_VERSION) {
        throw new GeographyImportFailure([{
          rowNumber: null,
          code: "RESERVED_SOURCE_VERSION",
          message: "The Kenya County Government reference version is reserved. Choose a source version for the council's zones and clusters."
        }]);
      }

      for (const { row } of resolvedRows) {
        const region = KENYA_REGIONS.find((item) => item.code === row.levels.REGION.code);
        const county = KENYA_COUNTIES.find((item) => item.code === row.levels.COUNTY.code);
        const subcounty = KENYA_SUBCOUNTIES.find((item) => item.code === row.levels.SUBCOUNTY.code);
        const validReferencePath = Boolean(
          region &&
          county &&
          subcounty &&
          normalizeName(region.name) === normalizeName(row.levels.REGION.name) &&
          normalizeName(county.name) === normalizeName(row.levels.COUNTY.name) &&
          normalizeName(subcounty.name) === normalizeName(row.levels.SUBCOUNTY.name) &&
          county.regionCode === region.code &&
          subcounty.countyCode === county.code
        );
        if (!validReferencePath) {
          throw new GeographyImportFailure([{
            rowNumber: row.rowNumber,
            code: "INVALID_NATIONAL_GEOGRAPHY",
            message: "Region, county and sub-county must match the pinned Kenya County Government reference list and its parent hierarchy. These fixed County Government units cannot be created or renamed by an import."
          }]);
        }
      }

      const sourceVersionForLevel = (level: GeographyLevel) =>
        level === "REGION" || level === "COUNTY" || level === "SUBCOUNTY"
          ? KENYA_REFERENCE_VERSION
          : sourceVersion;
      const existingNodes = await tx.geographyNode.findMany({
        where: { sourceVersion: { in: [...new Set([sourceVersion, KENYA_REFERENCE_VERSION])] } },
        select: { id: true, level: true, code: true, name: true, parentId: true, sourceVersion: true }
      });
      const nodeKey = (level: GeographyLevel, code: string) => level + ":" + sourceVersionForLevel(level) + ":" + code;
      const nodeByKey = new Map(existingNodes.map((node) => [nodeKey(node.level, node.code), node]));
      const definitions = new Map<string, { level: GeographyLevel; code: string; name: string; parentKey: string | null; rowNumber: number }>();

      for (const { row } of resolvedRows) {
        let parentKey: string | null = null;
        for (const level of GEOGRAPHY_LEVELS) {
          const item = row.levels[level];
          const key = nodeKey(level, item.code);
          const existingDefinition = definitions.get(key);
          if (existingDefinition && (existingDefinition.name !== item.name || existingDefinition.parentKey !== parentKey)) {
            throw new GeographyImportFailure([{
              rowNumber: row.rowNumber,
              code: "GEOGRAPHY_NODE_CONFLICT",
              message: "Geography code " + item.code + " is used with different names or parents in this file."
            }]);
          }
          if (!existingDefinition) definitions.set(key, { level, code: item.code, name: item.name, parentKey, rowNumber: row.rowNumber });
          parentKey = key;
        }
      }

      let nodesCreated = 0;
      for (const level of GEOGRAPHY_LEVELS) {
        const levelDefinitions = [...definitions.entries()].filter(([, definition]) => definition.level === level);
        const missing: Array<{ level: GeographyLevel; code: string; name: string; parentId: string | null; sourceVersion: string }> = [];
        for (const [key, definition] of levelDefinitions) {
          const expectedParentId = definition.parentKey ? nodeByKey.get(definition.parentKey)?.id ?? null : null;
          const existing = nodeByKey.get(key);
          const isNationalReference = level === "REGION" || level === "COUNTY" || level === "SUBCOUNTY";
          if (existing && (existing.name !== definition.name || existing.parentId !== expectedParentId)) {
            throw new GeographyImportFailure([{
              rowNumber: definition.rowNumber,
              code: isNationalReference ? "NATIONAL_REFERENCE_MISMATCH" : "GEOGRAPHY_SOURCE_CONFLICT",
              message: isNationalReference
                ? "The installed Kenya County Government reference data does not match the pinned catalogue. No records were changed; the platform reference seed must be reconciled."
                : "Geography code " + definition.code + " already exists in source version " + sourceVersion + " with a different name or parent. Use a new source_version for a changed zone or cluster."
            }]);
          }
          if (definition.parentKey && !nodeByKey.has(definition.parentKey) && existing) {
            throw new GeographyImportFailure([{
              rowNumber: definition.rowNumber,
              code: "GEOGRAPHY_PARENT_MISSING",
              message: "An existing " + level.toLowerCase() + " node points to a parent that is not present in this source version."
            }]);
          }
          if (isNationalReference && !existing) {
            throw new GeographyImportFailure([{
              rowNumber: definition.rowNumber,
              code: "NATIONAL_GEOGRAPHY_NOT_SEEDED",
              message: "The fixed Kenya County Government geography reference is not installed yet. Contact the platform administrator; no geography was imported."
            }]);
          }
          if (!existing) {
            if (definition.parentKey && !expectedParentId) {
              throw new GeographyImportFailure([{
                rowNumber: definition.rowNumber,
                code: "GEOGRAPHY_PARENT_MISSING",
                message: "The parent geography node could not be resolved for code " + definition.code + "."
              }]);
            }
            missing.push({ level, code: definition.code, name: definition.name, parentId: expectedParentId, sourceVersion: sourceVersionForLevel(level) });
          }
        }
        if (missing.length) {
          await tx.geographyNode.createMany({ data: missing });
          const createdNodes = await tx.geographyNode.findMany({
            where: { sourceVersion: sourceVersionForLevel(level), level, code: { in: missing.map((item) => item.code) } },
            select: { id: true, level: true, code: true, name: true, parentId: true, sourceVersion: true }
          });
          for (const node of createdNodes) nodeByKey.set(nodeKey(node.level, node.code), node);
          if (createdNodes.length !== missing.length) throw new Error("Not all geography nodes could be resolved after insertion.");
          nodesCreated += createdNodes.length;
        }
      }

      const schoolIds = resolvedRows.map(({ school }) => school.id);
      await lockSchoolGeographyAssignments(tx, schoolIds);
      const existingAssignments = await tx.schoolGeography.findMany({
        where: { schoolId: { in: schoolIds } },
        select: { id: true, schoolId: true, level: true, geographyNodeId: true, validFrom: true, validTo: true }
      });
      const assignmentsBySchoolLevel = new Map<string, typeof existingAssignments>();
      for (const assignment of existingAssignments) {
        const key = assignment.schoolId + ":" + assignment.level;
        const current = assignmentsBySchoolLevel.get(key) ?? [];
        current.push(assignment);
        assignmentsBySchoolLevel.set(key, current);
      }

      const toCreate: Array<{ schoolId: string; geographyNodeId: string; level: GeographyLevel; validFrom: Date; validTo: Date | null }> = [];
      let unchanged = 0;
      let assignmentsClosed = 0;
      const auditRows: Array<{
        actorUserId: string; scopeType: string; scopeId: null; action: string; resourceType: string; resourceId: string;
        reason: string; beforeRef: Prisma.InputJsonValue; afterRef: Prisma.InputJsonValue;
      }> = [];

      for (const { row, school } of resolvedRows) {
        const validFrom = new Date(row.validFrom + "T00:00:00.000Z");
        const validTo = row.validTo ? new Date(row.validTo + "T00:00:00.000Z") : null;
        const before: Array<{ level: string; assignmentId: string; nodeId: string; validFrom: string; validTo: string | null }> = [];
        const after: Array<{ level: string; nodeId: string; operation: "CREATED" | "CLOSED" | "EXTENDED" | "UNCHANGED"; validFrom: string; validTo: string | null }> = [];

        for (const level of GEOGRAPHY_LEVELS) {
          const node = nodeByKey.get(nodeKey(level, row.levels[level].code));
          if (!node) throw new Error("Geography node creation did not return a node id.");
          const listKey = school.id + ":" + level;
          const plan = planGeographyAssignment({
            existing: assignmentsBySchoolLevel.get(listKey) ?? [],
            geographyNodeId: node.id,
            validFrom,
            validTo
          });
          if (plan.kind === "CONFLICT") {
            throw new GeographyImportFailure([{
              rowNumber: row.rowNumber,
              code: plan.reason === "MULTIPLE_OVERLAPS" ? "ASSIGNMENT_OVERLAP" : "BACKDATED_ASSIGNMENT_CONFLICT",
              message: plan.reason === "MULTIPLE_OVERLAPS"
                ? "School " + row.schoolCode + " has multiple overlapping " + level.toLowerCase() + " assignments. Resolve the existing records before importing."
                : "The new " + level.toLowerCase() + " assignment would overlap a record that starts on or after the imported start date. Review the dates before importing."
            }]);
          }
          if (plan.kind === "UNCHANGED") {
            unchanged += 1;
            const current = (assignmentsBySchoolLevel.get(listKey) ?? []).find((item) => item.id === plan.assignmentId);
            after.push({ level, nodeId: node.id, operation: "UNCHANGED", validFrom: current?.validFrom.toISOString() ?? validFrom.toISOString(), validTo: current?.validTo?.toISOString() ?? null });
            continue;
          }
          if (plan.kind === "EXTEND") {
            const current = (assignmentsBySchoolLevel.get(listKey) ?? []).find((item) => item.id === plan.assignmentId);
            if (!current) throw new Error("Geography assignment to extend was not found.");
            await tx.schoolGeography.update({ where: { id: plan.assignmentId }, data: { validTo: plan.validTo } });
            before.push({ level, assignmentId: current.id, nodeId: current.geographyNodeId, validFrom: current.validFrom.toISOString(), validTo: current.validTo?.toISOString() ?? null });
            after.push({ level, nodeId: node.id, operation: "EXTENDED", validFrom: current.validFrom.toISOString(), validTo: plan.validTo?.toISOString() ?? null });
            continue;
          }
          if (plan.kind === "REPLACE") {
            const current = (assignmentsBySchoolLevel.get(listKey) ?? []).find((item) => item.id === plan.assignmentId);
            if (!current) throw new Error("Geography assignment to close was not found.");
            await tx.schoolGeography.update({ where: { id: plan.assignmentId }, data: { validTo: plan.closeAt } });
            assignmentsClosed += 1;
            before.push({ level, assignmentId: current.id, nodeId: current.geographyNodeId, validFrom: current.validFrom.toISOString(), validTo: current.validTo?.toISOString() ?? null });
            after.push({ level, nodeId: current.geographyNodeId, operation: "CLOSED", validFrom: current.validFrom.toISOString(), validTo: plan.closeAt.toISOString() });
          }

          toCreate.push({ schoolId: school.id, geographyNodeId: node.id, level, validFrom, validTo });
          after.push({ level, nodeId: node.id, operation: "CREATED", validFrom: validFrom.toISOString(), validTo: validTo?.toISOString() ?? null });
        }

        auditRows.push({
          actorUserId: actor.id, scopeType: "PLATFORM", scopeId: null, action: "SCHOOL_GEOGRAPHY_IMPORTED",
          resourceType: "SCHOOL", resourceId: school.id, reason: "Geography import source version " + sourceVersion,
          beforeRef: before as unknown as Prisma.InputJsonValue,
          afterRef: { schoolCode: row.schoolCode, sourceVersion, assignments: after } as unknown as Prisma.InputJsonValue
        });
      }

      if (toCreate.length) await tx.schoolGeography.createMany({ data: toCreate });
      if (auditRows.length) await tx.auditEvent.createMany({ data: auditRows });
      return {
        schools: resolvedRows.length,
        nodesCreated,
        assignmentsCreated: toCreate.length,
        assignmentsClosed,
        unchanged
      };
    }, { isolationLevel: "Serializable", timeout: 60_000 });

    revalidatePath("/workspace/platform/geography");
    revalidatePath("/workspace/platform");
    return {
      status: "success",
      message: "Geography changes saved. Assessment-time snapshots already captured remain unchanged.",
      issues: [],
      summary
    };
  } catch (error) {
    if (error instanceof GeographyImportFailure) {
      return { status: "error", message: "No changes were committed. Resolve the validation issues and import again.", issues: error.issues, summary: null };
    }
    const value = error && typeof error === "object" ? error as { code?: unknown; name?: unknown } : {};
    console.error("School geography import failed", {
      code: typeof value.code === "string" ? value.code : "UNKNOWN",
      name: typeof value.name === "string" ? value.name : "UnknownError"
    });
    return {
      status: "error",
      message: "The import could not be completed. The transaction was rolled back; check for conflicting effective dates and try again.",
      issues: [{ rowNumber: null, code: "IMPORT_FAILED", message: "No geography records were committed." }],
      summary: null
    };
  } finally {
    await prisma.$disconnect().catch(() => undefined);
  }
}
