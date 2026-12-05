import type { Metadata } from "next";
import { AcceptInviteClient } from "./AcceptInviteClient";

export const metadata: Metadata = { title: "Accept invitation" };

export default function AcceptInvitationPage() {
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
