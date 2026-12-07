import { createApplicationPrisma } from "@/lib/db/prisma";
import { hasPermission, resolveAccessContext } from "@/lib/authz/access";
import { findAccessProfile, toAccessUser } from "@/lib/authz/repository";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { calculateSnapshotHash } from "@/lib/assessments/snapshot-hash";
import { calculateCandidateAverage } from "@/lib/assessments/report-pagination";
import { buildReportPdf, buildReportWorkbook, buildReportWordDocument, type ReportExportCandidate, type ReportExportAggregate } from "@/lib/assessments/report-export";

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const MAX_EXPORT_CANDIDATES = 10_000;

function jsonError(status: number, message: string) {
  return Response.json({ error: message }, { status, headers: { "Cache-Control": "private, no-store" } });
}

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : {};
}

function sha256Hex(value: ArrayBuffer): string {
  return [...new Uint8Array(value)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

export async function GET(
  request: Request,
  { params }: { params: Promise<{ councilId: string; assessmentId: string; runId: string }> }
) {
  const { councilId, assessmentId, runId } = await params;
  if (![councilId, assessmentId, runId].every((value) => UUID_PATTERN.test(value))) return jsonError(404, "Report not found.");

  const searchParams = new URL(request.url).searchParams;
  const format = searchParams.get("format");
  const gradeId = searchParams.get("grade");
  if (format !== "pdf" && format !== "xlsx" && format !== "docx") return jsonError(400, "Choose PDF, Excel or Word format.");
  if (!gradeId || !UUID_PATTERN.test(gradeId)) return jsonError(400, "Select a valid grade before exporting.");

  let authUserId: string | null = null;
  try {
    const supabase = await createSupabaseServerClient();
    const result = await supabase.auth.getUser();
    if (!result.error && result.data.user) authUserId = result.data.user.id;
  } catch {
    authUserId = null;
  }
  if (!authUserId) return jsonError(401, "Sign in to export this report.");

  const prisma = createApplicationPrisma();
  try {
    const profile = await findAccessProfile(prisma, authUserId);
    if (!profile || profile.status !== "ACTIVE") return jsonError(404, "Report not found.");
    const context = resolveAccessContext(toAccessUser(profile), { type: "COUNCIL", councilId });
    if (!context || ![
      hasPermission(context, "council.reports.consolidate"),
      hasPermission(context, "council.reports.approve"),
      hasPermission(context, "council.reports.publish")
    ].some(Boolean)) return jsonError(404, "Report not found.");

    const run = await prisma.reportRun.findFirst({
      where: {
        id: runId,
        assessmentId,
        status: { in: ["APPROVED", "PUBLISHED"] },
        definition: { is: { reportType: "COUNCIL_CONSOLIDATION" } },
        assessment: { councilId, council: { status: "ACTIVE" } }
      },
      select: {
        id: true,
        status: true,
        sourceManifest: true,
        assessment: { select: { title: true, periodLabel: true } },
        snapshot: {
          select: {
            id: true,
            snapshotHash: true,
            populationCount: true,
            candidateRows: {
              orderBy: { assessmentCandidateId: "asc" },
              take: MAX_EXPORT_CANDIDATES + 1,
              select: {
                assessmentCandidateId: true,
                totalSnapshot: true,
                completenessState: true,
                rankValues: true,
                resultSnapshot: true
              }
            },
            aggregates: {
              orderBy: [{ measureCode: "asc" }],
              select: { groupingKey: true, measureCode: true, numerator: true, denominator: true, value: true }
            }
          }
        }
      }
    });
    if (!run?.snapshot) return jsonError(404, "Approved report not found.");
    if (run.snapshot.populationCount > MAX_EXPORT_CANDIDATES) return jsonError(413, "This report exceeds the current export limit. Use filtered report sections or request a larger export limit.");
    if (run.snapshot.populationCount !== run.snapshot.candidateRows.length) return jsonError(409, "Report snapshot row count does not match its population.");

    const manifest = asRecord(run.sourceManifest);
    if (manifest.snapshotHashVersion !== 2) return jsonError(409, "This report uses an older snapshot format. Generate a fresh report preview.");
    const rows = run.snapshot.candidateRows.map((row) => ({
      candidateId: row.assessmentCandidateId,
      total: row.totalSnapshot?.toFixed(3) ?? null,
      completenessState: row.completenessState,
      rankValues: row.rankValues,
      resultSnapshot: row.resultSnapshot
    }));
    const aggregatesForHash = run.snapshot.aggregates.map((item) => ({
      groupingKey: asRecord(item.groupingKey),
      measureCode: item.measureCode,
      numerator: item.numerator?.toFixed(3) ?? null,
      denominator: item.denominator,
      value: item.value?.toFixed(3) ?? null
    }));
    const verifiedHash = await calculateSnapshotHash(manifest, rows, aggregatesForHash);
    if (verifiedHash !== run.snapshot.snapshotHash) return jsonError(409, "Report snapshot integrity verification failed.");

    const gradeAggregate = run.snapshot.aggregates.find((item) => {
      const key = asRecord(item.groupingKey);
      return key.scope === "GRADE" && key.gradeId === gradeId && item.measureCode === "candidate_count";
    });
    if (!gradeAggregate) return jsonError(404, "The selected grade is not part of this report.");
    const gradeKey = asRecord(gradeAggregate.groupingKey);
    const gradeLabel = String(gradeKey.gradeLabel ?? gradeKey.gradeCode ?? "Selected grade");
    const expectedGradeCount = Number(gradeAggregate.value ?? 0);
    const gradeRows = run.snapshot.candidateRows.filter((row) => asRecord(row.resultSnapshot).gradeId === gradeId);
    if (!Number.isSafeInteger(expectedGradeCount) || gradeRows.length !== expectedGradeCount) {
      return jsonError(409, "The selected grade population does not match its immutable grade summary.");
    }
    if (gradeRows.length > MAX_EXPORT_CANDIDATES) return jsonError(413, "This grade exceeds the current export limit.");
    const candidates: ReportExportCandidate[] = gradeRows.map((row) => {
      const result = asRecord(row.resultSnapshot);
      const learningAreas = Array.isArray(result.learningAreas) ? result.learningAreas.map((value) => {
        const area = asRecord(value);
        return {
          id: String(area.id ?? ""),
          code: String(area.code ?? ""),
          name: String(area.name ?? ""),
          required: area.required === true,
          markState: String(area.markState ?? "MISSING"),
          numericMark: typeof area.numericMark === "string" ? area.numericMark : null
        };
      }) : [];
      return {
        candidateNumber: typeof result.candidateNumber === "string" ? result.candidateNumber : null,
        learnerName: String(result.learnerName ?? "Unknown candidate"),
        schoolName: String(result.schoolName ?? "Unknown school"),
        gradeLabel,
        total: typeof result.total === "string" ? result.total : null,
        partialRecordedTotal: typeof result.partialRecordedTotal === "string" ? result.partialRecordedTotal : null,
        average: calculateCandidateAverage(learningAreas),
        completenessState: String(result.completenessState ?? "INCOMPLETE"),
        rank: typeof result.rank === "number" ? result.rank : null,
        learningAreas
      };
    });
    const aggregates: ReportExportAggregate[] = run.snapshot.aggregates
      .filter((item) => asRecord(item.groupingKey).gradeId === gradeId)
      .map((item) => ({
        groupingKey: asRecord(item.groupingKey),
        measureCode: item.measureCode,
        denominator: item.denominator,
        value: item.value?.toString() ?? null
      }));
    const narrative = await prisma.reportNarrativeRevision.findFirst({
      where: { reportRunId: run.id },
      orderBy: { version: "desc" },
      select: { content: true }
    });
    const exportInput = {
      title: run.assessment.title,
      periodLabel: run.assessment.periodLabel,
      gradeLabel,
      snapshotHash: verifiedHash,
      generatedAt: new Date(),
      narrative: narrative?.content ?? "",
      candidates,
      aggregates
    };
    const bytes = format === "pdf" ? buildReportPdf(exportInput) : format === "xlsx" ? buildReportWorkbook(exportInput) : buildReportWordDocument(exportInput);
    const exportBuffer = new ArrayBuffer(bytes.byteLength);
    new Uint8Array(exportBuffer).set(bytes);
    const digest = await crypto.subtle.digest("SHA-256", exportBuffer);
    const artifactHash = sha256Hex(digest);
    const safeTitle = (run.assessment.title + "-" + gradeLabel).normalize("NFKD").replace(/[^a-z0-9]+/gi, "-").replace(/^-|-$/g, "").slice(0, 80) || "assessment";
    const extension = format === "pdf" ? "pdf" : format === "xlsx" ? "xlsx" : "docx";
    const contentType = format === "pdf" ? "application/pdf" : format === "xlsx" ? "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" : "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
    const gradeSlug = gradeLabel.normalize("NFKD").replace(/[^a-z0-9]+/gi, "-").replace(/^-|-$/g, "").toLowerCase().slice(0, 32) || "grade";
    const storageKey = `${councilId}/${assessmentId}/${run.id}/${gradeSlug}/${crypto.randomUUID()}.${extension}`;
    const storage = createSupabaseAdminClient();
    const uploaded = await storage.storage.from("council-report-artifacts").upload(storageKey, exportBuffer, { contentType, cacheControl: "31536000", upsert: false });
    if (uploaded.error) throw new Error("Report artifact storage upload failed.");
    try {
      await prisma.$transaction(async (tx) => {
        await tx.reportArtifact.create({ data: { reportRunId: run.id, format, storageKey, sha256: artifactHash } });
        await tx.auditEvent.create({
          data: {
            actorUserId: profile.id, scopeType: "COUNCIL", scopeId: councilId,
            action: "COUNCIL_REPORT_EXPORTED", resourceType: "REPORT_RUN", resourceId: run.id,
            reason: "Generated and persisted an approved, hash-verified report artifact for one grade only.",
            afterRef: { reportRunId: run.id, format, gradeId, gradeLabel, snapshotHash: verifiedHash, artifactSha256: artifactHash, candidateCount: candidates.length, storageKey }
          }
        });
      });
    } catch (error) {
      await storage.storage.from("council-report-artifacts").remove([storageKey]);
      throw error;
    }
    return new Response(exportBuffer, {
      status: 200,
      headers: {
        "Content-Type": contentType,
        "Content-Disposition": `attachment; filename="${safeTitle}-${run.id.slice(0, 8)}.${extension}"`,
        "Content-Length": String(bytes.byteLength),
        "Cache-Control": "private, no-store",
        "X-Report-Snapshot-SHA256": verifiedHash,
        "X-Report-Grade": gradeLabel,
        "X-Report-Artifact-SHA256": artifactHash
      }
    });
  } catch (error) {
    console.error("Council report export failed", { name: error instanceof Error ? error.name : "UnknownError" });
    return jsonError(503, "The report export is temporarily unavailable.");
  } finally {
    await prisma.$disconnect().catch(() => undefined);
  }
}
