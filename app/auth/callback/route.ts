import { NextResponse } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase/server";

function safeNextPath(value: string | null): string {
  if (!value || !value.startsWith("/") || value.startsWith("//") || value.includes("\\")) return "/workspace";
  return value;
}

export async function GET(request: Request) {
  const requestUrl = new URL(request.url);
  const code = requestUrl.searchParams.get("code");
  const tokenHash = requestUrl.searchParams.get("token_hash");
  const otpType = requestUrl.searchParams.get("type");
  const next = safeNextPath(requestUrl.searchParams.get("next"));

  if (!code && !tokenHash) {
    return NextResponse.redirect(new URL("/login?error=missing_auth_code", requestUrl.origin));
  }

  const supabase = await createSupabaseServerClient();
  let error: { message: string } | null = null;

  if (code) {
    ({ error } = await supabase.auth.exchangeCodeForSession(code));
  } else {
    switch (otpType) {
      case "invite":
        ({ error } = await supabase.auth.verifyOtp({ token_hash: tokenHash!, type: "invite" }));
        break;
      case "recovery":
        ({ error } = await supabase.auth.verifyOtp({ token_hash: tokenHash!, type: "recovery" }));
        break;
      case "magiclink":
        ({ error } = await supabase.auth.verifyOtp({ token_hash: tokenHash!, type: "magiclink" }));
        break;
      case "signup":
        ({ error } = await supabase.auth.verifyOtp({ token_hash: tokenHash!, type: "signup" }));
        break;
      default:
        return NextResponse.redirect(new URL("/login?error=auth_callback_failed", requestUrl.origin));
    }
  }

  if (error) return NextResponse.redirect(new URL("/login?error=auth_callback_failed", requestUrl.origin));
  return NextResponse.redirect(new URL(next, requestUrl.origin));
}
