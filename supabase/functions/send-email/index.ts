import { Webhook } from "https://esm.sh/standardwebhooks@1.0.0";

const PROJECT_REF = "riairnyburqtgiyowubm";
const SENDERKIT_ENDPOINT = "https://api.senderkit.com/v1/send";

type AuthUser = {
  id?: string;
  email?: string;
  new_email?: string;
  user_metadata?: Record<string, unknown>;
};

type EmailData = {
  token?: string;
  token_hash?: string;
  token_new?: string;
  token_hash_new?: string;
  redirect_to?: string;
  site_url?: string;
  email_action_type?: string;
};

function json(body: unknown, status = 200, extraHeaders: Record<string, string> = {}) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json", ...extraHeaders },
  });
}

function displayName(user: AuthUser): string {
  const metadata = user.user_metadata ?? {};
  const value = metadata.full_name ?? metadata.name ?? metadata.display_name;
  if (typeof value === "string" && value.trim()) return value.trim();
  return (user.email ?? "there").split("@")[0];
}


function metadataLabel(metadata: Record<string, unknown>, keys: string[], fallback: string): string {
  for (const key of keys) {
    const value = metadata[key];
    if (typeof value !== "string") continue;
    const cleaned = value.replace(/[\u0000-\u001f\u007f]/g, " ").replace(/\s+/g, " ").trim().slice(0, 120);
    if (cleaned) return cleaned;
  }
  return fallback;
}

function invitationDetails(user: AuthUser): { organisationName: string; roleName: string } {
  const metadata = user.user_metadata ?? {};
  return {
    organisationName: metadataLabel(metadata, ["organisation_name", "organization_name", "organisationName", "organizationName"], "your organisation"),
    roleName: metadataLabel(metadata, ["role_name", "roleName"], "invited member"),
  };
}

function safeNextPath(value: string | null): string {
  if (!value || !value.startsWith("/") || value.startsWith("//") || value.includes(String.fromCharCode(92))) {
    return "/reset-password";
  }
  return value;
}

function actionUrl(
  tokenHash: string,
  actionType: string,
  redirectTo?: string,
  siteUrl?: string,
) {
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

async function sendTemplate(
  apiKey: string,
  template: string,
  to: string,
  vars: Record<string, unknown>,
  idempotencyKey: string,
) {
  const response = await fetch(SENDERKIT_ENDPOINT, {
    method: "POST",
    headers: {
      "authorization": `Bearer ${apiKey}`,
      "content-type": "application/json",
      "idempotency-key": idempotencyKey,
    },
    body: JSON.stringify({ template, to, channel: "email", vars }),
    signal: AbortSignal.timeout(3500),
  });

  if (!response.ok) {
    const retryable = response.status === 429 || response.status >= 500;
    const retryAfter = response.headers.get("retry-after") || "2";
    throw Object.assign(new Error("SenderKit rejected the authentication email request"), {
      status: response.status,
      retryable,
      retryAfter,
    });
  }
}

Deno.serve(async (req: Request) => {
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);

  const hookSecret = Deno.env.get("SEND_EMAIL_HOOK_SECRET");
  const apiKey = Deno.env.get("SENDERKIT_API_KEY");
  if (!hookSecret || !apiKey) return json({ error: "Email delivery is not configured" }, 503, { "retry-after": "10" });

  const rawBody = await req.text();
  let payload: { user?: AuthUser; email_data?: EmailData; email?: EmailData };

  try {
    const verifier = new Webhook(hookSecret.replace(/^v1,whsec_/, ""));
    payload = verifier.verify(rawBody, Object.fromEntries(req.headers)) as typeof payload;
  } catch {
    return json({ error: "Invalid hook signature" }, 401);
  }

  const user = payload.user;
  const email = payload.email_data ?? payload.email;
  const actionType = email?.email_action_type;
  const webhookId = req.headers.get("webhook-id");

  if (!user?.email || !email || !actionType || !webhookId) {
    return json({ error: "Invalid authentication email payload" }, 400);
  }

  const name = displayName(user);
  const redirectTo = email.redirect_to;
  const siteUrl = email.site_url;

  try {
    switch (actionType) {
      case "invite":
      case "signup":
      case "recovery":
      case "magiclink": {
        if (!email.token_hash) return json({ error: "Missing authentication token hash" }, 400);
        const templateByType: Record<string, string> = {
          invite: "auth-invite",
          signup: "auth-signup",
          recovery: "auth-recovery",
          magiclink: "auth-magiclink",
        };
        const vars: Record<string, unknown> = {
          recipient_name: name,
          action_url: actionUrl(email.token_hash, actionType, redirectTo, siteUrl),
        };
        if (actionType === "invite") {
          const invitation = invitationDetails(user);
          vars.organisation_name = invitation.organisationName;
          vars.role_name = invitation.roleName;
          vars.expiry_note = "This invitation link expires for security. If it has expired, ask your administrator to send a new invitation.";
        }
        await sendTemplate(apiKey, templateByType[actionType], user.email, vars, `supabase-auth:${webhookId}`);
        break;
      }
      case "email_change": {
        const sends: Promise<void>[] = [];
        if (email.token_hash_new && email.token && user.email) {
          sends.push(sendTemplate(apiKey, "auth-email-change", user.email, {
            recipient_name: name,
            action_url: actionUrl(email.token_hash_new, actionType, redirectTo, siteUrl),
          }, `supabase-auth:${webhookId}:current`));
        }
        if (email.token_hash && (user.new_email || user.email)) {
          const destination = user.new_email || user.email!;
          sends.push(sendTemplate(apiKey, "auth-email-change", destination, {
            recipient_name: name,
            action_url: actionUrl(email.token_hash, actionType, redirectTo, siteUrl),
          }, `supabase-auth:${webhookId}:new`));
        }
        if (sends.length === 0) return json({ error: "Missing email-change token hashes" }, 400);
        await Promise.all(sends);
        break;
      }
      case "reauthentication": {
        if (!email.token) return json({ error: "Missing reauthentication code" }, 400);
        await sendTemplate(apiKey, "auth-reauthentication", user.email, {
          recipient_name: name,
          token: email.token,
        }, `supabase-auth:${webhookId}`);
        break;
      }
      default:
        return json({ error: "Unsupported authentication email action" }, 400);
    }
  } catch (error) {
    const failure = error as { retryable?: boolean; retryAfter?: string };
    if (failure.retryable) {
      return json({ error: "Email provider temporarily unavailable" }, 503, {
        "retry-after": failure.retryAfter || "2",
      });
    }
    return json({ error: "Authentication email could not be queued" }, 502, { "retry-after": "2" });
  }

  // Supabase Auth requires a JSON Content-Type on successful Send Email Hook responses.
  // Returning an empty response without this header makes Auth reject the hook even
  // after SenderKit accepted the email, causing callers to roll back the new identity
  // and invalidating the one-time invitation link that was just delivered.
  return json({}, 200);
});
