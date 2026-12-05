import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { AcceptInviteClient } from "./AcceptInviteClient";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Accept invitation" };

function safeNextPath(value?: string): string {
  if (!value || !value.startsWith("/") || value.startsWith("//") || value.includes("\\\\")) return "/reset-password";
  return value;
}

export default async function AcceptInvitationPage({
  searchParams
}: {
  searchParams: Promise<{ code?: string; token_hash?: string; type?: string; next?: string }>;
}) {
  const params = await searchParams;
  const next = safeNextPath(params.next);

  // Supabase can return a PKCE authorization code or an email OTP in the
  // query string. Establish the SSR session before rendering password setup.
  // The client component remains the fallback for implicit-flow URL fragments.
  if (params.code || params.token_hash) {
    const supabase = await createSupabaseServerClient();
    const result = params.code
      ? await supabase.auth.exchangeCodeForSession(params.code)
      : params.type === "invite"
        ? await supabase.auth.verifyOtp({ token_hash: params.token_hash!, type: "invite" })
        : { error: { message: "Unsupported invitation token type" } };

    if (result.error) redirect("/login?error=invitation_link_invalid");
    redirect(next);
  }

  return (
    <main className="auth-shell">
      <section className="auth-panel" aria-labelledby="invite-title">
        <p className="eyebrow">SECURE ACCOUNT SETUP</p>
        <h1 id="invite-title">Accept your invitation</h1>
        <AcceptInviteClient />
      </section>
    </main>
  );
}
