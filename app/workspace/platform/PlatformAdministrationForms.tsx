"use client";

import { useState, useTransition, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { useUnsavedChangesGuard } from "@/lib/client/use-unsaved-changes-guard";
import { createCouncil } from "@/app/actions/platform-organisations";
import { affiliateSchoolToCouncil } from "@/app/actions/platform-organisations";
import { inviteCouncilAdministrator, inviteSchoolAdministrator } from "@/app/actions/platform-invitations";

type OrganisationOption = { id: string; name: string; officialCode?: string | null };
type Props = { councils: OrganisationOption[]; schools: OrganisationOption[] };

const messages: Record<string, string> = {
  invalid_council: "Enter a council name containing at least three characters.",
  council_exists: "A council with that name already exists.",
  council_create_failed: "The council could not be created. Your entry is still available; try again.",
  invalid_affiliation: "Select a valid council and school.",
  organisation_unavailable: "The selected council or school is no longer active. Refresh and try again.",
  affiliation_exists: "This school is already linked to that council.",
  affiliation_failed: "The school could not be linked. Your selections have been retained.",
  invalid_invitation: "Check the organisation, name, email address and reason for this invitation.",
  role_unavailable: "The administrator role has not been configured. Contact platform support.",
  ambiguous_profile: "More than one account uses this email address. Ask platform support to resolve the duplicate identities.",
  profile_inactive: "This account is inactive and cannot receive an administrator role.",
  membership_not_active: "This person already has a non-active membership in this organisation. Ask platform support to review it.",
  ambiguous_membership: "Multiple memberships exist for this person in this organisation. Ask platform support to resolve the duplicate records.",
  already_provisioned: "This person already has the selected administrator role.",
  already_invited: "A pending invitation already exists. Submit again only after it expires or use the existing invitation.",
  email_rate_limited: "The email service has reached its sending limit. Wait before trying again.",
  invitation_identity_mismatch: "The identity provider returned a different account for this email. No membership was changed.",
  reissue_failed: "A replacement account setup email could not be accepted. The pending invitation was not reactivated.",
  invite_failed: "The administrator invitation could not be completed. No organisation access was granted. Your entries have been retained.",
  forbidden: "Your platform administration permission is no longer active."
};

export function PlatformAdministrationForms({ councils, schools }: Props) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [councilName, setCouncilName] = useState("");
  const [councilId, setCouncilId] = useState("");
  const [schoolId, setSchoolId] = useState("");
  const [councilInvite, setCouncilInvite] = useState({ organisationId: "", displayName: "", email: "", reason: "" });
  const [schoolInvite, setSchoolInvite] = useState({ organisationId: "", displayName: "", email: "", reason: "" });
  const [feedback, setFeedback] = useState<Record<string, { kind: "error" | "success"; text: string }>>({});

  const dirty = {
    council: councilName.trim().length > 0,
    affiliation: Boolean(councilId || schoolId),
    councilInvite: Object.values(councilInvite).some((value) => value.trim().length > 0),
    schoolInvite: Object.values(schoolInvite).some((value) => value.trim().length > 0)
  };
  const hasDirty = Object.values(dirty).some(Boolean);
  useUnsavedChangesGuard(hasDirty, false, { guardOtherFormSubmissions: true, ignoreFormSelector: "form.platform-recoverable-form", message: "You have unsaved changes. Continue and discard them?" });


  function clearFeedback(key: string) { setFeedback((current) => { const next = { ...current }; delete next[key]; return next; }); }

  function show(key: string, kind: "error" | "success", text: string) {
    setFeedback((current) => ({ ...current, [key]: { kind, text } }));
  }

  function submitCouncil(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    startTransition(async () => {
      const result = await createCouncil(new FormData(form));
      if (!result.ok) { show("council", "error", messages[result.code] ?? "The council could not be created."); return; }
      form.reset();
      setCouncilName("");
      show("council", "success", "Council created. You can now link schools and appoint its administrator.");
      router.refresh();
    });
  }

  function submitAffiliation(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    startTransition(async () => {
      const result = await affiliateSchoolToCouncil(new FormData(form));
      if (!result.ok) { show("affiliation", "error", messages[result.code] ?? "The school could not be linked."); return; }
      form.reset();
      setCouncilId("");
      setSchoolId("");
      show("affiliation", "success", "School linked to the council.");
      router.refresh();
    });
  }

  function submitInvite(event: FormEvent<HTMLFormElement>, scope: "council" | "school") {
    event.preventDefault();
    const form = event.currentTarget;
    startTransition(async () => {
      const result = scope === "council"
        ? await inviteCouncilAdministrator(new FormData(form))
        : await inviteSchoolAdministrator(new FormData(form));
      if (!result.ok) { show(scope + "Invite", "error", messages[result.code] ?? "The administrator invitation could not be completed."); return; }
      form.reset();
      if (scope === "council") setCouncilInvite({ organisationId: "", displayName: "", email: "", reason: "" });
      else setSchoolInvite({ organisationId: "", displayName: "", email: "", reason: "" });
      show(scope + "Invite", "success", result.message === "administrator_assigned"
        ? "Existing account assigned. Access is available on the next sign-in."
        : result.message === "invitation_reissued"
          ? "A fresh setup link has been requested for the existing invitation. The membership remains inactive until the invitee verifies the account."
          : "The email service accepted the invitation request. This does not confirm delivery to the recipient's inbox.");
      router.refresh();
    });
  }

  const status = (key: string) => feedback[key] ? <p className={feedback[key].kind === "error" ? "form-alert" : "form-notice"} role={feedback[key].kind === "error" ? "alert" : "status"}>{feedback[key].text}</p> : null;

  return <>
    <section className="workspace-section" aria-labelledby="council-create-title">
      <div className="section-heading"><h2 id="council-create-title">Create a council</h2><p>Start a new council workspace</p></div>
      {status("council")}
      <form className="admin-form platform-recoverable-form" onSubmit={submitCouncil} onChange={() => clearFeedback("council")}>
        <label htmlFor="newCouncilName">Council name</label>
        <input id="newCouncilName" name="name" disabled={pending} required minLength={3} maxLength={160} placeholder="e.g. Navakholo Exam Council" value={councilName} onChange={(event) => setCouncilName(event.target.value)} />
        <button className="primary-button" type="submit" disabled={pending}>Create council</button>
      </form>
    </section>

    <section className="workspace-section workspace-section--spaced" aria-labelledby="affiliation-title">
      <div className="section-heading"><h2 id="affiliation-title">Link a school to a council</h2><p>Schools may belong to multiple councils</p></div>
      {status("affiliation")}
      {councils.length && schools.length ? (
        <form className="admin-form platform-recoverable-form" onSubmit={submitAffiliation} onChange={() => clearFeedback("affiliation")}>
          <label htmlFor="affiliationCouncilId">Council</label>
          <select id="affiliationCouncilId" name="councilId" disabled={pending} required value={councilId} onChange={(event) => setCouncilId(event.target.value)}><option value="">Select a council</option>{councils.map((council) => <option key={council.id} value={council.id}>{council.name}</option>)}</select>
          <label htmlFor="affiliationSchoolId">School</label>
          <select id="affiliationSchoolId" name="schoolId" disabled={pending} required value={schoolId} onChange={(event) => setSchoolId(event.target.value)}><option value="">Select a school</option>{schools.map((school) => <option key={school.id} value={school.id}>{school.name}{school.officialCode ? " · " + school.officialCode : ""}</option>)}</select>
          <button className="primary-button" type="submit" disabled={pending}>Link school to council</button>
        </form>
      ) : <p className="empty-state">Create a council and approve a school before linking them.</p>}
    </section>

    <section className="workspace-section workspace-section--spaced" aria-labelledby="invitation-title">
      <div className="section-heading"><h2 id="invitation-title">Assign or invite administrators</h2><p>Email-based access · no Supabase UUID required</p></div>
      <p className="form-help">Enter the person&apos;s name and email address. Existing active accounts are assigned immediately. New people receive an invitation email. For an existing pending, expired or revoked invitation, submit the same organisation and email to request a fresh setup link; access remains inactive until the invitee verifies the account.</p>
      <div className="admin-form-grid">
        <div>
          <h3>Council administrator</h3>
          {status("councilInvite")}
          {councils.length > 0 ? (
            <form className="admin-form platform-recoverable-form" onSubmit={(event) => submitInvite(event, "council")} onChange={() => clearFeedback("councilInvite")}>
              <label htmlFor="councilInviteOrganisationId">Council</label>
              <select id="councilInviteOrganisationId" name="organisationId" disabled={pending} required value={councilInvite.organisationId} onChange={(event) => setCouncilInvite((value) => ({ ...value, organisationId: event.target.value }))}><option value="">Select an active council</option>{councils.map((council) => <option key={council.id} value={council.id}>{council.name}</option>)}</select>
              <label htmlFor="councilInviteName">Full name</label>
              <input id="councilInviteName" name="displayName" disabled={pending} required minLength={2} maxLength={120} autoComplete="name" value={councilInvite.displayName} onChange={(event) => setCouncilInvite((value) => ({ ...value, displayName: event.target.value }))} />
              <label htmlFor="councilInviteEmail">Email address</label>
              <input id="councilInviteEmail" name="email" type="email" disabled={pending} required maxLength={254} autoComplete="email" value={councilInvite.email} onChange={(event) => setCouncilInvite((value) => ({ ...value, email: event.target.value }))} />
              <label htmlFor="councilInviteReason">Invitation reason</label>
              <textarea id="councilInviteReason" name="reason" disabled={pending} required minLength={8} maxLength={500} rows={3} placeholder="Record the appointment or authority for this access." value={councilInvite.reason} onChange={(event) => setCouncilInvite((value) => ({ ...value, reason: event.target.value }))} />
              <button className="primary-button" type="submit" disabled={pending}>Assign or invite council administrator</button>
            </form>
          ) : <p className="empty-state">Create an active council before inviting its administrator.</p>}
        </div>
        <div>
          <h3>School administrator</h3>
          {status("schoolInvite")}
          {schools.length > 0 ? (
            <form className="admin-form platform-recoverable-form" onSubmit={(event) => submitInvite(event, "school")} onChange={() => clearFeedback("schoolInvite")}>
              <label htmlFor="schoolInviteOrganisationId">School</label>
              <select id="schoolInviteOrganisationId" name="organisationId" disabled={pending} required value={schoolInvite.organisationId} onChange={(event) => setSchoolInvite((value) => ({ ...value, organisationId: event.target.value }))}><option value="">Select an active school</option>{schools.map((school) => <option key={school.id} value={school.id}>{school.name}{school.officialCode ? " · " + school.officialCode : ""}</option>)}</select>
              <label htmlFor="schoolInviteName">Full name</label>
              <input id="schoolInviteName" name="displayName" disabled={pending} required minLength={2} maxLength={120} autoComplete="name" value={schoolInvite.displayName} onChange={(event) => setSchoolInvite((value) => ({ ...value, displayName: event.target.value }))} />
              <label htmlFor="schoolInviteEmail">Email address</label>
              <input id="schoolInviteEmail" name="email" type="email" disabled={pending} required maxLength={254} autoComplete="email" value={schoolInvite.email} onChange={(event) => setSchoolInvite((value) => ({ ...value, email: event.target.value }))} />
              <label htmlFor="schoolInviteReason">Invitation reason</label>
              <textarea id="schoolInviteReason" name="reason" disabled={pending} required minLength={8} maxLength={500} rows={3} placeholder="Record the appointment or authority for this access." value={schoolInvite.reason} onChange={(event) => setSchoolInvite((value) => ({ ...value, reason: event.target.value }))} />
              <button className="primary-button" type="submit" disabled={pending}>Assign or invite school administrator</button>
            </form>
          ) : <p className="empty-state">Approve a school registration before inviting its administrator.</p>}
        </div>
      </div>
    </section>
  </>;
}
