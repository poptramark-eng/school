import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { signOut } from "@/app/actions/auth";
import { inviteSchoolTeacher, reissueSchoolTeacherInvitation } from "@/app/actions/school-staff";
import { getSchoolStaffWorkspace } from "@/lib/schools/staff-workspace";

export const metadata: Metadata = { title: "School staff" };

const errors: Record<string, string> = {
  invalid_input: "Enter a valid teacher name and email address.",
  forbidden: "Your account is recognised, but it does not currently have permission to manage staff at this school. If you are the school administrator, contact Softflix support so your school access can be reviewed.",
  school_unavailable: "This school is no longer active.",
  setup_unavailable: "Teacher access is not fully configured on the platform. Your school administrator account does not need to be changed; contact Softflix support to complete the setup.",
  invite_failed: "We could not create the teacher invitation. No school access was granted. Check the email address and try again. If the problem continues, contact Softflix support.",
  email_rate_limited: "The email service has reached its sending limit, so the invitation was not sent. Please wait before trying again. If this keeps happening, contact Softflix support.",
  profile_inactive: "This application profile is inactive and cannot be added to the school.",
  ambiguous_profile: "More than one application profile uses that email address. Ask the platform team to resolve the duplicate identities.",
  membership_inactive: "This person already has a non-active membership at this school. Ask the platform team to review it.",
  ambiguous_membership: "Multiple school memberships exist for this person. Ask the platform team to resolve the duplicate records.",
  already_staff: "This person already has the Teacher role at this school.",
  profile_unavailable: "The application profile could not be prepared.",
  invitation_unavailable: "This invitation is no longer available. Refresh the page and check the teacher status.",
  invitation_active: "A replacement invitation is already being processed. Refresh the page and check the latest email.",
  invitation_identity_mismatch: "The invitation identity could not be verified safely. No new school access was granted; contact Softflix support.",
  reissue_failed: "We could not send a fresh account setup email. The teacher’s school access remains pending. Try again or contact Softflix support."
};

function formatInvitationDate(value: string): string {
  return new Intl.DateTimeFormat("en-KE", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "Africa/Nairobi"
  }).format(new Date(value));
}

export default async function SchoolStaffPage({
  params,
  searchParams
}: {
  params: Promise<{ schoolId: string }>;
  searchParams: Promise<{ error?: string; result?: string; staffPage?: string; staffSearch?: string; invitationPage?: string; invitationSearch?: string }>;
}) {
  const [{ schoolId }, query] = await Promise.all([params, searchParams]);
  const result = await getSchoolStaffWorkspace(schoolId, { staffPage: query.staffPage, staffSearch: query.staffSearch, invitationPage: query.invitationPage, invitationSearch: query.invitationSearch });
  if (result.kind !== "ready" && result.kind !== "unavailable") {
    if (result.kind === "unauthenticated") redirect("/login");
    if (result.kind === "profile_missing") redirect("/workspace");
    notFound();
  }

  return (
    <main className="page-shell">
      <header className="topbar">
        <Link className="wordmark" href="/" aria-label="Softflix Assessment Platform home">SOFTFLIX</Link>
        <span className="product-label">School administration</span>
        <form className="topbar-action" action={signOut}><button className="text-button" type="submit">Sign out</button></form>
      </header>
      {result.kind === "unavailable" ? (
        <>
          <section className="page-heading"><p className="eyebrow">SCHOOL STAFF</p><h1>Staff unavailable</h1><p className="intro">School staff records could not be loaded. No school data has been displayed.</p></section>
          <section className="workspace-message workspace-message--error" role="alert"><h2>Application data unavailable</h2><p>Check the application database connection and try again.</p></section>
        </>
      ) : (
        <>
          <nav className="breadcrumb" aria-label="Breadcrumb"><Link href="/workspace">Your workspaces</Link><span>/</span><Link href={"/workspace/schools/" + schoolId}>{result.school.name}</Link><span>/</span><span>Staff</span></nav>
          <section className="page-heading">
            <p className="eyebrow">SCHOOL STAFF</p>
            <h1>Staff and teachers</h1>
            <p className="intro">Add teachers to this school. A teacher&apos;s account and other school memberships remain separate, so the same teacher can work with more than one school. This grants the Teacher role only; School Administrator access is assigned separately by a platform administrator.</p>
          </section>
          {result.canManage ? <p className="field-hint"><Link href={"/workspace/schools/" + schoolId + "/teaching-assignments"}>Manage teaching assignments</Link> · Assign teachers to assessment learning areas and class streams.</p> : null}
          {query.result === "invited" ? (
            <section className="workspace-message" role="status">
              <h2>Teacher invitation request submitted</h2>
              <p>The email service accepted the invitation request. This does not confirm that the message has reached the teacher’s inbox. Ask the teacher to check their inbox and spam folder. If it does not arrive or the link cannot be used, send a fresh invitation from the Teacher invitations table.</p>
              <p>After acceptance, assign the teacher&apos;s grades, learning areas and (where applicable) class streams in <Link href={"/workspace/schools/" + schoolId + "/teaching-assignments"}>Teaching assignments</Link>. Adding a teacher does not automatically assign classes or subjects.</p>
            </section>
          ) : null}
          {query.result === "reissued" ? (
            <section className="workspace-message" role="status">
              <h2>Fresh teacher invitation link sent</h2>
              <p>A new account setup email was sent. It will contain an invitation link, or a password setup link if the previous invitation was already verified. Ask the teacher to follow the latest email and set a password. School access remains inactive until setup is complete.</p>
            </section>
          ) : null}
          {query.result === "added" ? (
            <section className="workspace-message" role="status">
              <h2>Existing teacher account added</h2>
              <p>The account is now linked to this school. No invitation email is sent for an existing account; ask the teacher to sign in with their existing email address and password. Next, assign the teacher&apos;s grades, learning areas and (where applicable) class streams in <Link href={"/workspace/schools/" + schoolId + "/teaching-assignments"}>Teaching assignments</Link>. Without an assignment, the teacher cannot enter marks for an assessment.</p>
            </section>
          ) : null}
          {query.error && errors[query.error] ? <p className="form-alert" role="alert">{errors[query.error]}</p> : null}
          {result.canManage ? (
            <section className="workspace-section" aria-labelledby="invite-teacher-title">
              <div className="section-heading"><h2 id="invite-teacher-title">Add a teacher</h2><p>Invite by email</p></div>
              <form className="workspace-form" action={inviteSchoolTeacher}>
                <input type="hidden" name="schoolId" value={schoolId} />
                <label htmlFor="teacherName">Teacher full name</label>
                <input id="teacherName" name="displayName" required minLength={2} maxLength={120} autoComplete="name" />
                <label htmlFor="teacherEmail">Teacher email address</label>
                <input id="teacherEmail" name="email" type="email" required maxLength={254} autoComplete="email" />
                <p className="field-hint">If the email already belongs to an application account, the existing account is linked to this school. Otherwise, the system requests an invitation email. The teacher must accept it and set a password before school access becomes active.</p>
                <button className="primary-button" type="submit">Add teacher</button>
              </form>
            </section>
          ) : null}
          {result.canManage ? (
            <section className="workspace-section workspace-section--spaced" aria-labelledby="teacher-invitations-title">
              <div className="section-heading">
                <h2 id="teacher-invitations-title">Teacher invitations</h2>
                <p>
                  {result.pendingInvitationCount} awaiting acceptance · {result.expiredInvitationCount} expired
                </p>
              </div>
              <p className="field-hint">
                This list tracks invitation acceptance, not email delivery. A pending invitation does not confirm that the email reached the teacher&apos;s inbox. If the invitation email did not arrive or the link cannot be used, send a fresh invitation. Access stays inactive until the teacher completes account setup.
              </p>
              <form className="inline-admin-form" method="get" role="search" aria-label="Search teacher invitations">
                <label htmlFor="teacherInvitationSearch">Search by teacher name or email</label>
                <input id="teacherInvitationSearch" name="invitationSearch" maxLength={100} defaultValue={result.invitationSearch} placeholder="Enter a teacher name or email" autoComplete="off" />
                <button className="secondary-button" type="submit">Search</button>
                {result.invitationSearch ? <Link className="text-button" href={"/workspace/schools/" + schoolId + "/staff"}>Clear search</Link> : null}
              </form>
              <p className="field-hint">Showing {result.invitationsTotal === 0 ? 0 : (result.invitationPage - 1) * result.invitationPageSize + 1}–{Math.min(result.invitationPage * result.invitationPageSize, result.invitationsTotal)} of {result.invitationsTotal} matching invitations.</p>
              {result.invitations.length ? (
                <div className="table-scroll">
                  <table>
                    <thead><tr><th scope="col">Teacher</th><th scope="col">Email</th><th scope="col">Status</th><th scope="col">Created</th><th scope="col">Expires</th><th scope="col">Action</th></tr></thead>
                    <tbody>{result.invitations.map((invitation) => (
                      <tr key={invitation.id}>
                        <th scope="row">{invitation.displayName}</th>
                        <td>{invitation.email}</td>
                        <td>{invitation.status === "EXPIRED" ? "Expired" : "Awaiting acceptance"}</td>
                        <td>{formatInvitationDate(invitation.createdAt)}</td>
                        <td>{formatInvitationDate(invitation.expiresAt)}</td>
                        <td>{(invitation.status === "EXPIRED" || invitation.status === "PENDING") && invitation.membershipId ? (
                          <form action={reissueSchoolTeacherInvitation}>
                            <input type="hidden" name="schoolId" value={schoolId} />
                            <input type="hidden" name="membershipId" value={invitation.membershipId} />
                            <button className="secondary-button" type="submit">Send a new invitation</button>
                          </form>
                        ) : <span className="status-text">Contact support</span>}</td>
                      </tr>
                    ))}</tbody>
                  </table>
                </div>
              ) : <p className="empty-state">{result.invitationSearch ? "No teacher invitations match that name or email." : "No pending or expired teacher invitations."}</p>}
              {result.invitationPageCount > 1 ? (
                <nav className="inline-admin-form" aria-label="Teacher invitation pages">
                  {result.invitationPage > 1 ? <Link className="secondary-button" href={"/workspace/schools/" + schoolId + "/staff?" + new URLSearchParams({ ...(result.invitationSearch ? { invitationSearch: result.invitationSearch } : {}), invitationPage: String(result.invitationPage - 1) }).toString()}>Previous</Link> : <span className="muted-line">Previous</span>}
                  <span aria-current="page">Page {result.invitationPage} of {result.invitationPageCount}</span>
                  {result.invitationPage < result.invitationPageCount ? <Link className="secondary-button" href={"/workspace/schools/" + schoolId + "/staff?" + new URLSearchParams({ ...(result.invitationSearch ? { invitationSearch: result.invitationSearch } : {}), invitationPage: String(result.invitationPage + 1) }).toString()}>Next</Link> : <span className="muted-line">Next</span>}
                </nav>
              ) : null}
            </section>
          ) : null}
          <section className="workspace-section workspace-section--spaced" aria-labelledby="staff-list-title">
            <div className="section-heading"><h2 id="staff-list-title">School staff</h2><p>{result.staffTotal} matching active member{result.staffTotal === 1 ? "" : "s"}</p></div>
            <form className="inline-admin-form" method="get" role="search" aria-label="Search school staff">
              <label htmlFor="schoolStaffSearch">Search by staff name or email</label>
              <input id="schoolStaffSearch" name="staffSearch" maxLength={100} defaultValue={result.staffSearch} placeholder="Enter a staff name or email" autoComplete="off" />
              <button className="secondary-button" type="submit">Search</button>
              {result.staffSearch ? <Link className="text-button" href={"/workspace/schools/" + schoolId + "/staff"}>Clear search</Link> : null}
            </form>
            <p className="field-hint">Showing {result.staffTotal === 0 ? 0 : (result.staffPage - 1) * result.staffPageSize + 1}–{Math.min(result.staffPage * result.staffPageSize, result.staffTotal)} of {result.staffTotal} matching active members.</p>
            {result.staff.length ? (
              <div className="table-scroll">
                <table>
                  <thead><tr><th scope="col">Name</th><th scope="col">Email</th><th scope="col">Role</th></tr></thead>
                  <tbody>{result.staff.map((member) => (
                    <tr key={member.membershipId}><th scope="row">{member.displayName}</th><td>{member.email ?? "Not recorded"}</td><td>{member.role}</td></tr>
                  ))}</tbody>
                </table>
              </div>
            ) : <p className="empty-state">{result.staffSearch ? "No active school staff match that name or email." : "No active school staff memberships have been added yet."}</p>}
            {result.staffPageCount > 1 ? (
              <nav className="inline-admin-form" aria-label="School staff pages">
                {result.staffPage > 1 ? <Link className="secondary-button" href={"/workspace/schools/" + schoolId + "/staff?" + new URLSearchParams({ ...(result.staffSearch ? { staffSearch: result.staffSearch } : {}), staffPage: String(result.staffPage - 1) }).toString()}>Previous</Link> : <span className="muted-line">Previous</span>}
                <span aria-current="page">Page {result.staffPage} of {result.staffPageCount}</span>
                {result.staffPage < result.staffPageCount ? <Link className="secondary-button" href={"/workspace/schools/" + schoolId + "/staff?" + new URLSearchParams({ ...(result.staffSearch ? { staffSearch: result.staffSearch } : {}), staffPage: String(result.staffPage + 1) }).toString()}>Next</Link> : <span className="muted-line">Next</span>}
              </nav>
            ) : null}
          </section>
        </>
      )}
      <footer className="page-footer"><span>Softflix Assessment Platform</span><Link href={"/workspace/schools/" + schoolId}>Back to school workspace</Link></footer>
    </main>
  );
}
