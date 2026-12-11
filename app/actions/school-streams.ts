"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { createApplicationPrisma } from "@/lib/db/prisma";
import { hasPermission, resolveAccessContext } from "@/lib/authz/access";
import { findAccessProfile, toAccessUser } from "@/lib/authz/repository";
import { parseSchoolStreamInput } from "@/lib/schools/stream-validation";

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export async function createSchoolStream(formData: FormData): Promise<void> {
  const schoolId = String(formData.get("schoolId") ?? "");
  const parsed = parseSchoolStreamInput({ code: formData.get("code"), name: formData.get("name") });
  if (!UUID_PATTERN.test(schoolId)) redirect("/workspace");
  if (!parsed) redirect("/workspace/schools/" + schoolId + "/streams?error=invalid_input");

  let authUserId: string | null = null;
  try {
    const supabase = await createSupabaseServerClient();
    const result = await supabase.auth.getUser();
    if (!result.error) authUserId = result.data.user?.id ?? null;
  } catch {
    authUserId = null;
  }
  if (!authUserId) redirect("/login");

  const prisma = createApplicationPrisma();
  try {
    const outcome = await prisma.$transaction(async (tx) => {
      const actor = await findAccessProfile(tx, authUserId!);
      if (!actor || actor.status !== "ACTIVE") return "forbidden" as const;
      const context = resolveAccessContext(toAccessUser(actor), { type: "SCHOOL", schoolId });
      if (!context || !hasPermission(context, "school.streams.manage")) return "forbidden" as const;

      const school = await tx.school.findFirst({
        where: { id: schoolId, status: "ACTIVE" },
        select: { id: true }
      });
      if (!school) return "school_unavailable" as const;

      const duplicate = await tx.schoolStream.findFirst({
        where: { schoolId, code: parsed.code },
        select: { id: true }
      });
      if (duplicate) return "stream_code_exists" as const;

      const stream = await tx.schoolStream.create({
        data: { schoolId, code: parsed.code, name: parsed.name, status: "ACTIVE" },
        select: { id: true, code: true, name: true }
      });
      await tx.auditEvent.create({
        data: {
          actorUserId: actor.id,
          scopeType: "SCHOOL",
          scopeId: schoolId,
          action: "SCHOOL_STREAM_CREATED",
          resourceType: "SCHOOL_STREAM",
          resourceId: stream.id,
          reason: "School administrator created a class stream for learner organisation and assessment candidate assignment.",
          afterRef: { schoolId, streamId: stream.id, code: stream.code, name: stream.name }
        }
      });
      return "success" as const;
    }, { isolationLevel: "Serializable" });

    revalidatePath("/workspace/schools/" + schoolId);
    revalidatePath("/workspace/schools/" + schoolId + "/streams");
    if (outcome === "success") redirect("/workspace/schools/" + schoolId + "/streams?result=created");
    redirect("/workspace/schools/" + schoolId + "/streams?error=" + outcome);
  } catch (caught) {
    if (caught && typeof caught === "object" && "digest" in caught) throw caught;
    const code = caught && typeof caught === "object" ? (caught as { code?: unknown }).code : undefined;
    console.error("School stream creation failed", { code: typeof code === "string" ? code : "UNKNOWN" });
    redirect("/workspace/schools/" + schoolId + "/streams?error=stream_create_failed");
  } finally {
    await prisma.$disconnect().catch(() => undefined);
  }
}


export async function setSchoolStreamStatus(formData: FormData): Promise<void> {
  const schoolId = String(formData.get("schoolId") ?? "");
  const streamId = String(formData.get("streamId") ?? "");
  const status = String(formData.get("status") ?? "");
  if (!UUID_PATTERN.test(schoolId) || !UUID_PATTERN.test(streamId) || !["ACTIVE", "INACTIVE"].includes(status)) {
    redirect("/workspace");
  }
  let authUserId: string | null = null;
  try {
    const supabase = await createSupabaseServerClient();
    const result = await supabase.auth.getUser();
    if (!result.error) authUserId = result.data.user?.id ?? null;
  } catch {
    authUserId = null;
  }
  if (!authUserId) redirect("/login");
  const prisma = createApplicationPrisma();
  try {
    const outcome = await prisma.$transaction(async (tx) => {
      const actor = await findAccessProfile(tx, authUserId!);
      if (!actor || actor.status !== "ACTIVE") return "forbidden" as const;
      const context = resolveAccessContext(toAccessUser(actor), { type: "SCHOOL", schoolId });
      if (!context || !hasPermission(context, "school.streams.manage")) return "forbidden" as const;
      const stream = await tx.schoolStream.findFirst({
        where: { id: streamId, schoolId },
        select: { id: true, code: true, name: true, status: true }
      });
      if (!stream) return "stream_unavailable" as const;
      if (stream.status === status) return "unchanged" as const;
      await tx.schoolStream.update({ where: { id: stream.id }, data: { status: status as "ACTIVE" | "INACTIVE" } });
      await tx.auditEvent.create({
        data: {
          actorUserId: actor.id,
          scopeType: "SCHOOL",
          scopeId: schoolId,
          action: status === "INACTIVE" ? "SCHOOL_STREAM_DEACTIVATED" : "SCHOOL_STREAM_REACTIVATED",
          resourceType: "SCHOOL_STREAM",
          resourceId: stream.id,
          reason: status === "INACTIVE"
            ? "School administrator deactivated a class stream; historical candidate and teacher-assignment references are retained."
            : "School administrator reactivated a previously deactivated class stream.",
          beforeRef: { status: stream.status, code: stream.code, name: stream.name },
          afterRef: { status, code: stream.code, name: stream.name }
        }
      });
      return "success" as const;
    }, { isolationLevel: "Serializable" });
    revalidatePath("/workspace/schools/" + schoolId);
    revalidatePath("/workspace/schools/" + schoolId + "/streams");
    revalidatePath("/workspace/schools/" + schoolId + "/teaching-assignments");
    if (outcome === "success") redirect("/workspace/schools/" + schoolId + "/streams?result=" + (status === "ACTIVE" ? "reactivated" : "deactivated"));
    if (outcome === "unchanged") redirect("/workspace/schools/" + schoolId + "/streams?result=unchanged");
    redirect("/workspace/schools/" + schoolId + "/streams?error=" + outcome);
  } catch (caught) {
    if (caught && typeof caught === "object" && "digest" in caught) throw caught;
    const code = caught && typeof caught === "object" ? (caught as { code?: unknown }).code : undefined;
    console.error("School stream status update failed", { code: typeof code === "string" ? code : "UNKNOWN" });
    redirect("/workspace/schools/" + schoolId + "/streams?error=stream_update_failed");
  } finally {
    await prisma.$disconnect().catch(() => undefined);
  }
}
