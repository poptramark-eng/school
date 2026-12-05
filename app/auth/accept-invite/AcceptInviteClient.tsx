"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";

function safeNextPath(value: string | null): string {
  if (!value || !value.startsWith("/") || value.startsWith("//") || value.includes(String.fromCharCode(92))) return "/workspace";
  return value;
}

export function AcceptInviteClient() {
  const router = useRouter();
  const [message, setMessage] = useState("Checking your invitation link…");
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let active = true;
    const supabase = createSupabaseBrowserClient();

    async function accept() {
      const params = new URLSearchParams(window.location.search);
      const next = safeNextPath(params.get("next"));
      const authError = params.get("error_description") || params.get("error");
      if (authError) {
        throw new Error("This invitation link is invalid or has expired.");
      }

      // The Supabase browser client may consume an implicit-flow URL fragment
      // during its own initialization and remove it from the address bar.
      // Check for that established session before trying to parse the fragment.
      const { data: existing, error: sessionError } = await supabase.auth.getSession();
      if (sessionError) throw sessionError;
      if (existing.session?.user) {
        if (!active) return;
        setMessage("Invitation verified. Continue by setting your password…");
        router.replace(next);
        router.refresh();
        return;
      }

      const fragment = new URLSearchParams(window.location.hash.replace(/^#/, ""));
      const accessToken = fragment.get("access_token");
      const refreshToken = fragment.get("refresh_token");
      const tokenType = fragment.get("type");

      // Remove bearer credentials from browser history as soon as they have been read.
      if (window.location.hash) {
        window.history.replaceState(null, "", window.location.pathname + window.location.search);
      }

      if (!accessToken || !refreshToken || (tokenType && tokenType !== "invite")) {
        throw new Error("This invitation link is invalid or has expired. Ask an administrator to send a new invitation.");
      }

      const { error } = await supabase.auth.setSession({
        access_token: accessToken,
        refresh_token: refreshToken
      });
      if (error) throw error;
      if (!active) return;
      setMessage("Invitation verified. Continue by setting your password…");
      router.replace(next);
      router.refresh();
    }

    void accept().catch(() => {
      if (!active) return;
      setFailed(true);
      setMessage("We couldn't verify this invitation. The link may have expired, already been used, or your browser couldn't complete secure sign-in. Ask an administrator to send a new invitation, then open it in the same browser.");
    });

    return () => { active = false; };
  }, [router]);

  return <p className={failed ? "form-alert" : "auth-intro"} role={failed ? "alert" : "status"}>{message}</p>;
}
