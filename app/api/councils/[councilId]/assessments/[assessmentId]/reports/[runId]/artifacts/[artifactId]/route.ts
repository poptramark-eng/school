import { createApplicationPrisma } from "@/lib/db/prisma";
import { hasPermission, resolveAccessContext } from "@/lib/authz/access";
import { findAccessProfile, toAccessUser } from "@/lib/authz/repository";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function jsonError(status: number, message: string) {
  return Response.json({ error: message }, { status, headers: { "Cache-Control": "private, no-store" } });
}

function sha256Hex(value: ArrayBuffer): string {
  return [...new Uint8Array(value)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ councilId: string; assessmentId: string; runId: string; artifactId: string }> }
) {
  const { councilId, assessmentId, runId, artifactId } = await params;
  if (![councilId, assessmentId, runId, artifactId].every((value) => UUID_PATTERN.test(value))) return jsonError(404, "Report artifact not found.");

  let authUserId: string | null = null;
  try {
    const supabase = await createSupabaseServerClient();
    const result = await supabase.auth.getUser();
    if (!result.error && result.data.user) authUserId = result.data.user.id;
  } catch {
    authUserId = null;
  }
  if (!authUserId) return jsonError(401, "Sign in to download this report artifact.");

  const prisma = createApplicationPrisma();
  try {
    const profile = await findAccessProfile(prisma, authUserId);
    if (!profile || profile.status !== "ACTIVE") return jsonError(404, "Report artifact not found.");
    const context = resolveAccessContext(toAccessUser(profile), { type: "COUNCIL", councilId });
    if (!context || ![
      hasPermission(context, "council.reports.consolidate"),
      hasPermission(context, "council.reports.approve"),
      hasPermission(context, "council.reports.publish")
    ].some(Boolean)) return jsonError(404, "Report artifact not found.");

    const artifact = await prisma.reportArtifact.findFirst({
      where: {
        id: artifactId,
        reportRunId: runId,
        reportRun: {
          is: {
            assessmentId,
            status: { in: ["APPROVED", "PUBLISHED"] },
            definition: { is: { reportType: "COUNCIL_CONSOLIDATION" } },
            assessment: { is: { id: assessmentId, councilId, council: { is: { status: "ACTIVE" } } } }
          }
        }
      },
      select: {
        format: true,
        storageKey: true,
        sha256: true,
        reportRun: { select: { assessment: { select: { title: true } } } }
      }
    });
    if (!artifact) return jsonError(404, "Report artifact not found.");

    const storage = createSupabaseAdminClient();
    const downloaded = await storage.storage.from("council-report-artifacts").download(artifact.storageKey);
    if (downloaded.error || !downloaded.data) return jsonError(503, "The saved report artifact is temporarily unavailable.");
    const bytes = await downloaded.data.arrayBuffer();
    const digest = await crypto.subtle.digest("SHA-256", bytes);
    if (sha256Hex(digest) !== artifact.sha256) return jsonError(409, "The saved report artifact failed its integrity check.");

    const extension = artifact.format === "pdf" ? "pdf" : artifact.format === "xlsx" ? "xlsx" : artifact.format === "docx" ? "docx" : null;
    if (!extension) return jsonError(409, "The saved report format is not supported.");
    const contentType = artifact.format === "pdf" ? "application/pdf" : artifact.format === "xlsx"
      ? "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
      : "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
    const safeTitle = artifact.reportRun.assessment.title.normalize("NFKD").replace(/[^a-z0-9]+/gi, "-").replace(/^-|-$/g, "").slice(0, 60) || "assessment";
    const storedScope = artifact.storageKey.split("/")[3] ?? "";
    const gradeScope = storedScope && !UUID_PATTERN.test(storedScope) ? "-" + storedScope : "";
    return new Response(bytes, {
      status: 200,
      headers: {
        "Content-Type": contentType,
        "Content-Disposition": `attachment; filename="${safeTitle}${gradeScope}-${runId.slice(0, 8)}.${extension}"`,
        "Content-Length": String(bytes.byteLength),
        "Cache-Control": "private, no-store",
        "X-Report-Artifact-SHA256": artifact.sha256
      }
    });
  } catch (error) {
    console.error("Council report artifact download failed", { name: error instanceof Error ? error.name : "UnknownError" });
    return jsonError(503, "The saved report artifact is temporarily unavailable.");
  } finally {
    await prisma.$disconnect().catch(() => undefined);
  }
}
