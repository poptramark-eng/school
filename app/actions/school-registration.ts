"use server";

import { redirect } from "next/navigation";
import { registerSchoolFromForm } from "@/lib/schools/registration-service";

export async function registerSchool(formData: FormData): Promise<void> {
  const result = await registerSchoolFromForm(formData);
  if (result.kind === "error") redirect("/register-school?error=" + result.code);
  redirect("/register-school?submitted=1&verification=" + (result.verificationRequired ? "required" : "not-required"));
}
