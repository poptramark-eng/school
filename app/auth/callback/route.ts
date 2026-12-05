import { NextResponse } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { acceptPendingIdentityInvitation } from "@/lib/auth/accept-identity-invitation";

function safeNextPath(value: string | null): string {
  if (!value || !value.startsWith("/") || value.startsWith("//") || value.includes("\\")) return "/workspace";
  return value;
}

export async function GET(request: Request) {
  const requestUrl = new URL(request.url);
  const code = requestUrl.searchParams.get("code");
  const next = safeNextPath(requestUrl.searchParams.get("next"));
  if (!code) return NextResponse.redirect(new URL("/login?error=missing_auth_code", requestUrl.origin));

  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.auth.exchangeCodeForSession(code);
  if (error) return NextResponse.redirect(new URL("/login?error=auth_callback_failed", requestUrl.origin));

  const { data: { user } } = await supabase.auth.getUser();
  if (user?.email && user.email_confirmed_at) {
    try {
      const invitationResult = await acceptPendingIdentityInvitation(user.id, user.email);
      if (invitationResult === "expired") {
        return NextResponse.redirect(new URL("/login?error=invitation_expired", requestUrl.origin));
      }
      if (invitationResult === "membership_unavailable" || invitationResult === "organisation_unavailable" || invitationResult === "invalid_invitation") {
        return NextResponse.redirect(new URL("/workspace?error=invitation_unavailable", requestUrl.origin));
      }
    } catch {
      return NextResponse.redirect(new URL("/workspace?error=identity_activation_failed", requestUrl.origin));
    }
  }

  return NextResponse.redirect(new URL(next, requestUrl.origin));
}
