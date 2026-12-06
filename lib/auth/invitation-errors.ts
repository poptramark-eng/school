type SupabaseInvitationError = {
  code?: unknown;
  status?: unknown;
  message?: unknown;
};

/**
 * Convert provider errors into safe, user-facing invitation outcomes.
 * Never expose raw Supabase errors or recipient details in a URL.
 */
export function getInvitationFailureCode(
  error: unknown
): "email_rate_limited" | "invite_failed" {
  if (!error || typeof error !== "object") return "invite_failed";

  const value = error as SupabaseInvitationError;
  const code = typeof value.code === "string" ? value.code : "";
  const message = typeof value.message === "string" ? value.message : "";

  if (
    value.status === 429 ||
    code === "over_email_send_rate_limit" ||
    /email.{0,30}rate limit|rate limit.{0,30}email/i.test(message)
  ) {
    return "email_rate_limited";
  }

  return "invite_failed";
}
