"use client";

export default function WorkspaceError({
  reset
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <main className="workspace-error" role="alert" aria-labelledby="workspace-error-title">
      <p className="eyebrow">WORKSPACE</p>
      <h1 id="workspace-error-title">We couldn’t load this page</h1>
      <p>The page ran into a problem while loading. Your last action may not have been completed. Refresh the page and check the result before submitting the same action again.</p>
      <div className="workspace-error-actions">
        <button className="primary-button" type="button" onClick={() => reset()}>Try loading again</button>
        <a className="secondary-button" href="/workspace">Return to workspaces</a>
      </div>
    </main>
  );
}
