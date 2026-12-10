import type { Metadata } from "next";
import Link from "next/link";
import { SetPasswordForm } from "./SetPasswordForm";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Set password" };

type Props = {
  searchParams: Promise<{ error?: string; invitation_id?: string }>;
};

export default async function ResetPasswordPage({ searchParams }: Props) {
  const [query, supabase] = await Promise.all([
    searchParams,
    createSupabaseServerClient().catch(() => null)
  ]);
  const user = supabase
    ? await supabase.auth.getUser().then(({ data, error }) => error ? null : data.user).catch(() => null)
    : null;
  const isAuthenticated = Boolean(user?.email && user.email_confirmed_at);

  return (
    <main className="auth-shell">
      <header className="topbar">
        <Link className="wordmark" href="/">SOFTFLIX</Link>
        <span className="product-label">Assessment Platform</span>
      </header>
      <SetPasswordForm isAuthenticated={isAuthenticated} error={query.error} invitationId={query.invitation_id} />
      <footer className="page-footer">
        <span>Softflix Assessment Platform</span>
        <span>Secure account setup</span>
      </footer>
    </main>
  );
}
