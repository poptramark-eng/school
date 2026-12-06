"use server";

import { redirect } from "next/navigation";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { acceptPendingIdentityInvitation } from "@/lib/auth/accept-identity-invitation";
import { getApplicationUrl } from "@/lib/app-url";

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

export async function requestPasswordRecovery(
  input: string
): Promise<{ ok: boolean }> {
  const email = input.trim().toLowerCase();
  if (
    email.length > 254 ||
    !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)
  ) {
    console.warn("auth.password_recovery.invalid_input");
    return { ok: false };
  }

  try {
    const supabase = await createSupabaseServerClient();
    const redirectTo = new URL(
      "/auth/callback?next=/reset-password",
      getApplicationUrl()
    ).toString();
    const { error } = await supabase.auth.resetPasswordForEmail(email, {
      redirectTo
    });

    if (error) {
      const providerError = error as { status?: unknown; code?: unknown };
      console.error("auth.password_recovery.request_failed", {
        status: typeof providerError.status === "number" ? providerError.status : null,
        code: typeof providerError.code === "string" ? providerError.code : "UNKNOWN"
      });
      return { ok: false };
    }

    console.info("auth.password_recovery.request_accepted", {
      provider: "supabase"
    });
    return { ok: true };
  } catch {
    console.error("auth.password_recovery.unexpected_failure");
    return { ok: false };
  }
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
    const result = await acceptPendingIdentityInvitation(user.id, user.email);
    if (result === "accepted" || result === "not_invited") return { ok: true };
    return { ok: false, reason: result };
  } catch {
    return { ok: false, reason: "activation_failed" };
  }
}
