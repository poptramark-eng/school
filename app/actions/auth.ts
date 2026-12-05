"use server";

import { redirect } from "next/navigation";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export async function signIn(formData: FormData) {
  const email = String(formData.get("email") ?? "").trim().toLowerCase();
  const password = String(formData.get("password") ?? "");

  if (!email || !password || email.length > 254 || password.length > 1024) {
    redirect("/login?error=invalid_input");
  }

  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.auth.signInWithPassword({ email, password });

  if (error) {
    redirect("/login?error=sign_in_failed");
  }

  redirect("/workspace");
}

export async function signOut() {
  const supabase = await createSupabaseServerClient();
  await supabase.auth.signOut();
  redirect("/login?signed_out=1");
}


export async function completeAccountSetup(): Promise<{ ok: boolean; reason?: string }> {
  const supabase = await createSupabaseServerClient();
  const { data: { user }, error } = await supabase.auth.getUser();
  if (error || !user?.email || !user.email_confirmed_at) {
    return { ok: false, reason: "email_not_verified" };
  }

  try {
    const { acceptPendingIdentityInvitation } = await import("@/lib/auth/accept-identity-invitation");
    const result = await acceptPendingIdentityInvitation(user.id, user.email);
    if (result === "accepted" || result === "not_invited") return { ok: true };
    return { ok: false, reason: result };
  } catch {
    return { ok: false, reason: "activation_failed" };
  }
}
