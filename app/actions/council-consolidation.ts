"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { createApplicationPrisma } from "@/lib/db/prisma";
import { hasPermission, resolveAccessContext } from "@/lib/authz/access";
import { findAccessProfile, toAccessUser } from "@/lib/authz/repository";
import { buildConsolidationSnapshot, type ConsolidationCandidateInput, type ConsolidationMarkState } from "@/lib/modules/reporting-publication";
import { buildAssessmentAnalytics, type AnalyticsBand } from "@/lib/modules/reporting-publication";
import type { Prisma } from "@/generated/prisma/client";
import { calculateSnapshotHash } from "@/lib/modules/reporting-publication";

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export async function createCouncilConsolidationPreview(formData: FormData): Promise<void> {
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
      if (!actor || actor.status !== "ACTIVE") return { error: "forbidden" } as const;
      const context = resolveAccessContext(toAccessUser(actor), { type: "COUNCIL", councilId });
      if (!context || !hasPermission(context, "council.reports.consolidate")) return { error: "forbidden" } as const;

      const assessment = await tx.assessment.findFirst({
        where: { id: assessmentId, councilId, status: "CLOSED_TO_SUBMISSIONS", council: { status: "ACTIVE" } },
        select: {
          id: true, title: true, periodLabel: true, status: true,
          grades: {
            where: { status: "ACTIVE" }, orderBy: { gradeCode: "asc" },
            select: { id: true, gradeCode: true, gradeLabel: true, areas: { where: { status: "ACTIVE" }, orderBy: { displayOrder: "asc" }, select: { id: true, code: true, name: true, required: true, maxMark: true } }, rubrics: { where: { status: "ACTIVE" }, orderBy: { version: "desc" }, take: 1, select: { id: true, version: true, bands: { orderBy: { displayOrder: "asc" }, select: { code: true, label: true, lowerBound: true, upperBound: true } } } } }
          },
          participations: {
            select: {
              id: true, status: true, requiredSubmission: true, geographySnapshot: true,
              councilSchool: { select: { schoolId: true, school: { select: { name: true } } } },
              submission: {
                select: {
                  id: true, status: true,
                  currentRevision: {
                    select: {
                      id: true, revisionNumber: true, status: true, submittedAt: true,
                      candidateResults: {
                        orderBy: { assessmentCandidateId: "asc" },
                        select: {
                          candidate: {
                            select: {
                              id: true, learnerId: true, assessmentGradeId: true, learnerNameSnapshot: true, schoolNameSnapshot: true, candidateNumber: true,
                              learner: { select: { genderCode: true } },
                              stream: { select: { id: true, code: true, name: true } },
                              grade: { select: { id: true, gradeCode: true, gradeLabel: true, areas: { where: { status: "ACTIVE" }, orderBy: { displayOrder: "asc" }, select: { id: true, code: true, name: true, required: true, maxMark: true } } } }
                            }
                          },
                          learningAreaResults: { select: { assessmentLearningAreaId: true, markState: true, numericMark: true } }
                        }
                      }
                    }
                  }
                }
              }
            }
          }
        }
      });
      if (!assessment) return { error: "assessment_not_closed" } as const;

      const hasAcceptedCurrentRevision = (participation: (typeof assessment.participations)[number]) =>
        (participation.status === "ACCEPTED" || participation.status === "ACTIVE") &&
        participation.submission?.status === "ACCEPTED" && participation.submission.currentRevision?.status === "SUBMITTED";
      const acceptedParticipations = assessment.participations.filter(hasAcceptedCurrentRevision)
        .sort((a, b) => a.councilSchool.schoolId.localeCompare(b.councilSchool.schoolId));
      if (!acceptedParticipations.length) return { error: "no_accepted_submissions" } as const;

      const requiredParticipations = assessment.participations.filter((participation) => participation.requiredSubmission);
      const acceptedRequiredSchoolCount = requiredParticipations.filter((participation) =>
        hasAcceptedCurrentRevision(participation)
      ).length;

      const candidateInputs: ConsolidationCandidateInput[] = [];
      const sourceRevisions: Array<{ participationId: string; schoolId: string; schoolName: string; submissionId: string; revisionId: string; revisionNumber: number; submittedAt: string | null }> = [];
      for (const participation of acceptedParticipations) {
        const submission = participation.submission;
        const revision = submission?.currentRevision;
        if (!submission || !revision) continue;
        sourceRevisions.push({
          participationId: participation.id,
          schoolId: participation.councilSchool.schoolId,
          schoolName: participation.councilSchool.school.name,
          submissionId: submission.id,
          revisionId: revision.id,
          revisionNumber: revision.revisionNumber,
          submittedAt: revision.submittedAt?.toISOString() ?? null
        });
        for (const result of revision.candidateResults) {
          const candidate = result.candidate;
          candidateInputs.push({
            id: candidate.id,
            learnerId: candidate.learnerId,
            gradeId: candidate.grade.id,
            gradeCode: candidate.grade.gradeCode,
            gradeLabel: candidate.grade.gradeLabel,
            schoolId: participation.councilSchool.schoolId,
            schoolName: candidate.schoolNameSnapshot || participation.councilSchool.school.name,
            learnerName: candidate.learnerNameSnapshot,
            candidateNumber: candidate.candidateNumber,
            genderCode: candidate.learner.genderCode,
            schoolStream: candidate.stream ? { id: candidate.stream.id, code: candidate.stream.code, name: candidate.stream.name } : null,
            geographySnapshot: participation.geographySnapshot as Record<string, unknown> | null,
            areas: candidate.grade.areas.map((area) => {
              const saved = result.learningAreaResults.find((item) => item.assessmentLearningAreaId === area.id);
              return {
                id: area.id,
                code: area.code,
                name: area.name,
                required: area.required,
                maxMark: area.maxMark.toString(),
                markState: (saved?.markState ?? "MISSING") as ConsolidationMarkState,
                numericMark: saved?.numericMark?.toString() ?? null
              };
            })
          });
        }
      }
      if (!candidateInputs.length) return { error: "no_accepted_candidates" } as const;
      candidateInputs.sort((a, b) => a.id.localeCompare(b.id));
      const candidateIds = candidateInputs.map((candidate) => candidate.id);
      const learnerIds = candidateInputs.map((candidate) => candidate.learnerId);
      if (new Set(candidateIds).size !== candidateIds.length || new Set(learnerIds).size !== learnerIds.length) return { error: "duplicate_candidates" } as const;

      const reportType = "COUNCIL_CONSOLIDATION";
      const reportRules = {
        code: "SOFTFLIX_COUNCIL_CONSOLIDATION_V2_ANALYTICS",
        population: "CURRENT_ACCEPTED_SUBMISSION_REVISIONS",
        totals: "SUM_REQUIRED_RECORDED_MARKS_FOR_COMPLETE_CANDIDATES",
        completeness: "ALL_REQUIRED_AREAS_RECORDED_EXEMPT_OR_NOT_ASSESSED",
        areaMean: "RECORDED_MARKS_ONLY",
        rankPopulation: "ALL_REQUIRED_AREAS_RECORDED",
        rankingScope: "COUNCIL_GRADE",
        tieMethod: "STANDARD_COMPETITION",
        incompleteTotals: "NULL_WITH_SEPARATE_PARTIAL_RECORDED_TOTAL",
        publication: "NOT_CREATED_BY_PREVIEW"
      };
      let reportDefinition = await tx.reportDefinition.findFirst({
        where: { assessmentId, reportType },
        orderBy: { version: "desc" },
        select: { id: true, version: true, ruleDefinition: true, templateVersion: true }
      });
      if ((reportDefinition?.ruleDefinition as { code?: unknown } | null)?.code !== reportRules.code) {
        reportDefinition = await tx.reportDefinition.create({
          data: { assessmentId, reportType, version: (reportDefinition?.version ?? 0) + 1, ruleDefinition: reportRules, templateVersion: "TABLES_V2_ANALYTICS" },
          select: { id: true, version: true, ruleDefinition: true, templateVersion: true }
        });
      }
      if (!reportDefinition || (reportDefinition.ruleDefinition as { code?: unknown } | null)?.code !== reportRules.code) throw new Error("report_definition_conflict");

      const calculationVersions: Array<{ gradeId: string; version: number }> = [];
      for (const grade of assessment.grades) {
        let calculation = await tx.calculationVersion.findFirst({
          where: { assessmentGradeId: grade.id },
          orderBy: { version: "desc" },
          select: { id: true, version: true, ruleDefinition: true }
        });
        const calculationCode = "SOFTFLIX_REQUIRED_RECORDED_SUM_V2_ANALYTICS";
        if ((calculation?.ruleDefinition as { code?: unknown } | null)?.code !== calculationCode) {
          calculation = await tx.calculationVersion.create({
            data: {
              assessmentGradeId: grade.id,
              version: (calculation?.version ?? 0) + 1,
              ruleDefinition: {
                code: calculationCode,
                completeness: "REQUIRED_RECORDED_EXEMPT_NOT_ASSESSED",
                partialTotal: "DISPLAY_ONLY",
                precision: 3,
                analytics: "RUBRIC_BANDS_AND_COMPARABLE_REQUIRED_AREA_AVERAGES_V1"
              }
            },
            select: { id: true, version: true, ruleDefinition: true }
          });
        }
        if (!calculation || (calculation.ruleDefinition as { code?: unknown } | null)?.code !== calculationCode) throw new Error("calculation_definition_conflict");
        calculationVersions.push({ gradeId: grade.id, version: calculation.version });
      }

      let rankingDefinition = await tx.rankingDefinition.findFirst({
        where: { assessmentId, scope: "COUNCIL_GRADE" },
        orderBy: { version: "desc" },
        select: { id: true, version: true, tieMethod: true, ruleDefinition: true }
      });
      if (!rankingDefinition) {
        rankingDefinition = await tx.rankingDefinition.create({
          data: {
            assessmentId, version: 1, scope: "COUNCIL_GRADE", tieMethod: "STANDARD_COMPETITION",
            ruleDefinition: { code: "SOFTFLIX_COMPLETE_RECORDED_CANDIDATES_V1", groupBy: "GRADE", orderBy: "TOTAL_DESC" }
          },
          select: { id: true, version: true, tieMethod: true, ruleDefinition: true }
        });
      }
      if (rankingDefinition.tieMethod !== "STANDARD_COMPETITION" ||
          (rankingDefinition.ruleDefinition as { code?: unknown } | null)?.code !== "SOFTFLIX_COMPLETE_RECORDED_CANDIDATES_V1") {
        throw new Error("ranking_definition_conflict");
      }

      const calculated = buildConsolidationSnapshot({
        candidates: candidateInputs,
        requiredSchoolCount: requiredParticipations.length,
        acceptedRequiredSchoolCount
      });

      // Analytics are grade-scoped and versioned separately from the legacy consolidation totals/ranks.
      const analyticsProfiles: Array<Record<string, unknown>> = [];
      for (const grade of assessment.grades) {
        const gradeCandidates = candidateInputs.filter((candidate) => candidate.gradeId === grade.id);
        if (!gradeCandidates.length) continue;
        const maxMarks = grade.areas.filter((area) => area.required).map((area) => Number(area.maxMark));
        const scaleMax = maxMarks.length ? Math.max(...maxMarks) : 100;
        const sameScale = maxMarks.length > 0 && maxMarks.every((value) => value === maxMarks[0]);
        const rubric = grade.rubrics[0] ?? null;
        const gradeBands: AnalyticsBand[] = (sameScale ? rubric?.bands ?? [] : []).map((band) => ({
          code: band.code, label: band.label, min: Number(band.lowerBound),
          max: band.upperBound === null ? null : Number(band.upperBound), maxExclusive: band.upperBound !== null
        }));
        const usesEightPointScale = sameScale && scaleMax === 8 && gradeBands.length > 0;
        const performanceBands: AnalyticsBand[] = usesEightPointScale ? [
          { code: "HIGH", label: "High", min: 6, max: 8 },
          { code: "UPPER_MID", label: "Upper-Mid", min: 4.5, max: 6, maxExclusive: true },
          { code: "LOWER_MID", label: "Lower-Mid", min: 3, max: 4.5, maxExclusive: true },
          { code: "LOW", label: "Low", min: 0, max: 3, maxExclusive: true }
        ] : [];
        const analytics = buildAssessmentAnalytics(gradeCandidates.map((candidate) => ({
          candidateId: candidate.id, candidateNumber: candidate.candidateNumber,
          learnerName: candidate.learnerName, schoolName: candidate.schoolName,
          gradeId: candidate.gradeId, gradeLabel: candidate.gradeLabel, genderCode: candidate.genderCode ?? null,
          areas: candidate.areas.map((area) => ({
            id: area.id, code: area.code, name: area.name, required: area.required,
            markState: area.markState, numericMark: area.numericMark === null ? null : Number(area.numericMark),
            maxMark: Number(area.maxMark)
          }))
        })), {
          scaleMin: 0, scaleMax, gradeBands, performanceBands,
          supportThreshold: usesEightPointScale ? 3 : null,
          cohortBenchmark: usesEightPointScale ? 4.5 : null,
          topN: 10
        });
        const profile = {
          gradeId: grade.id, gradeCode: grade.gradeCode, rubricVersionId: rubric?.id ?? null,
          rubricVersion: rubric?.version ?? null, scaleMin: 0, scaleMax,
          comparableRequiredAreaScale: sameScale,
          performanceProfile: usesEightPointScale ? "LUTASO_POINTS_ANALYTICAL_V1" : null,
          benchmark: usesEightPointScale ? 4.5 : null,
          supportThreshold: usesEightPointScale ? 3 : null,
          gradeBands, performanceBands,
          summary: analytics.summary
        };
        analyticsProfiles.push(profile);
        const groupingKey = { scope: "ANALYTICS_GRADE", gradeId: grade.id, gradeCode: grade.gradeCode, gradeLabel: grade.gradeLabel };
        const addAnalytics = (measureCode: string, value: number | null, denominator: number | null = null) => {
          calculated.aggregates.push({
            groupingKey, measureCode, numerator: null, denominator,
            value: value === null ? null : value.toFixed(6)
          });
        };
        addAnalytics("analytics_eligible_candidate_count", analytics.summary.eligibleCandidateCount);
        addAnalytics("analytics_incomplete_candidate_count", analytics.summary.incompleteForAverageCount);
        addAnalytics("candidate_average_mean", analytics.summary.meanAverage, analytics.summary.eligibleCandidateCount);
        addAnalytics("candidate_average_median", analytics.summary.medianAverage, analytics.summary.eligibleCandidateCount);
        addAnalytics("candidate_average_population_sd", analytics.summary.populationStandardDeviation, analytics.summary.eligibleCandidateCount);
        addAnalytics("candidate_average_highest", analytics.summary.highestAverage);
        addAnalytics("candidate_average_lowest", analytics.summary.lowestAverage);
        for (const band of analytics.performanceBands) {
          addAnalytics("performance_band_" + band.code.toLowerCase() + "_count", band.candidateCount, analytics.summary.eligibleCandidateCount);
          addAnalytics("performance_band_" + band.code.toLowerCase() + "_percentage", band.percentage, analytics.summary.eligibleCandidateCount);
        }
        for (const gender of analytics.genderSummary) {
          const genderKey = { ...groupingKey, scope: "ANALYTICS_GENDER", genderCode: gender.gender };
          calculated.aggregates.push(
            { groupingKey: genderKey, measureCode: "analytics_gender_candidate_count", numerator: null, denominator: null, value: String(gender.candidateCount) },
            { groupingKey: genderKey, measureCode: "analytics_gender_eligible_count", numerator: null, denominator: null, value: String(gender.eligibleCount) },
            { groupingKey: genderKey, measureCode: "analytics_gender_mean_average", numerator: null, denominator: gender.eligibleCount, value: gender.meanAverage === null ? null : gender.meanAverage.toFixed(6) }
          );
        }
        for (const area of analytics.areaStats) {
          const areaKey = { ...groupingKey, scope: "ANALYTICS_LEARNING_AREA", areaId: area.id, areaCode: area.code, areaName: area.name };
          const addArea = (measureCode: string, value: number | null, denominator: number | null = null) => {
            calculated.aggregates.push({ groupingKey: areaKey, measureCode, numerator: null, denominator, value: value === null ? null : value.toFixed(6) });
          };
          addArea("analytics_learning_area_mean", area.mean, area.recordedCount);
          addArea("analytics_learning_area_recorded_count", area.recordedCount);
          addArea("analytics_learning_area_missing_count", area.missingCount);
          addArea("analytics_learning_area_exempt_count", area.exemptCount);
          addArea("analytics_learning_area_not_assessed_count", area.notAssessedCount);
          addArea("analytics_learning_area_invalid_count", area.invalidCount);
          addArea("analytics_learning_area_benchmark_count", area.benchmarkCount);
          addArea("analytics_learning_area_benchmark_percentage", area.benchmarkPercentage, area.recordedCount);
          for (const band of area.gradeDistribution) {
            addArea("rubric_band_" + band.code.toLowerCase() + "_count", band.count, area.recordedCount);
            addArea("rubric_band_" + band.code.toLowerCase() + "_percentage", band.percentage, area.recordedCount);
          }
          for (const gender of area.byGender) {
            const genderAreaKey = { ...areaKey, genderCode: gender.gender };
            calculated.aggregates.push(
              { groupingKey: genderAreaKey, measureCode: "analytics_area_gender_count", numerator: null, denominator: null, value: String(gender.candidateCount) },
              { groupingKey: genderAreaKey, measureCode: "analytics_area_gender_mean", numerator: null, denominator: gender.candidateCount, value: gender.mean === null ? null : gender.mean.toFixed(6) }
            );
          }
        }
        const candidateAnalytics = new Map(analytics.candidateAverages.map((row) => [row.candidateId, row]));
        for (const snapshotRow of calculated.rows) {
          const result = snapshotRow.resultSnapshot;
          if (result.gradeId !== grade.id) continue;
          const row = candidateAnalytics.get(snapshotRow.candidateId);
          snapshotRow.resultSnapshot = {
            ...result,
            analytics: row ? { eligible: row.average !== null, average: row.average, total: row.total, rank: row.rank,
              requiredAreaCount: row.requiredAreaCount, recordedRequiredAreaCount: row.recordedRequiredAreaCount } : null
          };
        }
      }
      const generatedAt = new Date();
      sourceRevisions.sort((a, b) => a.schoolId.localeCompare(b.schoolId));
      const sourceManifest = {
        assessmentId, councilId, assessmentTitle: assessment.title, periodLabel: assessment.periodLabel,
        generatedAt: generatedAt.toISOString(),
        snapshotHashVersion: 3,
        geographySnapshotSchemaVersion: 1,
        geographyCapturePoint: "ASSESSMENT_OPENED",
        reportDefinition: { id: reportDefinition.id, type: reportType, version: reportDefinition.version, templateVersion: reportDefinition.templateVersion },
        calculationVersions,
        rankingDefinition: { id: rankingDefinition.id, version: rankingDefinition.version, scope: "COUNCIL_GRADE", tieMethod: rankingDefinition.tieMethod },
        sourceRevisions,
        participationGeographySnapshots: assessment.participations
          .filter((participation) => participation.status === "ACCEPTED" || participation.status === "ACTIVE")
          .sort((a, b) => a.councilSchool.schoolId.localeCompare(b.councilSchool.schoolId))
          .map((participation) => ({
            participationId: participation.id,
            schoolId: participation.councilSchool.schoolId,
            schoolName: participation.councilSchool.school.name,
            participationStatus: participation.status,
            geographySnapshot: participation.geographySnapshot
          })),
        requiredSchoolCount: requiredParticipations.length,
        acceptedRequiredSchoolCount,
        outstandingRequiredSchools: requiredParticipations.filter((participation) =>
          !hasAcceptedCurrentRevision(participation)
        ).map((participation) => ({
          schoolName: participation.councilSchool.school.name,
          participationStatus: participation.status,
          submissionStatus: participation.submission?.status ?? "NOT_STARTED"
        })),
        candidateCount: calculated.summary.candidateCount,
        completeCandidateCount: calculated.summary.completeCandidateCount,
        incompleteCandidateCount: calculated.summary.incompleteCandidateCount,
        rankEligibleCount: calculated.summary.rankEligibleCount,
        provisional: calculated.summary.outstandingRequiredSchoolCount > 0,
        rules: reportRules,
        analyticsProfiles
      };
      const snapshotHash = await calculateSnapshotHash(
        sourceManifest,
        calculated.rows.map((row) => ({
          candidateId: row.candidateId,
          total: row.total,
          completenessState: row.completenessState,
          rankValues: row.rankValues,
          resultSnapshot: row.resultSnapshot
        })),
        calculated.aggregates.map((aggregate) => ({
          groupingKey: aggregate.groupingKey,
          measureCode: aggregate.measureCode,
          numerator: aggregate.numerator,
          denominator: aggregate.denominator,
          value: aggregate.value
        }))
      );
      const status = calculated.summary.outstandingRequiredSchoolCount > 0 ? "PREVIEW_INCOMPLETE" : "PREVIEW_COMPLETE";
      const run = await tx.reportRun.create({
        data: {
          assessmentId, reportDefinitionId: reportDefinition.id,
          sourceManifest: sourceManifest as Prisma.InputJsonValue,
          status, requestedBy: actor.id, startedAt: generatedAt, completedAt: generatedAt
        },
        select: { id: true }
      });
      const snapshot = await tx.publishedSnapshot.create({
        data: { reportRunId: run.id, snapshotHash, populationCount: calculated.summary.candidateCount },
        select: { id: true }
      });
      await tx.snapshotCandidateResult.createMany({
        data: calculated.rows.map((row) => ({
          publishedSnapshotId: snapshot.id,
          assessmentCandidateId: row.candidateId,
          resultSnapshot: row.resultSnapshot as Prisma.InputJsonValue,
          totalSnapshot: row.total,
          completenessState: row.completenessState,
          rankValues: row.rankValues as Prisma.InputJsonValue
        }))
      });
      await tx.snapshotAggregate.createMany({
        data: calculated.aggregates.map((aggregate) => ({
          publishedSnapshotId: snapshot.id,
          groupingKey: aggregate.groupingKey as Prisma.InputJsonValue,
          measureCode: aggregate.measureCode,
          numerator: aggregate.numerator,
          denominator: aggregate.denominator,
          value: aggregate.value
        }))
      });
      await tx.auditEvent.create({
        data: {
          actorUserId: actor.id, scopeType: "COUNCIL", scopeId: councilId,
          action: "ASSESSMENT_CONSOLIDATION_PREVIEW_CREATED",
          resourceType: "REPORT_RUN", resourceId: run.id,
          reason: "Created an immutable council consolidation preview from explicitly accepted school submission revisions. No publication was created.",
          afterRef: {
            assessmentId, reportRunId: run.id, snapshotId: snapshot.id, snapshotHash, status,
            sourceRevisionCount: sourceRevisions.length, candidateCount: calculated.summary.candidateCount,
            completeCandidateCount: calculated.summary.completeCandidateCount,
            outstandingRequiredSchoolCount: calculated.summary.outstandingRequiredSchoolCount
          }
        }
      });
      return { runId: run.id } as const;
    }, { isolationLevel: "Serializable", timeout: 30_000 });

    if ("runId" in outcome) {
      revalidatePath("/workspace/councils/" + councilId + "/assessments/" + assessmentId);
      redirect("/workspace/councils/" + councilId + "/assessments/" + assessmentId + "/reports?run=" + outcome.runId);
    }
    redirect("/workspace/councils/" + councilId + "/assessments/" + assessmentId + "/reports?error=" + outcome.error);
  } catch (caught) {
    if (caught && typeof caught === "object" && "digest" in caught) throw caught;
    const message = caught instanceof Error ? caught.message : "";
    if (["report_definition_conflict", "calculation_definition_conflict", "ranking_definition_conflict"].includes(message)) {
      redirect("/workspace/councils/" + councilId + "/assessments/" + assessmentId + "/reports?error=" + message);
    }
    const code = caught && typeof caught === "object" ? (caught as { code?: unknown }).code : undefined;
    console.error("Council consolidation preview failed", { code: typeof code === "string" ? code : "UNKNOWN" });
    redirect("/workspace/councils/" + councilId + "/assessments/" + assessmentId + "/reports?error=preview_failed");
  } finally {
    await prisma.$disconnect().catch(() => undefined);
  }
}
