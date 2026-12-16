import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { signOut } from "@/app/actions/auth";
import { approveSchoolRegistration } from "@/app/actions/platform-organisations";
import { revokePendingAdministratorInvitation } from "@/app/actions/platform-invitations";
import { updateSchoolCouncilAffiliation } from "@/app/actions/platform-affiliations";
import { PlatformLifecycleForm } from "./PlatformLifecycleForm";
import { getPlatformWorkspace } from "@/lib/authz/platform";
import { PlatformAdministrationForms } from "./PlatformAdministrationForms";

export const metadata: Metadata = { title: "Platform administration" };

const errorMessages: Record<string, string> = {
  invalid_input: "Check the identity UUID, name, email, council and reason. Some values are missing or invalid.",
  invalid_school_input: "Check the identity UUID, name, email, school and reason. Some values are missing or invalid.",
  school_unavailable: "The selected school is not active or could not be found.",
  school_role_missing: "The SCHOOL_ADMIN role has not been seeded. Run the approved access reference-data seed first.",
  ambiguous_school_membership: "Multiple memberships exist for this user and school. Resolve the duplicate records before proceeding.",
  school_membership_not_active: "This user already has a non-active membership in the selected school. Reactivation is not part of this workflow.",
  already_school_admin: "This user already has the School Administrator role in that school.",
  school_provisioning_failed: "School administrator provisioning failed. No success was recorded; check the application logs.",
  forbidden: "Your platform administration permission is no longer active.",
  council_unavailable: "The selected council is not active or could not be found.",
  configuration_missing: "The COUNCIL_ADMIN role has not been seeded. Run the approved access reference-data seed first.",
  profile_inactive: "This application profile is inactive and cannot receive a new administrator role.",
  membership_not_active: "This person already has a non-active membership in this organisation. Ask the platform team to review it.",
  reissue_failed: "A replacement account setup email could not be sent. The pending invitation remains inactive; try again or contact platform support.",
  invitation_identity_mismatch: "The identity provider returned a different account for this email. No membership was changed; contact platform support.",
  ambiguous_membership: "Multiple memberships exist for this person in this organisation. Ask the platform team to resolve the duplicate records.",
  already_provisioned: "This person already has the selected administrator role in this organisation.",
  provisioning_failed: "Provisioning failed. No success was recorded; check the application logs and try again.",
  invalid_council: "Enter a council name containing at least three characters.",
  council_exists: "A council with that name already exists.",
  council_create_failed: "The council could not be created.",
  invalid_school: "The selected school registration is invalid.",
  school_not_pending: "This school is no longer awaiting approval.",
  school_registration_incomplete: "The initial School Administrator membership is missing. Contact the platform team.",
  school_approval_failed: "The school could not be approved.",
  invalid_affiliation: "Select a valid council and school.",
  organisation_unavailable: "The selected council or school is not active.",
  invalid_invitation: "Check the organisation, name, email address and reason for this invitation.",
  role_unavailable: "The administrator role has not been seeded.",
  ambiguous_profile: "More than one application profile uses this email address. Ask the platform team to resolve the duplicate identities.",
  already_invited: "A pending invitation already exists for this email and organisation.",
  invite_failed: "We could not create the administrator invitation. No organisation access was granted. Check the email address and try again. If the problem continues, contact platform support.",
  email_rate_limited: "The email service has reached its sending limit, so the invitation was not sent. Please wait before trying again. If this keeps happening, contact platform support.",
  affiliation_exists: "This school is already affiliated with that council.",
  affiliation_failed: "The school could not be affiliated with the council.",
  invalid_invitation_revocation: "Provide a valid invitation and a reason of at least eight characters.",
  invitation_not_found: "The invitation could not be found.",
  invitation_not_administrator: "Only council and school administrator invitations can be managed here.",
  invitation_not_pending: "Only a pending invitation can be revoked. Refresh the invitation list.",
  invitation_state_conflict: "The invitation and membership are no longer in a consistent pending state. No change was made.",
  invitation_expired: "This invitation had already expired. Its pending membership has been marked expired.",
  invitation_revocation_failed: "The invitation could not be revoked. Refresh and try again.",
  invalid_affiliation_lifecycle: "Provide a valid affiliation and a reason of at least eight characters.",
  affiliation_not_found: "The school-council affiliation could not be found.",
  affiliation_not_active: "Only an active affiliation can be ended. Refresh the page.",
  affiliation_not_inactive: "Only an ended affiliation can be reactivated. Refresh the page.",
  affiliation_outside_effective_period: "This affiliation is outside its effective period.",
  active_assessment_participation: "This school has an invited, accepted or active participation in an assessment that is not yet published or archived. Complete or withdraw that participation before ending the affiliation.",
  organisation_unavailable: "The council and school must both be active before an affiliation can be reactivated.",
  affiliation_lifecycle_failed: "The affiliation could not be updated. Refresh and try again."
};

export default async function PlatformWorkspacePage({
  searchParams
}: { searchParams: Promise<{ error?: string; provisioned?: string; schoolProvisioned?: string; councilCreated?: string; schoolApproved?: string; affiliationCreated?: string; invitationSent?: string; invitationResent?: string; invitationRevoked?: string; administratorAssigned?: string; invitationScope?: string; userPage?: string; userSearch?: string; pendingSchoolPage?: string; pendingSchoolSearch?: string; affiliationPage?: string; affiliationSearch?: string; affiliationStatus?: string; affiliationEnded?: string; affiliationReactivated?: string; invitationPage?: string; invitationSearch?: string; invitationStatus?: string }> }) {
  const query = await searchParams;
  const result = await getPlatformWorkspace({ userPage: query.userPage, userSearch: query.userSearch, pendingSchoolPage: query.pendingSchoolPage, pendingSchoolSearch: query.pendingSchoolSearch, affiliationPage: query.affiliationPage, affiliationSearch: query.affiliationSearch, affiliationStatus: query.affiliationStatus, invitationPage: query.invitationPage, invitationSearch: query.invitationSearch, invitationStatus: query.invitationStatus });
  if (result.kind === "unauthenticated") redirect("/login");
  if (result.kind === "forbidden") notFound();

  return (
    <main className="page-shell">
      <header className="topbar">
        <Link className="wordmark" href="/" aria-label="Softflix Assessment Platform home">SOFTFLIX</Link>
        <span className="product-label">Platform administration</span>
        <form className="topbar-action" action={signOut}><button className="text-button" type="submit">Sign out</button></form>
      </header>

      {result.kind === "unavailable" ? (
        <>
          <section className="page-heading"><p className="eyebrow">PLATFORM ADMINISTRATION</p><h1>Workspace unavailable</h1><p className="intro">Platform records could not be loaded. No administration data has been displayed.</p></section>
          <section className="workspace-message workspace-message--error" role="alert"><h2>Application data unavailable</h2><p>Check the database connection and try again.</p></section>
        </>
      ) : (
        <>
          <nav className="breadcrumb" aria-label="Breadcrumb"><Link href="/workspace">Your workspaces</Link><span aria-hidden="true">/</span><span>Platform administration</span></nav>
          <section className="page-heading"><p className="eyebrow">PLATFORM ADMINISTRATION</p><h1>Platform administration</h1><p className="intro">Manage platform organisations, invite administrators and oversee scoped access. This workspace is restricted to active platform administrators.</p></section>
          {query.provisioned === "1" ? <p className="form-notice" role="status">Council administrator membership provisioned and recorded in the audit log.</p> : null}
          {query.schoolProvisioned === "1" ? <p className="form-notice" role="status">School administrator membership provisioned and recorded in the audit log.</p> : null}
          {query.councilCreated === "1" ? <p className="form-notice" role="status">Council created. You can now provision its administrator.</p> : null}
          {query.schoolApproved === "1" ? <p className="form-notice" role="status">School approved. Its initial administrator can now access the school workspace.</p> : null}
          {query.affiliationCreated === "1" ? <p className="form-notice" role="status">School affiliated with the council.</p> : null}
          {query.invitationRevoked === "1" ? <p className="form-notice" role="status">Pending invitation revoked. Its unaccepted organisation membership is also inactive.</p> : null}
          {query.affiliationEnded === "1" ? <p className="form-notice" role="status">School-council affiliation ended. Its record and historical assessment data remain available.</p> : null}
          {query.affiliationReactivated === "1" ? <p className="form-notice" role="status">School-council affiliation reactivated with a new effective start date.</p> : null}
          {query.administratorAssigned === "1" ? <p className="form-notice" role="status">The existing account was assigned the {query.invitationScope === "school" ? "School Administrator" : "Council Administrator"} role. Access is available on the next sign-in. The assignment was recorded in the audit log.</p> : null}
          {query.invitationSent === "1" ? <p className="form-notice" role="status">{query.invitationResent === "1" ? "A fresh account setup email has been sent for the existing pending " + (query.invitationScope === "school" ? "school" : "council") + " administrator account. If the previous invitation was already verified, this will be a password setup link." : query.invitationScope === "school" ? "School administrator invitation request submitted." : "Council administrator invitation request submitted."} The email service accepted the request, but this does not confirm delivery to the invitee’s inbox. The invitee must verify the address and set a password before access becomes active.</p> : null}
          {query.error && errorMessages[query.error] ? <p className="form-alert" role="alert">{errorMessages[query.error]}</p> : null}

          <section className="workspace-section workspace-section--spaced" aria-labelledby="pending-schools-title">
            <div className="section-heading"><h2 id="pending-schools-title">School registrations awaiting approval</h2><p>{result.pendingSchoolCount} pending</p></div>
            <form className="inline-admin-form" method="get" role="search" aria-label="Search pending school registrations">
              <label htmlFor="pendingSchoolSearch">Search by school, official code or administrator</label>
              <input id="pendingSchoolSearch" name="pendingSchoolSearch" maxLength={100} defaultValue={result.pendingSchoolSearch} placeholder="Enter school name, code or administrator" autoComplete="off" />
              <button className="secondary-button" type="submit">Search</button>
              {result.pendingSchoolSearch ? <Link className="text-button" href="/workspace/platform">Clear search</Link> : null}
            </form>
            <p className="field-hint">Showing {result.pendingSchoolCount === 0 ? 0 : (result.pendingSchoolPage - 1) * result.pendingSchoolPageSize + 1}–{Math.min(result.pendingSchoolPage * result.pendingSchoolPageSize, result.pendingSchoolCount)} of {result.pendingSchoolCount} pending registrations.</p>
            {result.pendingSchools.length ? (
              <div className="table-scroll"><table>
                <thead><tr><th scope="col">School</th><th scope="col">Registering administrator</th><th scope="col">Email</th><th scope="col">Type</th><th scope="col">Official code</th><th scope="col">Action</th></tr></thead>
                <tbody>{result.pendingSchools.map((school) => (
                  <tr key={school.id}>
                    <th scope="row">{school.name}</th>
                    <td>{school.administrator?.name ?? "Administrator not linked"}</td>
                    <td>{school.administrator?.email ?? "Not available"}</td>
                    <td>{school.schoolType.toLowerCase()}</td>
                    <td>{school.officialCode ?? "Not supplied"}</td>
                    <td><form action={approveSchoolRegistration}><input type="hidden" name="schoolId" value={school.id} /><button className="primary-button" type="submit">Approve school</button></form></td>
                  </tr>
                ))}</tbody>
              </table></div>
            ) : <p className="empty-state">{result.pendingSchoolSearch ? "No pending school registrations match that search." : "No school registrations are waiting for approval."}</p>}
            {result.pendingSchoolPageCount > 1 ? (
              <nav className="inline-admin-form" aria-label="Pending school registration pages">
                {result.pendingSchoolPage > 1 ? <Link className="secondary-button" href={"/workspace/platform?" + new URLSearchParams({ ...(result.pendingSchoolSearch ? { pendingSchoolSearch: result.pendingSchoolSearch } : {}), pendingSchoolPage: String(result.pendingSchoolPage - 1) }).toString()}>Previous</Link> : <span className="muted-line">Previous</span>}
                <span aria-current="page">Page {result.pendingSchoolPage} of {result.pendingSchoolPageCount}</span>
                {result.pendingSchoolPage < result.pendingSchoolPageCount ? <Link className="secondary-button" href={"/workspace/platform?" + new URLSearchParams({ ...(result.pendingSchoolSearch ? { pendingSchoolSearch: result.pendingSchoolSearch } : {}), pendingSchoolPage: String(result.pendingSchoolPage + 1) }).toString()}>Next</Link> : <span className="muted-line">Next</span>}
              </nav>
            ) : null}
          </section>

          <PlatformAdministrationForms councils={result.councils} schools={result.schools} />

          <section className="workspace-section workspace-section--spaced" aria-labelledby="active-affiliations-title">
            <div className="section-heading"><h2 id="active-affiliations-title">School-council affiliations</h2><p>{result.affiliationCount.toLocaleString("en-KE")} records</p></div>
            <form className="inline-admin-form" method="get" role="search" aria-label="Search council affiliations">
              <label htmlFor="affiliationSearch">Search by council, school or official code</label>
              <input id="affiliationSearch" name="affiliationSearch" maxLength={100} defaultValue={result.affiliationSearch} placeholder="Enter a council, school or code" autoComplete="off" />
              <label htmlFor="affiliationStatus">Status</label>
              <select id="affiliationStatus" name="affiliationStatus" defaultValue={result.affiliationStatus}>
                <option value="ALL">All statuses</option>
                <option value="ACTIVE">Active</option>
                <option value="INACTIVE">Ended</option>
                <option value="SUSPENDED">Suspended</option>
              </select>
              <button className="secondary-button" type="submit">Search</button>
              {result.affiliationSearch || result.affiliationStatus !== "ALL" ? <Link className="text-button" href="/workspace/platform">Clear search</Link> : null}
            </form>
            <p className="field-hint">Showing {result.affiliationCount === 0 ? 0 : (result.affiliationPage - 1) * result.affiliationPageSize + 1}–{Math.min(result.affiliationPage * result.affiliationPageSize, result.affiliationCount)} of {result.affiliationCount} affiliations. Effective dates are shown in East Africa Time.</p>
            {result.affiliations.length ? (
              <div className="table-scroll"><table>
                <thead><tr><th scope="col">Council</th><th scope="col">Affiliated school</th><th scope="col">Status</th><th scope="col">Effective period</th><th scope="col">Action</th></tr></thead>
                <tbody>{result.affiliations.map((item) => (
                  <tr key={item.id}>
                    <th scope="row">{item.councilName}</th>
                    <td>{item.schoolName}</td>
                    <td>{item.status === "INACTIVE" ? "Ended" : item.status.toLowerCase()}</td>
                    <td>{item.startsAt ? new Intl.DateTimeFormat("en-KE", { dateStyle: "medium", timeZone: "Africa/Nairobi" }).format(item.startsAt) : "Start not recorded"}
                      <span className="table-secondary">{item.endsAt ? "Ended " + new Intl.DateTimeFormat("en-KE", { dateStyle: "medium", timeZone: "Africa/Nairobi" }).format(item.endsAt) : "No end date"}</span>
                    </td>
                    <td>
                      {item.status === "ACTIVE" ? (
                        <form action={updateSchoolCouncilAffiliation} className="inline-admin-form">
                          <input type="hidden" name="affiliationId" value={item.id} />
                          <input type="hidden" name="transition" value="END" />
                          <label htmlFor={"affiliation-end-reason-" + item.id}>Reason for ending</label>
                          <input id={"affiliation-end-reason-" + item.id} name="reason" required minLength={8} maxLength={500} placeholder="Record the reason" />
                          <button className="secondary-button" type="submit">End affiliation</button>
                        </form>
                      ) : item.status === "INACTIVE" ? (
                        <form action={updateSchoolCouncilAffiliation} className="inline-admin-form">
                          <input type="hidden" name="affiliationId" value={item.id} />
                          <input type="hidden" name="transition" value="REACTIVATE" />
                          <label htmlFor={"affiliation-reactivate-reason-" + item.id}>Reason for reactivation</label>
                          <input id={"affiliation-reactivate-reason-" + item.id} name="reason" required minLength={8} maxLength={500} placeholder="Record the reason" />
                          <button className="secondary-button" type="submit">Reactivate affiliation</button>
                        </form>
                      ) : <span className="muted-line">No action available</span>}
                    </td>
                  </tr>
                ))}</tbody>
              </table></div>
            ) : <p className="empty-state">{result.affiliationSearch || result.affiliationStatus !== "ALL" ? "No affiliations match those filters." : "No school-council affiliations yet."}</p>}
            {result.affiliationPageCount > 1 ? (
              <nav className="inline-admin-form" aria-label="Council affiliation pages">
                {result.affiliationPage > 1 ? <Link className="secondary-button" href={"/workspace/platform?" + new URLSearchParams({ ...(result.affiliationSearch ? { affiliationSearch: result.affiliationSearch } : {}), ...(result.affiliationStatus !== "ALL" ? { affiliationStatus: result.affiliationStatus } : {}), affiliationPage: String(result.affiliationPage - 1) }).toString()}>Previous</Link> : <span className="muted-line">Previous</span>}
                <span aria-current="page">Page {result.affiliationPage} of {result.affiliationPageCount}</span>
                {result.affiliationPage < result.affiliationPageCount ? <Link className="secondary-button" href={"/workspace/platform?" + new URLSearchParams({ ...(result.affiliationSearch ? { affiliationSearch: result.affiliationSearch } : {}), ...(result.affiliationStatus !== "ALL" ? { affiliationStatus: result.affiliationStatus } : {}), affiliationPage: String(result.affiliationPage + 1) }).toString()}>Next</Link> : <span className="muted-line">Next</span>}
              </nav>
            ) : null}
          </section>

          <section className="workspace-section workspace-section--spaced" aria-labelledby="administrator-invitations-title">
            <div className="section-heading"><h2 id="administrator-invitations-title">Administrator invitations</h2><p>{result.invitationCount.toLocaleString("en-KE")} records</p></div>
            <form className="inline-admin-form" method="get" role="search" aria-label="Search administrator invitations">
              <label htmlFor="invitationSearch">Search by invitee, email or organisation</label>
              <input id="invitationSearch" name="invitationSearch" maxLength={100} defaultValue={result.invitationSearch} placeholder="Enter a name, email or organisation" autoComplete="off" />
              <label htmlFor="invitationStatus">Status</label>
              <select id="invitationStatus" name="invitationStatus" defaultValue={result.invitationStatus}>
                <option value="ALL">All statuses</option>
                <option value="PENDING">Pending</option>
                <option value="ACCEPTED">Accepted</option>
                <option value="EXPIRED">Expired</option>
                <option value="REVOKED">Revoked</option>
              </select>
              <button className="secondary-button" type="submit">Search</button>
              {result.invitationSearch || result.invitationStatus !== "ALL" ? <Link className="text-button" href="/workspace/platform">Clear search</Link> : null}
            </form>
            <p className="field-hint">Showing {result.invitationCount === 0 ? 0 : (result.invitationPage - 1) * result.invitationPageSize + 1}–{Math.min(result.invitationPage * result.invitationPageSize, result.invitationCount)} of {result.invitationCount} invitations. Times are shown in East Africa Time; expired status is determined from the stored expiry timestamp.</p>
            {result.invitations.length ? (
              <div className="table-scroll"><table>
                <thead><tr><th scope="col">Invitee</th><th scope="col">Organisation and role</th><th scope="col">Status</th><th scope="col">Sent by</th><th scope="col">Created / expiry</th><th scope="col">Action</th></tr></thead>
                <tbody>{result.invitations.map((item) => (
                  <tr key={item.id}>
                    <th scope="row">{item.displayName}<span className="table-secondary">{item.email}</span></th>
                    <td>{item.organisationName}<span className="table-secondary">{item.scope.toLowerCase()} · {item.roleCode.toLowerCase().replaceAll("_", " ")}</span></td>
                    <td>{item.status.toLowerCase()}{item.acceptedAt ? <span className="table-secondary">Accepted {new Intl.DateTimeFormat("en-KE", { dateStyle: "medium", timeStyle: "short", timeZone: "Africa/Nairobi" }).format(item.acceptedAt)}</span> : null}</td>
                    <td>{item.invitedByName}</td>
                    <td>{new Intl.DateTimeFormat("en-KE", { dateStyle: "medium", timeStyle: "short", timeZone: "Africa/Nairobi" }).format(item.createdAt)}<span className="table-secondary">Expires {new Intl.DateTimeFormat("en-KE", { dateStyle: "medium", timeStyle: "short", timeZone: "Africa/Nairobi" }).format(item.expiresAt)}</span></td>
                    <td>
                      {item.status === "PENDING" && item.membershipStatus === "INVITED" ? (
                        <form action={revokePendingAdministratorInvitation} className="inline-admin-form">
                          <input type="hidden" name="invitationId" value={item.id} />
                          <label htmlFor={"revoke-reason-" + item.id}>Reason for revocation</label>
                          <input id={"revoke-reason-" + item.id} name="reason" required minLength={8} maxLength={500} placeholder="Record why this invite is cancelled" />
                          <button className="secondary-button" type="submit">Revoke invitation</button>
                        </form>
                      ) : <span className="muted-line">{item.membershipStatus === "ACTIVE" ? "Access active" : "No action available"}</span>}
                    </td>
                  </tr>
                ))}</tbody>
              </table></div>
            ) : <p className="empty-state">{result.invitationSearch || result.invitationStatus !== "ALL" ? "No administrator invitations match these filters." : "No administrator invitations have been created."}</p>}
            {result.invitationPageCount > 1 ? (
              <nav className="inline-admin-form" aria-label="Administrator invitation pages">
                {result.invitationPage > 1 ? <Link className="secondary-button" href={"/workspace/platform?" + new URLSearchParams({ ...(result.invitationSearch ? { invitationSearch: result.invitationSearch } : {}), ...(result.invitationStatus !== "ALL" ? { invitationStatus: result.invitationStatus } : {}), invitationPage: String(result.invitationPage - 1) }).toString()}>Previous</Link> : <span className="muted-line">Previous</span>}
                <span aria-current="page">Page {result.invitationPage} of {result.invitationPageCount}</span>
                {result.invitationPage < result.invitationPageCount ? <Link className="secondary-button" href={"/workspace/platform?" + new URLSearchParams({ ...(result.invitationSearch ? { invitationSearch: result.invitationSearch } : {}), ...(result.invitationStatus !== "ALL" ? { invitationStatus: result.invitationStatus } : {}), invitationPage: String(result.invitationPage + 1) }).toString()}>Next</Link> : <span className="muted-line">Next</span>}
              </nav>
            ) : null}
          </section>

          <section className="workspace-section" aria-labelledby="geography-admin-title">
            <div className="section-heading"><h2 id="geography-admin-title">Administrative geography</h2><p>Shared school location hierarchy</p></div>
            <p className="form-help">Import and review the Region, County, Subcounty, Zone and Cluster hierarchy and effective-dated school assignments. Assessment-time snapshots remain immutable.</p>
            <p><Link className="primary-link" href="/workspace/platform/geography">Manage geography</Link></p>
          </section>

          <section className="workspace-section workspace-section--spaced" aria-labelledby="users-title">
            <div className="section-heading"><h2 id="users-title">Application profiles</h2><p>{result.matchedUserCount.toLocaleString("en-KE")} matching profiles</p></div>
            <form className="inline-admin-form" method="get" role="search" aria-label="Search application profiles">
              <label htmlFor="applicationProfileSearch">Search by name or email address</label>
              <input id="applicationProfileSearch" name="userSearch" maxLength={100} defaultValue={result.userSearch} placeholder="Enter a name or email address" autoComplete="off" />
              <button className="secondary-button" type="submit">Search</button>
              {result.userSearch ? <Link className="text-button" href="/workspace/platform">Clear search</Link> : null}
            </form>
            <p className="field-hint">Showing {result.matchedUserCount === 0 ? 0 : (result.userPage - 1) * result.userPageSize + 1}–{Math.min(result.userPage * result.userPageSize, result.matchedUserCount)} of {result.matchedUserCount} matching profiles.</p>
            {result.users.length > 0 ? (
              <div className="table-scroll"><table>
                <thead><tr><th scope="col">User</th><th scope="col">Application account</th><th scope="col">Organisation memberships and access</th><th scope="col">Created</th></tr></thead>
                <tbody>{result.users.map((user) => (
                  <tr key={user.id}>
                    <th scope="row">{user.displayName}<span className="table-secondary">{user.email ?? "No email snapshot"}</span></th>
                    <td>
                      <span className="membership-line">{user.status.toLowerCase()}</span>
                      <PlatformLifecycleForm kind="account" appUserId={user.id} status={user.status} />
                    </td>
                    <td>
                      {user.memberships.length ? user.memberships.map((membership) => (
                        <div className="membership-line" key={membership.id}>
                          <strong>{membership.organisationName}</strong>
                          <span className="table-secondary">{membership.scope.toLowerCase()} · {membership.roleCodes.length ? membership.roleCodes.map((role) => role.toLowerCase().replaceAll("_", " ")).join(", ") : "no assigned role"} · {membership.status.toLowerCase()}</span>
                          {membership.startsAt || membership.endsAt ? <span className="table-secondary">{membership.startsAt ? "From " + new Intl.DateTimeFormat("en-KE", { dateStyle: "medium", timeZone: "Africa/Nairobi" }).format(membership.startsAt) : "No start date"}{membership.endsAt ? " · Until " + new Intl.DateTimeFormat("en-KE", { dateStyle: "medium", timeZone: "Africa/Nairobi" }).format(membership.endsAt) : ""}</span> : null}
                          {user.status === "ACTIVE" ? <PlatformLifecycleForm kind="membership" membershipId={membership.id} status={membership.status} roleCodes={membership.roleCodes} /> : <span className="muted-line">Reactivate the application account before changing membership access.</span>}
                        </div>
                      )) : <span className="muted-line">No organisation memberships</span>}
                    </td>
                    <td>{new Intl.DateTimeFormat("en-KE", { dateStyle: "medium", timeZone: "Africa/Nairobi" }).format(user.createdAt)}</td>
                  </tr>
                ))}</tbody>
              </table></div>
            ) : <p className="empty-state">{result.userSearch ? "No application profiles match that search." : "No application profiles have been provisioned yet."}</p>}
            {result.userPageCount > 1 ? (
              <nav className="inline-admin-form" aria-label="Application profile pages">
                {result.userPage > 1 ? <Link className="secondary-button" href={"/workspace/platform?" + new URLSearchParams({ ...(result.userSearch ? { userSearch: result.userSearch } : {}), userPage: String(result.userPage - 1) }).toString()}>Previous</Link> : <span className="muted-line">Previous</span>}
                <span aria-current="page">Page {result.userPage} of {result.userPageCount}</span>
                {result.userPage < result.userPageCount ? <Link className="secondary-button" href={"/workspace/platform?" + new URLSearchParams({ ...(result.userSearch ? { userSearch: result.userSearch } : {}), userPage: String(result.userPage + 1) }).toString()}>Next</Link> : <span className="muted-line">Next</span>}
              </nav>
            ) : null}
          </section>
          <section className="workspace-message workspace-message--subtle"><h2>Access controls</h2><p>Administrator access is scoped to the selected council or school. Existing accounts are linked by email; new accounts receive a secure invitation. Non-active memberships are not reactivated automatically. Every invitation, role grant and lifecycle change is recorded in the audit log.</p><p>Suspending an application account blocks every application scope without changing its membership history. Suspending a membership blocks only that organisation; revoking a membership is permanent. The last effective active administrator for a scope cannot be suspended or revoked.</p><p className="muted-line">Already-issued identity tokens expire according to the Auth configuration. Application authorization denies suspended accounts while their application status is suspended.</p><p className="muted-line">Signed in as {result.actorName}</p></section>
        </>
      )}
      <footer className="page-footer"><span>Softflix Assessment Platform</span><Link href="/workspace">Back to your workspaces</Link></footer>
    </main>
  );
}