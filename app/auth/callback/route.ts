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
      await acceptPendingIdentityInvitation(user.id, user.email);
    } catch {
      return NextResponse.redirect(new URL("/workspace?error=identity_activation_failed", requestUrl.origin));
    }
  }

  return NextResponse.redirect(new URL(next, requestUrl.origin));
}
