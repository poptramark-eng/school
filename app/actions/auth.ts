"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { acceptPendingIdentityInvitation } from "@/lib/auth/accept-identity-invitation";
import { getApplicationUrl } from "@/lib/app-url";

const INVITATION_ID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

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

export async function saveAccountPassword(formData: FormData): Promise<void> {
  const password = String(formData.get("password") ?? "");
  const confirmation = String(formData.get("confirmation") ?? "");
  const invitationId = String(formData.get("invitationId") ?? "").trim() || null;
  if (invitationId && !INVITATION_ID_PATTERN.test(invitationId)) {
    redirect("/reset-password?error=invalid_session");
  }
  const invitationQuery = invitationId ? "&invitation_id=" + encodeURIComponent(invitationId) : "";
  if (password.length < 12 || password.length > 1024 || password !== confirmation) {
    redirect("/reset-password?error=password_mismatch" + invitationQuery);
  }

  const supabase = await createSupabaseServerClient().catch(() => null);
  if (!supabase) redirect("/reset-password?error=invalid_session" + invitationQuery);
  const { data: { user }, error } = await supabase.auth.getUser();
  if (error || !user?.email || !user.email_confirmed_at) {
    redirect("/reset-password?error=invalid_session" + invitationQuery);
  }

  const { error: updateError } = await supabase.auth.updateUser({ password });
  if (updateError) redirect("/reset-password?error=password_update_failed" + invitationQuery);

  let activation: Awaited<ReturnType<typeof acceptPendingIdentityInvitation>>;
  try {
    activation = await acceptPendingIdentityInvitation(user.id, user.email, invitationId);
  } catch {
    redirect("/reset-password?error=activation_failed" + invitationQuery);
  }
  if (activation === "expired") redirect("/reset-password?error=invitation_expired" + invitationQuery);
  if (activation === "organisation_unavailable") redirect("/reset-password?error=organisation_unavailable" + invitationQuery);
  if (activation === "invitation_required") redirect("/reset-password?error=invitation_required");
  if (activation === "membership_unavailable" || activation === "invalid_invitation") {
    redirect("/reset-password?error=membership_unavailable" + invitationQuery);
  }
  if (activation !== "accepted" && activation !== "not_invited") {
    redirect("/reset-password?error=activation_failed" + invitationQuery);
  }
  revalidatePath("/workspace");
  redirect("/workspace");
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


function safeInvitationNextPath(value: string): string {
  if (!value || !value.startsWith("/") || value.startsWith("//") || value.includes(String.fromCharCode(92))) {
    return "/reset-password";
  }
  return value;
}

export async function acceptInvitationToken(formData: FormData): Promise<void> {
  const tokenHash = String(formData.get("tokenHash") ?? "").trim();
  const rawType = String(formData.get("type") ?? "invite");
  const tokenType = rawType === "recovery" ? "recovery" : rawType === "invite" ? "invite" : null;
  const next = safeInvitationNextPath(String(formData.get("next") ?? ""));
  const invitationId = String(formData.get("invitationId") ?? "").trim() || null;
  if ((invitationId && !INVITATION_ID_PATTERN.test(invitationId)) ||
      !tokenType || tokenHash.length < 16 || tokenHash.length > 512 || !/^[A-Za-z0-9_-]+$/.test(tokenHash)) {
    redirect("/auth/accept-invite?error=invalid_invitation");
  }

  const retry = new URLSearchParams({
    error: "verification_unavailable",
    token_hash: tokenHash,
    type: tokenType,
    next,
    ...(invitationId ? { invitation_id: invitationId } : {})
  });
  const supabase = await createSupabaseServerClient().catch(() => null);
  if (!supabase) redirect("/auth/accept-invite?" + retry.toString());

  const verification = await supabase.auth.verifyOtp({
    token_hash: tokenHash,
    type: tokenType
  }).catch(() => null);
  if (!verification) redirect("/auth/accept-invite?" + retry.toString());

  if (verification.error || !verification.data.session || !verification.data.user?.email_confirmed_at) {
    redirect("/auth/accept-invite?error=invalid_invitation");
  }

  const destination = new URL(next, "https://softflix.invalid");
  if (invitationId) destination.searchParams.set("invitation_id", invitationId);
  redirect(destination.pathname + destination.search + destination.hash);
}
