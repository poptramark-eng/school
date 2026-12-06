import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { signOut } from "@/app/actions/auth";
import { getWorkspaceOverview } from "@/lib/authz/server";

export const metadata: Metadata = { title: "Your workspaces" };

export default async function WorkspacePage() {
  const result = await getWorkspaceOverview();
  if (result.kind === "unauthenticated") redirect("/login");

  return (
    <main className="page-shell">
      <header className="topbar">
        <Link className="wordmark" href="/" aria-label="Softflix Assessment Platform home">SOFTFLIX</Link>
        <span className="product-label">Assessment Platform</span>
        <form className="topbar-action" action={signOut}>
          <button className="text-button" type="submit">Sign out</button>
        </form>
      </header>

      <section className="page-heading" aria-labelledby="page-title">
        <p className="eyebrow">SECURE WORKSPACE</p>
        <h1 id="page-title">Your workspaces</h1>
        <p className="intro">Choose an organisation you are authorised to administer. Access is checked against your current application membership on the server.</p>
      </section>

      {result.kind === "profile_missing" ? (
        <section className="workspace-message" role="status">
          <h2>Application profile not provisioned</h2>
          <p>Your sign-in was successful, but this identity does not yet have an application profile. Signing in does not create an account or grant organisation access.</p>
          <p>Ask an authorised platform administrator to provision your application account.</p>
          {result.email ? <p className="muted-line">Signed in as {result.email}</p> : null}
        </section>
      ) : null}

      {result.kind === "account_inactive" ? (
        <section className="workspace-message workspace-message--error" role="alert">
          <h2>Application account unavailable</h2>
          <p>Your application profile is currently inactive. Contact an authorised platform administrator if you believe this is incorrect.</p>
        </section>
      ) : null}

      {result.kind === "pending_school_approval" ? (
        <section className="workspace-message" role="status">
          <h2>School registration awaiting approval</h2>
          <p>Your school registration has been received. A platform administrator must review and approve the school before its workspace can be opened. You do not need to register again or contact the platform team to complete this step.</p>
          <ul>
            {result.schools.map((school) => <li key={school.id}>{school.name} — awaiting approval</li>)}
          </ul>
          <p>We will make your school workspace available here once the review is complete.</p>
          {result.email ? <p className="muted-line">Signed in as {result.email}</p> : null}
        </section>
      ) : null}

      {result.kind === "no_active_memberships" ? (
        <section className="workspace-message" role="status">
          <h2>No active organisation memberships</h2>
          <p>Your application profile is present, but it has no active membership available for this workspace. An authorised administrator must invite or activate the appropriate membership.</p>
        </section>
      ) : null}

      {result.kind === "unavailable" ? (
        <section className="workspace-message workspace-message--error" role="alert">
          <h2>Workspace data is temporarily unavailable</h2>
          <p>We could not load your application profile and memberships. No organisation data has been displayed. Please try again later.</p>
        </section>
      ) : null}

      {result.kind === "ready" ? (
        <>
          <section className="workspace-section" aria-labelledby="account-title">
            <div className="section-heading">
              <h2 id="account-title">Signed-in account</h2>
              <span className="status-pill">Authenticated</span>
            </div>
            <div className="account-details">
              <dl>
                <div><dt>Account</dt><dd>{result.displayName}</dd></div>
                <div><dt>Email</dt><dd>{result.email ?? "Not supplied"}</dd></div>
                <div><dt>Identity provider</dt><dd>Supabase Auth</dd></div>
              </dl>
            </div>
          </section>

          <section className="workspace-section workspace-section--spaced" aria-labelledby="memberships-title">
            <div className="section-heading">
              <h2 id="memberships-title">Active memberships</h2>
              <p>{result.memberships.length} organisation context{result.memberships.length === 1 ? "" : "s"}</p>
            </div>
            <div className="table-scroll">
              <table>
                <thead><tr><th scope="col">Organisation</th><th scope="col">Membership scope</th><th scope="col">Access</th></tr></thead>
                <tbody>
                  {result.memberships.map((membership) => (
                    <tr key={membership.id}>
                      <th scope="row">{membership.organisationName}</th>
                      <td>{membership.scope.toLowerCase()}</td>
                      <td>
                        {membership.canOpenWorkspace && membership.scope === "COUNCIL" && membership.organisationId ? (
                          <Link className="table-link" href={`/workspace/councils/${membership.organisationId}`}>Open council workspace</Link>
                        ) : membership.canOpenWorkspace && membership.scope === "SCHOOL" && membership.organisationId ? (
                          <Link className="table-link" href={`/workspace/schools/${membership.organisationId}`}>Open school workspace</Link>
                        ) : membership.canOpenWorkspace && membership.scope === "PLATFORM" ? (
                          <Link className="table-link" href="/workspace/platform">Open platform workspace</Link>
                        ) : (
                          <span className="status-text">No available workspace permission</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        </>
      ) : null}

      <footer className="page-footer"><span>Softflix Assessment Platform</span><span>Organisation-scoped access</span></footer>
    </main>
  );
}
