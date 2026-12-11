"use server";

import { revalidatePath } from "next/cache";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { createApplicationPrisma } from "@/lib/db/prisma";
import { hasPermission, resolveAccessContext } from "@/lib/authz/access";
import { findAccessProfile, toAccessUser } from "@/lib/authz/repository";
import { getCandidateCompleteness, parseManualResultInput } from "@/lib/schools/validation";

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const MAX_BATCH_CELLS = 200;

export type SchoolMarksGridState = {
  status: "idle" | "saved" | "error";
  message: string;
  errors: Record<string, string>;
  saveToken?: string;
  savedVersion?: number;
};

export async function saveSchoolMarksGrid(
  _previousState: SchoolMarksGridState,
  formData: FormData
): Promise<SchoolMarksGridState> {
  const previousSavedVersion = _previousState.savedVersion ?? 0;
  const editVersion = Number(formData.get("editVersion") ?? 0);
  if (!Number.isSafeInteger(editVersion) || editVersion < 0) {
    return { status: "error", message: "The grid edit state is invalid. Reload the page and try again.", errors: {}, savedVersion: previousSavedVersion };
  }
  const schoolId = String(formData.get("schoolId") ?? "");
  const assessmentId = String(formData.get("assessmentId") ?? "");
  const participationId = String(formData.get("participationId") ?? "");
  const gradeId = String(formData.get("gradeId") ?? "");
  const streamIdValue = String(formData.get("streamId") ?? "");
  const streamId = streamIdValue || null;
  const candidateIds = formData.getAll("candidateId").map(String);
  const areaIds = formData.getAll("areaId").map(String);
  const markStates = formData.getAll("markState").map(String);
  const numericMarks = formData.getAll("numericMark").map(String);
  const originalStates = formData.getAll("originalMarkState").map(String);
  const originalMarks = formData.getAll("originalNumericMark").map(String);

  if (![schoolId, assessmentId, participationId, gradeId].every((value) => UUID_PATTERN.test(value)) ||
      (streamId !== null && !UUID_PATTERN.test(streamId))) {
    return { status: "error", message: "The assessment or grade context is invalid. Reload the page and try again.", errors: {}, savedVersion: previousSavedVersion };
  }

  const count = candidateIds.length;
  if (!count || count > MAX_BATCH_CELLS ||
      [areaIds, markStates, numericMarks, originalStates, originalMarks].some((items) => items.length !== count) ||
      !candidateIds.every((value) => UUID_PATTERN.test(value)) ||
      !areaIds.every((value) => UUID_PATTERN.test(value))) {
    return { status: "error", message: "This batch is incomplete or too large. Reload the grid and save a smaller batch.", errors: {} };
  }

  const cellKeys = candidateIds.map((candidateId, index) => candidateId + ":" + areaIds[index]);
  if (new Set(cellKeys).size !== cellKeys.length) {
    return { status: "error", message: "The grid contains a duplicate learner and learning-area cell. Nothing was saved.", errors: {} };
  }

  const auth = await createSupabaseServerClient().catch(() => null);
  const authResult = auth ? await auth.auth.getUser().catch(() => null) : null;
  const authUserId = authResult && !authResult.error ? authResult.data.user?.id : null;
  if (!authUserId) return { status: "error", message: "Your sign-in has expired. Sign in again before saving.", errors: {} };

  const prisma = createApplicationPrisma();
  try {
    const outcome = await prisma.$transaction(async (tx) => {
      const actor = await findAccessProfile(tx, authUserId);
      if (!actor || actor.status !== "ACTIVE") return { kind: "forbidden" as const };
      const context = resolveAccessContext(toAccessUser(actor), { type: "SCHOOL", schoolId });
      if (!context || !hasPermission(context, "school.assessments.results.enter")) return { kind: "forbidden" as const };

      const now = new Date();
      const participation = await tx.assessmentSchool.findFirst({
        where: {
          id: participationId,
          assessmentId,
          status: { in: ["ACCEPTED", "ACTIVE"] },
          councilSchool: {
            schoolId, status: "ACTIVE", school: { status: "ACTIVE" },
            AND: [{ OR: [{ startsAt: null }, { startsAt: { lte: now } }] }, { OR: [{ endsAt: null }, { endsAt: { gt: now } }] }]
          },
          assessment: { status: "OPEN", closesAt: { gt: now }, council: { status: "ACTIVE" } }
        },
        select: { id: true }
      });
      if (!participation) return { kind: "assessment_unavailable" as const };

      const candidates = await tx.assessmentCandidate.findMany({
        where: {
          id: { in: [...new Set(candidateIds)] },
          assessmentId,
          assessmentSchoolId: participationId,
          assessmentGradeId: gradeId,
          schoolStreamId: streamId,
          grade: { is: { status: "ACTIVE" } }
        },
        select: {
          id: true,
          assessmentGradeId: true,
          schoolStreamId: true,
          grade: { select: { areas: { where: { status: "ACTIVE", id: { in: [...new Set(areaIds)] } }, select: { id: true, maxMark: true, required: true } } } }
        }
      });
      if (candidates.length !== new Set(candidateIds).size) return { kind: "candidate_unavailable" as const };
      if (candidates.some((candidate) => candidate.grade.areas.length !== new Set(areaIds).size)) return { kind: "area_unavailable" as const };

      const schoolAdmin = hasPermission(context, "school.staff.manage");
      if (!schoolAdmin) {
        const streamScopes = streamId ? [{ schoolStreamId: null }, { schoolStreamId: streamId }] : [{ schoolStreamId: null }];
        const assignments = await tx.teacherAssignment.findMany({
          where: {
            membershipId: context.membership.id,
            assessmentLearningAreaId: { in: [...new Set(areaIds)] },
            status: "ACTIVE",
            OR: streamScopes
          },
          select: { assessmentLearningAreaId: true }
        });
        const assignedAreas = new Set(assignments.map((assignment) => assignment.assessmentLearningAreaId));
        if (areaIds.some((areaId) => !assignedAreas.has(areaId))) return { kind: "assignment_required" as const };
      }

      const candidateById = new Map(candidates.map((candidate) => [candidate.id, candidate]));
      const parsedCells: Array<{ candidateId: string; areaId: string; markState: "RECORDED" | "MISSING" | "EXEMPT" | "NOT_ASSESSED"; numericMark: string | null; originalMarkState: string; originalNumericMark: string | null }> = [];
      const errors: Record<string, string> = {};
      for (let index = 0; index < count; index += 1) {
        const candidate = candidateById.get(candidateIds[index]);
        const area = candidate?.grade.areas.find((item) => item.id === areaIds[index]);
        const key = candidateIds[index] + ":" + areaIds[index];
        if (!candidate || !area) {
          errors[key] = "This learner or learning area is not available in the selected grade and stream.";
          continue;
        }
        const parsed = parseManualResultInput({
          markState: markStates[index],
          numericMark: numericMarks[index],
          maxMark: area.maxMark.toString()
        });
        if (!parsed) {
          errors[key] = markStates[index] === "RECORDED"
            ? "Enter a numeric mark from 0 to " + area.maxMark.toString() + " (up to 3 decimal places)."
            : "Choose a valid mark state.";
          continue;
        }
        if (!["RECORDED", "MISSING", "EXEMPT", "NOT_ASSESSED", "INVALID"].includes(originalStates[index])) {
          errors[key] = "The saved value could not be verified. Reload the grid.";
          continue;
        }
        parsedCells.push({
          candidateId: candidateIds[index],
          areaId: areaIds[index],
          markState: parsed.markState,
          numericMark: parsed.numericMark,
          originalMarkState: originalStates[index],
          originalNumericMark: originalMarks[index] || null
        });
      }
      if (Object.keys(errors).length) return { kind: "validation" as const, errors };

      let submission = await tx.assessmentSubmission.findUnique({
        where: { assessmentSchoolId: participationId },
        select: { id: true, status: true, currentRevisionId: true, currentRevision: { select: { id: true, status: true } } }
      });
      if (submission && (submission.status !== "DRAFT" || submission.currentRevision?.status !== "DRAFT")) return { kind: "submission_locked" as const };
      if (!submission && !parsedCells.some((cell) => cell.markState !== "MISSING" || cell.numericMark !== null)) {
        return { kind: "unchanged" as const };
      }

      if (!submission) {
        submission = await tx.assessmentSubmission.create({
          data: { assessmentSchoolId: participationId, status: "DRAFT" },
          select: { id: true, status: true, currentRevisionId: true, currentRevision: { select: { id: true, status: true } } }
        });
        const revision = await tx.submissionRevision.create({
          data: { assessmentSubmissionId: submission.id, revisionNumber: 1, status: "DRAFT", createdBy: actor.id },
          select: { id: true, status: true }
        });
        await tx.assessmentSubmission.update({ where: { id: submission.id }, data: { currentRevisionId: revision.id } });
        submission = { ...submission, currentRevisionId: revision.id, currentRevision: revision };

        const selectedCandidates = await tx.assessmentCandidate.findMany({
          where: { assessmentSchoolId: participationId },
          select: { id: true, assessmentGradeId: true, grade: { select: { areas: { where: { status: "ACTIVE" }, select: { id: true } } } } }
        });
        const candidateResultRows = selectedCandidates.map((selected) => ({
          id: crypto.randomUUID(),
          submissionRevisionId: revision.id,
          assessmentCandidateId: selected.id,
          assessmentGradeId: selected.assessmentGradeId,
          completenessState: "NOT_STARTED"
        }));
        await tx.candidateResult.createMany({ data: candidateResultRows });
        const resultIdByCandidate = new Map(candidateResultRows.map((row) => [row.assessmentCandidateId, row.id]));
        const initialResultRows = selectedCandidates.flatMap((selected) =>
          selected.grade.areas.map((learningArea) => ({
            id: crypto.randomUUID(),
            candidateResultId: resultIdByCandidate.get(selected.id)!,
            assessmentGradeId: selected.assessmentGradeId,
            assessmentLearningAreaId: learningArea.id,
            markState: "MISSING" as const
          }))
        );
        for (let offset = 0; offset < initialResultRows.length; offset += 500) {
          await tx.learningAreaResult.createMany({ data: initialResultRows.slice(offset, offset + 500) });
        }
        await tx.auditEvent.create({
          data: {
            actorUserId: actor.id, scopeType: "SCHOOL", scopeId: schoolId,
            action: "ASSESSMENT_RESULT_DRAFT_STARTED", resourceType: "ASSESSMENT_SUBMISSION",
            resourceId: submission.id,
            reason: "School staff began controlled manual result entry for the selected assessment candidates.",
            afterRef: { assessmentId, assessmentSchoolId: participationId, revisionId: revision.id, revisionNumber: 1, candidateCount: selectedCandidates.length }
          }
        });
      }

      const revisionId = submission.currentRevisionId;
      if (!revisionId) return { kind: "submission_unavailable" as const };
      const candidateResults = await tx.candidateResult.findMany({
        where: { submissionRevisionId: revisionId, assessmentCandidateId: { in: [...new Set(candidateIds)] } },
        select: { id: true, assessmentCandidateId: true }
      });
      const resultIdByCandidate = new Map(candidateResults.map((item) => [item.assessmentCandidateId, item.id]));
      if (candidateResults.length !== new Set(candidateIds).size) return { kind: "candidate_result_unavailable" as const };

      const existingRows = await tx.learningAreaResult.findMany({
        where: { candidateResultId: { in: candidateResults.map((item) => item.id) }, assessmentLearningAreaId: { in: [...new Set(areaIds)] } },
        select: { id: true, candidateResultId: true, assessmentLearningAreaId: true, markState: true, numericMark: true }
      });
      const existingByCell = new Map(existingRows.map((row) => [row.candidateResultId + ":" + row.assessmentLearningAreaId, row]));
      const staleErrors: Record<string, string> = {};
      for (const cell of parsedCells) {
        const resultId = resultIdByCandidate.get(cell.candidateId);
        const existing = resultId ? existingByCell.get(resultId + ":" + cell.areaId) : undefined;
        if (!existing) continue;
        const originalNumericMark = cell.originalNumericMark;
        const proposedDiffersFromOriginal =
          cell.markState !== cell.originalMarkState || cell.numericMark !== originalNumericMark;
        const currentNumericMark = existing.numericMark?.toString() ?? null;
        if (proposedDiffersFromOriginal &&
            (existing.markState !== cell.originalMarkState || currentNumericMark !== originalNumericMark)) {
          staleErrors[cell.candidateId + ":" + cell.areaId] = "This result changed after the grid was loaded. Reload before editing it again.";
        }
      }
      if (Object.keys(staleErrors).length) return { kind: "stale" as const, errors: staleErrors };

      const changed = parsedCells.flatMap((cell) => {
        const resultId = resultIdByCandidate.get(cell.candidateId);
        const existing = resultId ? existingByCell.get(resultId + ":" + cell.areaId) : undefined;
        if (!existing) return [];
        const sameMark = existing.numericMark?.toString() ?? null;
        if (existing.markState === cell.markState && sameMark === cell.numericMark) return [];
        return [{ cell, existing, candidateResultId: resultId as string }];
      });
      if (parsedCells.length !== count || existingRows.length < count) return { kind: "result_row_unavailable" as const };
      if (!changed.length) return { kind: "unchanged" as const };

      for (const item of changed) {
        await tx.learningAreaResult.update({
          where: { id: item.existing.id },
          data: { markState: item.cell.markState, numericMark: item.cell.numericMark }
        });
      }

      const changedResultIds = [...new Set(changed.map((item) => item.candidateResultId))];
      const requiredRows = await tx.learningAreaResult.findMany({
        where: { candidateResultId: { in: changedResultIds }, learningArea: { required: true, status: "ACTIVE" } },
        select: { id: true, candidateResultId: true, markState: true }
      });
      const statesByResult = new Map<string, Array<"RECORDED" | "MISSING" | "EXEMPT" | "NOT_ASSESSED" | "INVALID">>();
      for (const row of requiredRows) {
        const states = statesByResult.get(row.candidateResultId) ?? [];
        states.push(row.markState as "RECORDED" | "MISSING" | "EXEMPT" | "NOT_ASSESSED" | "INVALID");
        statesByResult.set(row.candidateResultId, states);
      }
      for (const [candidateResultId, states] of statesByResult) {
        await tx.candidateResult.update({
          where: { id: candidateResultId },
          data: { completenessState: getCandidateCompleteness(states) }
        });
      }

      await tx.auditEvent.createMany({
        data: changed.map(({ cell, existing }) => ({
          actorUserId: actor.id, scopeType: "SCHOOL", scopeId: schoolId,
          action: "ASSESSMENT_RESULT_SAVED", resourceType: "LEARNING_AREA_RESULT",
          resourceId: existing.id,
          reason: "School staff saved a draft learning-area result; the school submission remains unsubmitted.",
          beforeRef: { markState: existing.markState, numericMark: existing.numericMark?.toString() ?? null },
          afterRef: {
            assessmentId, participationId, candidateId: cell.candidateId, gradeId, areaId: cell.areaId,
            markState: cell.markState, numericMark: cell.numericMark,
            completenessState: getCandidateCompleteness(statesByResult.get(resultIdByCandidate.get(cell.candidateId) as string) ?? []),
            revisionId
          }
        }))
      });
      return { kind: "success" as const, count: changed.length };
    }, { isolationLevel: "Serializable", maxWait: 10000, timeout: 20000 });

    if (outcome.kind === "success") {
      let refreshed = true;
      try {
        revalidatePath("/workspace/schools/" + schoolId + "/assessments/" + assessmentId);
      } catch {
        refreshed = false;
        console.error("School marks grid saved but workspace revalidation failed", { schoolId, assessmentId });
      }
      return {
        status: "saved",
        message: outcome.count + " result cell(s) saved to the draft and audited. The school submission has not been submitted." +
          (refreshed ? "" : " Reload the page to refresh the displayed totals."),
        errors: {},
        saveToken: refreshed ? crypto.randomUUID() : undefined,
        savedVersion: editVersion
      };
    }
    if (outcome.kind === "unchanged") return { status: "saved", message: "No changes to save. The draft remains unsubmitted.", errors: {}, savedVersion: editVersion };
    if (outcome.kind === "validation") return { status: "error", message: "Correct the highlighted cells. Nothing in this batch was saved.", errors: outcome.errors, savedVersion: previousSavedVersion };
    if (outcome.kind === "stale") return { status: "error", message: "Some results changed while you were editing. Reload to review the latest values; nothing in this batch was saved.", errors: outcome.errors };
    const messages: Record<string, string> = {
      forbidden: "Your school role does not permit result entry.",
      assessment_unavailable: "The assessment is closed or this school is no longer participating.",
      candidate_unavailable: "One or more learners no longer belong to this grade and stream.",
      area_unavailable: "One or more learning areas are no longer active for this grade.",
      assignment_required: "Your teacher account is not assigned to every learning area in this grid and stream.",
      submission_locked: "This submission is no longer a draft and cannot be edited.",
      submission_unavailable: "The draft revision could not be verified.",
      candidate_result_unavailable: "Draft result records are missing for one or more selected learners.",
      result_row_unavailable: "One or more draft result cells are missing. Reload the page before trying again."
    };
    return { status: "error", message: messages[outcome.kind] ?? "The batch could not be saved. Reload the grid and try again.", errors: {} };
  } catch (error) {
    const value = error && typeof error === "object" ? error as { code?: unknown; message?: unknown } : {};
    console.error("School marks grid save failed", {
      code: typeof value.code === "string" ? value.code : "UNKNOWN",
      message: typeof value.message === "string" ? value.message.slice(0, 240) : "Unknown error"
    });
    return { status: "error", message: "The batch could not be saved. No success was recorded; your entered values are still on this page. Try again or contact support.", errors: {} };
  } finally {
    await prisma.$disconnect().catch(() => undefined);
  }
}
