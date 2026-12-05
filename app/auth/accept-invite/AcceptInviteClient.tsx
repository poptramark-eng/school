"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";

function safeNextPath(value: string | null): string {
  if (!value || !value.startsWith("/") || value.startsWith("//") || value.includes("\\")) return "/workspace";
  return value;
}

export function AcceptInviteClient() {
  const router = useRouter();
  const [message, setMessage] = useState("Checking your invitation link…");
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let active = true;
    async function accept() {
      const next = safeNextPath(new URLSearchParams(window.location.search).get("next"));
      const fragment = new URLSearchParams(window.location.hash.replace(/^#/, ""));
      const accessToken = fragment.get("access_token");
      const refreshToken = fragment.get("refresh_token");
      const tokenType = fragment.get("type");

      // Remove bearer credentials from browser history as soon as they have been read.
      if (window.location.hash) {
        window.history.replaceState(null, "", window.location.pathname + window.location.search);
      }

      if (!accessToken || !refreshToken || (tokenType && tokenType !== "invite")) {
        if (active) {
          setFailed(true);
          setMessage("This invitation link is invalid or has expired. Ask an administrator to send a new invitation.");
        }
        return;
      }

      const { error } = await createSupabaseBrowserClient().auth.setSession({
        access_token: accessToken,
        refresh_token: refreshToken
      });
      if (!active) return;
      if (error) {
        setFailed(true);
        setMessage("This invitation link could not be accepted. Ask an administrator to send a new invitation.");
        return;
      }
      setMessage("Invitation verified. Continue by setting your password…");
      router.replace(next);
      router.refresh();
    }
    void accept().catch(() => {
      if (active) {
        setFailed(true);
        setMessage("This invitation link could not be accepted. Ask an administrator to send a new invitation.");
      }
    });
    return () => { active = false; };
  }, [router]);

  return <p className={failed ? "form-alert" : "auth-intro"} role={failed ? "alert" : "status"}>{message}</p>;
}
