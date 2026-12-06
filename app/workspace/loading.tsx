export default function WorkspaceLoading() {
  return (
    <main className="workspace-loading" aria-busy="true" aria-live="polite">
      <div className="workspace-loading-heading">
        <span className="workspace-skeleton workspace-skeleton--eyebrow" />
        <span className="workspace-skeleton workspace-skeleton--title" />
        <span className="workspace-skeleton workspace-skeleton--intro" />
      </div>
      <section className="workspace-loading-section" aria-label="Loading workspace content">
        <span className="workspace-skeleton workspace-skeleton--section-title" />
        <span className="workspace-skeleton workspace-skeleton--row" />
        <span className="workspace-skeleton workspace-skeleton--row" />
        <span className="workspace-skeleton workspace-skeleton--row" />
      </section>
      <p className="workspace-loading-label" role="status">Loading your workspace. Please wait…</p>
    </main>
  );
}
