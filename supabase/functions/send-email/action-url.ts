const PROJECT_REF = "riairnyburqtgiyowubm";

function safeNextPath(value: string | null): string {
  if (!value || !value.startsWith("/") || value.startsWith("//") || value.includes(String.fromCharCode(92))) {
    return "/reset-password";
  }
  return value;
}

export function actionUrl(
  tokenHash: string,
  actionType: string,
  redirectTo?: string,
  siteUrl?: string,
): string {
  if (actionType === "invite" || actionType === "recovery") {
    // A GET must not consume the one-time token: email security scanners can
    // open invitation and password-recovery links automatically. The recipient
    // explicitly continues on the server-rendered page, then a Server Action
    // verifies the token and writes the session into Supabase SSR cookies.
    const target = new URL(redirectTo || siteUrl || "https://school.poptramark.workers.dev");
    if (target.protocol !== "https:" && target.hostname !== "localhost" && target.hostname !== "127.0.0.1") {
      throw new Error("Invitation redirect must use HTTPS");
    }
    const invitationPage = new URL("/auth/accept-invite", target.origin);
    invitationPage.searchParams.set("token_hash", tokenHash);
    invitationPage.searchParams.set("type", actionType);
    invitationPage.searchParams.set("next", safeNextPath(target.searchParams.get("next")));
    const invitationId = target.searchParams.get("invitation_id");
    if (invitationId && /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(invitationId)) {
      invitationPage.searchParams.set("invitation_id", invitationId);
    }
    return invitationPage.toString();
  }

  const url = new URL(`https://${PROJECT_REF}.supabase.co/auth/v1/verify`);
  url.searchParams.set("token", tokenHash);
  url.searchParams.set("type", actionType);
  const destination = redirectTo || siteUrl || "https://school.poptramark.workers.dev";
  url.searchParams.set("redirect_to", destination);
  return url.toString();
}
