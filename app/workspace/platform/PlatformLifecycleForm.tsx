"use client";

import { useState, useTransition, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import {
  updatePlatformAccountStatus,
  updatePlatformMembershipStatus
} from "@/app/actions/platform-account-lifecycle";

const messages: Record<string, string> = {
  unauthenticated: "Your session has expired. Sign in again.",
  forbidden: "Your platform administration permission is no longer active.",
  invalid_account_lifecycle_input: "Provide a valid account and a reason of at least eight characters.",
  offboarding_confirmation_required: "Type OFFBOARD exactly to confirm permanent offboarding.",
  invalid_membership_lifecycle_input: "Provide a valid membership and a reason of at least eight characters.",
  account_not_found: "The application profile could not be found.",
  account_identity_missing: "This application profile has no linked identity-provider account and cannot be reactivated here.",
  account_not_active: "Only an active account can be suspended. Refresh the page.",
  account_not_suspended: "Only a suspended account can be reactivated. Refresh the page.",
  account_auth_reactivation_failed: "The identity provider could not remove the sign-in ban. The application account remains suspended.",
  account_not_offboardable: "Only an active or suspended application account can be permanently offboarded.",
  last_active_platform_admin: "This is the last active platform administrator. Appoint another platform administrator before suspending or revoking this access.",
  cannot_change_own_account: "You cannot change your own application account from this workspace.",
  cannot_change_own_membership: "You cannot change your own membership from this workspace.",
  membership_not_found: "The organisation membership could not be found.",
  membership_not_active: "Only an active membership can be suspended. Refresh the page.",
  membership_not_suspended: "Only a suspended membership can be restored. Refresh the page.",
  use_invitation_management: "Pending access must be managed from the administrator invitation register.",
  last_active_organisation_admin: "This is the last active administrator for the organisation. Appoint another administrator before suspending or revoking this access.",
  membership_outside_effective_period: "This membership is outside its effective dates and cannot be restored.",
  organisation_unavailable: "The organisation is no longer active. Membership access cannot be restored.",
  membership_account_not_active: "The application account is not active. Reactivate the account before restoring this membership.",
  account_lifecycle_failed: "The account status could not be changed. Refresh and try again.",
  membership_lifecycle_failed: "The membership status could not be changed. Refresh and try again."
};

type Props =
  | { kind: "account"; appUserId: string; status: string }
  | { kind: "membership"; membershipId: string; status: string; roleCodes: string[] };

export function PlatformLifecycleForm(props: Props) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [feedback, setFeedback] = useState<{ kind: "success" | "error" | "warning"; text: string } | null>(null);

  const accountTransitions = props.kind === "account"
    ? props.status === "ACTIVE" ? ["SUSPEND", "OFFBOARD"] :
      props.status === "SUSPENDED" ? ["REACTIVATE", "OFFBOARD"] : []
    : [];
  const membershipOptions = props.kind === "membership"
    ? props.status === "ACTIVE" ? ["SUSPEND", "REVOKE"] :
      props.status === "SUSPENDED" ? ["REACTIVATE", "REVOKE"] : []
    : [];

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    if (props.kind === "account" && data.get("transition") === "OFFBOARD") {
      if (String(data.get("confirmation") ?? "").trim() !== "OFFBOARD") {
        setFeedback({ kind: "error", text: messages.offboarding_confirmation_required });
        return;
      }
      if (!window.confirm("Permanently offboard this person? All current memberships and pending invitations will be revoked. This cannot be undone from this workspace.")) return;
    }
    if (props.kind === "membership" && data.get("transition") === "REVOKE" &&
        !window.confirm("Permanently revoke this organisation membership? This cannot be restored from the platform workspace.")) return;
    startTransition(async () => {
      const result = props.kind === "account"
        ? await updatePlatformAccountStatus(data)
        : await updatePlatformMembershipStatus(data);
      if (!result.ok) {
        setFeedback({ kind: "error", text: messages[result.code] ?? "The access change could not be completed." });
        return;
      }
      setFeedback(result.warning
        ? { kind: "warning", text: result.warning }
        : { kind: "success", text: props.kind === "account"
          ? result.message === "account_suspended" ? "Application account suspended." :
          result.message === "account_offboarded" ? "Application account permanently offboarded." : "Application account reactivated."
          : result.message === "membership_suspended" ? "Membership suspended."
            : result.message === "membership_revoked" ? "Membership permanently revoked." : "Membership reactivated."
        });
      form.reset();
      router.refresh();
    });
  }

  if (props.kind === "account") {
    if (!accountTransitions.length) {
      return (
        <div className="platform-lifecycle-control">
          <span className="muted-line">No account action available</span>
          {feedback ? <p className={feedback.kind === "success" ? "form-notice" : "form-alert"} role={feedback.kind === "success" ? "status" : "alert"}>{feedback.text}</p> : null}
        </div>
      );
    }
    return (
      <div className="platform-lifecycle-control">
        <form className="inline-admin-form" onSubmit={submit}>
          <input type="hidden" name="appUserId" value={props.appUserId} />
          <label htmlFor={"account-action-" + props.appUserId}>Account action</label>
          <select key={props.status} id={"account-action-" + props.appUserId} name="transition" defaultValue={accountTransitions[0]} disabled={pending}>
            {accountTransitions.map((option) => <option key={option} value={option}>{option === "SUSPEND" ? "Suspend temporarily" : option === "REACTIVATE" ? "Restore account" : "Permanently offboard"}</option>)}
          </select>
          <label htmlFor={"account-reason-" + props.appUserId}>Reason</label>
          <input id={"account-reason-" + props.appUserId} name="reason" required minLength={8} maxLength={500} placeholder="Record the reason" disabled={pending} />
          <label htmlFor={"account-confirmation-" + props.appUserId}>Permanent offboarding confirmation (type OFFBOARD)</label>
          <input id={"account-confirmation-" + props.appUserId} name="confirmation" maxLength={20} placeholder="Only required for permanent offboarding" disabled={pending} />
          <button className="secondary-button" type="submit" disabled={pending}>{pending ? "Saving…" : "Apply account change"}</button>
        </form>
        {feedback ? <p className={feedback.kind === "success" ? "form-notice" : "form-alert"} role={feedback.kind === "success" ? "status" : "alert"}>{feedback.text}</p> : null}
      </div>
    );
  }

  if (!membershipOptions.length) {
    return (
      <div className="platform-lifecycle-control">
        <span className="muted-line">{props.status === "INVITED" ? "Pending invitation — use invitation register" : "No membership action available"}</span>
        {feedback ? <p className={feedback.kind === "success" ? "form-notice" : "form-alert"} role={feedback.kind === "success" ? "status" : "alert"}>{feedback.text}</p> : null}
      </div>
    );
  }

  return (
    <div className="platform-lifecycle-control">
      <form className="inline-admin-form" onSubmit={submit}>
        <input type="hidden" name="membershipId" value={props.membershipId} />
        <label htmlFor={"membership-action-" + props.membershipId}>Access action</label>
        <select id={"membership-action-" + props.membershipId} name="transition" disabled={pending} defaultValue={membershipOptions[0]}>
          {membershipOptions.map((option) => <option key={option} value={option}>{option === "SUSPEND" ? "Suspend temporarily" : option === "REVOKE" ? "Revoke permanently" : "Restore access"}</option>)}
        </select>
        <label htmlFor={"membership-reason-" + props.membershipId}>Reason</label>
        <input id={"membership-reason-" + props.membershipId} name="reason" required minLength={8} maxLength={500} placeholder="Record the reason" disabled={pending} />
        <button className="secondary-button" type="submit" disabled={pending}>{pending ? "Saving…" : "Apply access change"}</button>
      </form>
      {feedback ? <p className={feedback.kind === "success" ? "form-notice" : "form-alert"} role={feedback.kind === "success" ? "status" : "alert"}>{feedback.text}</p> : null}
    </div>
  );
}
