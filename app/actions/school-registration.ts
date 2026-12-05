"use server";

import { redirect } from "next/navigation";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { createApplicationPrisma } from "@/lib/db/prisma";
import { parseSchoolRegistrationInput } from "@/lib/schools/registration";
import { getApplicationUrl } from "@/lib/app-url";

export async function registerSchool(formData: FormData): Promise<void> {
  const parsed = parseSchoolRegistrationInput({
    schoolName: formData.get("schoolName"),
    schoolType: formData.get("schoolType"),
    officialCode: formData.get("officialCode"),
    displayName: formData.get("displayName"),
    email: formData.get("email"),
    password: formData.get("password")
  });
  if (!parsed) redirect("/register-school?error=invalid_input");

  const prisma = createApplicationPrisma();
  try {
    const role = await prisma.role.findUnique({ where: { code: "SCHOOL_ADMIN" }, select: { id: true } });
    if (!role) redirect("/register-school?error=setup_unavailable");
    if (parsed.officialCode) {
      const existing = await prisma.school.findUnique({ where: { normalizedOfficialCode: parsed.officialCode.replace(/\s+/g, "") }, select: { id: true } });
      if (existing) redirect("/register-school?error=school_code_exists");
    }
  } finally {
    await prisma.$disconnect().catch(() => undefined);
  }

  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.auth.signUp({
    email: parsed.email,
    password: parsed.password,
    options: {
      data: { display_name: parsed.displayName },
      emailRedirectTo: new URL("/auth/callback?next=/workspace", getApplicationUrl()).toString()
    }
  });
  if (error || !data.user || data.user.identities?.length === 0) {
    redirect("/register-school?error=registration_failed");
  }

  const authUserId = data.user.id;
  const db = createApplicationPrisma();
  try {
    await db.$transaction(async (tx) => {
      const role = await tx.role.findUnique({ where: { code: "SCHOOL_ADMIN" }, select: { id: true } });
      if (!role) throw new Error("school_admin_role_missing");
      const school = await tx.school.create({
        data: {
          name: parsed.schoolName,
          schoolType: parsed.schoolType,
          officialCode: parsed.officialCode,
          normalizedOfficialCode: parsed.officialCode?.replace(/\s+/g, "") ?? null,
          status: "PENDING"
        },
        select: { id: true }
      });
      const profile = await tx.appUser.create({
        data: {
          authUserId,
          displayName: parsed.displayName,
          emailSnapshot: parsed.email,
          status: "ACTIVE"
        },
        select: { id: true }
      });
      const membership = await tx.membership.create({
        data: { appUserId: profile.id, scope: "SCHOOL", schoolId: school.id, status: "INVITED" },
        select: { id: true }
      });
      await tx.membershipRole.create({
        data: { membershipId: membership.id, roleId: role.id }
      });
    }, { isolationLevel: "Serializable" });
  } catch (caught) {
    try {
      const admin = createSupabaseAdminClient();
      await admin.auth.admin.deleteUser(authUserId);
    } catch (cleanupError) {
      console.error("School registration Auth cleanup failed", {
        name: cleanupError && typeof cleanupError === "object" && "name" in cleanupError ? String(cleanupError.name) : "UnknownError"
      });
    }
    const code = caught && typeof caught === "object" ? (caught as { code?: unknown }).code : undefined;
    if (code === "P2002") redirect("/register-school?error=school_code_exists");
    console.error("School registration provisioning failed", { code: typeof code === "string" ? code : "UNKNOWN" });
    redirect("/register-school?error=registration_failed");
  } finally {
    await db.$disconnect().catch(() => undefined);
  }

  const verificationRequired = !data.session;
  await supabase.auth.signOut().catch(() => undefined);
  redirect("/register-school?submitted=1&verification=" + (verificationRequired ? "required" : "not-required"));
}
