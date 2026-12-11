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

    revalidatePath("/workspace/schools/" + schoolId, "layout");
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
