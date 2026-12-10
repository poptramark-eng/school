import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { signOut } from "@/app/actions/auth";
import { createCouncilConsolidationPreview } from "@/app/actions/council-consolidation";
import { decideCouncilReportReview, publishCouncilReport, submitCouncilReportForReview } from "@/app/actions/council-report-publication";
import { saveCouncilReportNarrative } from "@/app/actions/council-report-narrative";
import { getCouncilConsolidationWorkspace, type CouncilReportAggregate } from "@/lib/assessments/reports";
import { parseReportCandidatePage } from "@/lib/assessments/report-pagination";
import ReportGradeSelector from "./ReportGradeSelector";
import LearningAreaRankingTable from "./LearningAreaRankingTable";
import AnalyticsTopPerformersTable from "./AnalyticsTopPerformersTable";

export const metadata: Metadata = { title: "Council consolidation and reports" };

const messages: Record<string, string> = {
  forbidden: "Your council membership does not permit consolidation or report access.",
  assessment_not_closed: "Consolidation previews are available only after the assessment has closed to submissions.",
  no_accepted_submissions: "There are no explicitly accepted school submissions to consolidate yet.",
  no_accepted_candidates: "The accepted school revisions contain no candidate results.",
  duplicate_candidates: "The accepted revisions contain duplicate candidate identities. Reconcile the school submissions before consolidation.",
  report_definition_conflict: "The existing report definition differs from this calculation version. No preview was created.",
  calculation_definition_conflict: "The assessment has a different calculation definition. No preview was created.",
  ranking_definition_conflict: "The assessment has a different ranking definition. No preview was created.",
  preview_failed: "The consolidation preview could not be generated. No success was recorded.",
  report_not_ready_for_review: "Only a complete, verified preview can be submitted for review.",
  report_state_conflict: "The report changed while this action was being processed. Refresh and try again.",
  report_not_awaiting_review: "This report is no longer awaiting a review decision.",
  reason_required: "A reason of at least five characters is required for a return or rejection.",
  reason_too_long: "The reason must be no longer than 1,000 characters.",
  supersession_reason_required: "A correction reason is required when superseding a published report.",
  report_not_approved: "Only an approved report can be published.",
  valid_approval_missing: "A valid approval for this report was not found.",
  supersession_target_changed: "The current publication changed. Refresh the report history before publishing.",
  supersession_target_not_current: "The selected publication is no longer the current version.",
  publication_history_conflict: "More than one current report is marked as official. Ask a council administrator to resolve the publication records before publishing again.",
  report_already_released: "This report has already been published and cannot be published again.",
  supersession_conflict: "The current publication changed during this operation. Refresh the page and retry.",
  snapshot_integrity_failed: "The stored report could not be verified. Publication is blocked.",
  regenerate_preview: "This preview uses an older report format. Generate a fresh preview before submitting it for review.",
  assessment_not_found: "The assessment was not found in this council.",
  invalid_decision: "The requested review decision is invalid.",
  invalid_supersession_target: "The supersession reference is invalid.",
  report_not_found: "The report preview was not found.",
  publication_failed: "The report could not be published. No publication was recorded.",
  review_decision_failed: "The review decision could not be recorded.",
  review_submission_failed: "The report could not be submitted for review.",
  already_published: "This report has already been published."
};

function measure(aggregates: CouncilReportAggregate[], scope: string, key: string, code: string): string {
  const item = aggregates.find((aggregate) => aggregate.groupingKey.scope === scope &&
    String(aggregate.groupingKey.gradeId ?? "") === key &&
    aggregate.measureCode === code);
  return item?.value ?? "—";
}

function displayDate(value: Date | null, timeZone: string): string {
  return value ? new Intl.DateTimeFormat("en-KE", { dateStyle: "medium", timeStyle: "short", timeZone }).format(value) : "—";
}

export default async function CouncilConsolidationPage({
  params, searchParams
}: {
  params: Promise<{ councilId: string; assessmentId: string }>;
  searchParams: Promise<{ run?: string; grade?: string; page?: string; error?: string; notice?: string }>;
}) {
  const [{ councilId, assessmentId }, query] = await Promise.all([params, searchParams]);
  const result = await getCouncilConsolidationWorkspace(councilId, assessmentId, query.run, parseReportCandidatePage(query.page), query.grade);
  if (result.kind === "unauthenticated") redirect("/login");
  if (result.kind === "profile_missing") redirect("/workspace");
  if (result.kind === "forbidden" || result.kind === "not_found") notFound();

  if (result.kind === "unavailable") {
    return <main className="page-shell"><section className="page-heading"><p className="eyebrow">COUNCIL REPORTING</p><h1>Workspace unavailable</h1><p className="intro">Consolidation data could not be loaded. No report data has been displayed.</p></section></main>;
  }

  const run = result.selectedRun;
  const manifest = run?.sourceManifest ?? {};
  const currentPublication = result.publications.find((item) => item.status === "PUBLISHED") ?? null;
  const outstanding = Array.isArray(manifest.outstandingRequiredSchools) ? manifest.outstandingRequiredSchools as Array<Record<string, unknown>> : [];
  const sources = Array.isArray(manifest.sourceRevisions) ? manifest.sourceRevisions as Array<Record<string, unknown>> : [];
  const gradeOptions = run?.gradeOptions ?? [];
  const selectedGradeId = run?.selectedGradeId ?? null;
  const selectedGrade = gradeOptions.find((grade) => grade.id === selectedGradeId) ?? null;
  const gradeAggregates = run && selectedGradeId
    ? run.aggregates.filter((item) => item.groupingKey.gradeId === selectedGradeId)
    : [];
  const schoolGroups = gradeAggregates.filter((item) => item.groupingKey.scope === "SCHOOL_GRADE" && item.measureCode === "candidate_count");
  const areaGroups = gradeAggregates.filter((item) => item.groupingKey.scope === "LEARNING_AREA" && item.measureCode === "learning_area_mean");
  const analyticsGradeGroups = gradeAggregates.filter((item) => item.groupingKey.scope === "ANALYTICS_GRADE");
  const analyticsAreaGroups = gradeAggregates.filter((item) => item.groupingKey.scope === "ANALYTICS_LEARNING_AREA" && item.measureCode === "analytics_learning_area_mean");
  const analyticsGenderGroups = gradeAggregates.filter((item) => item.groupingKey.scope === "ANALYTICS_GENDER" && item.measureCode === "analytics_gender_mean_average");
  const analyticsProfile = Array.isArray(manifest.analyticsProfiles)
    ? (manifest.analyticsProfiles as Array<Record<string, unknown>>).find((item) => item.gradeId === selectedGradeId) ?? null
    : null;
  const analyticsGradeBands = Array.isArray(analyticsProfile?.gradeBands)
    ? (analyticsProfile.gradeBands as Array<Record<string, unknown>>).filter((band) =>
      typeof band.code === "string" && typeof band.label === "string")
    : [];
  const analyticsMeasure = (code: string) => analyticsGradeGroups.find((item) => item.measureCode === code)?.value ?? "—";
  const zoneGroups = gradeAggregates.filter((item) => item.groupingKey.scope === "ZONE_GRADE" && item.measureCode === "candidate_count");
  const clusterGroups = gradeAggregates.filter((item) => item.groupingKey.scope === "CLUSTER_GRADE" && item.measureCode === "candidate_count");
  const unclassifiedGroups = gradeAggregates.filter((item) => item.groupingKey.scope === "GEOGRAPHY_UNCLASSIFIED_GRADE" && item.measureCode === "candidate_count");
  const genderGroups = gradeAggregates.filter((item) => item.groupingKey.scope === "GENDER_GRADE" && item.measureCode === "total_mean");
  const streamGroups = gradeAggregates.filter((item) => item.groupingKey.scope === "STREAM_GRADE" && item.measureCode === "total_mean");
  const candidateAreas = run?.candidates[0]?.learningAreas ?? areaGroups.map((item) => ({
    id: String(item.groupingKey.areaId ?? item.groupingKey.areaCode ?? ""),
    code: String(item.groupingKey.areaCode ?? ""),
    name: String(item.groupingKey.areaName ?? item.groupingKey.areaCode ?? ""),
    required: true, markState: "MISSING", numericMark: null
  }));
  const hasGeographyCoverageManifest = Array.isArray(manifest.participationGeographySnapshots);
  const geographySources = hasGeographyCoverageManifest
    ? manifest.participationGeographySnapshots as Array<Record<string, unknown>>
    : [];
  const geographySchoolCounts = geographySources.reduce<Record<string, number>>((counts, item) => {
    const snapshot = item.geographySnapshot && typeof item.geographySnapshot === "object" && !Array.isArray(item.geographySnapshot)
      ? item.geographySnapshot as Record<string, unknown> : null;
    const status = snapshot && ["COMPLETE", "INCOMPLETE", "UNASSIGNED", "INVALID"].includes(String(snapshot.status))
      ? String(snapshot.status) : "LEGACY_UNAVAILABLE";
    counts[status] = (counts[status] ?? 0) + 1;
    return counts;
  }, {});
  const geographyMeasure = (aggregates: CouncilReportAggregate[], item: CouncilReportAggregate, scope: string, code: string) =>
    aggregates.find((aggregate) => aggregate.groupingKey.scope === scope &&
      aggregate.groupingKey.geographyNodeId === item.groupingKey.geographyNodeId &&
      aggregate.groupingKey.geographyStatus === item.groupingKey.geographyStatus &&
      aggregate.groupingKey.gradeId === item.groupingKey.gradeId &&
      aggregate.measureCode === code)?.value ?? "—";

  return (
    <main className="page-shell">
      <header className="topbar">
        <Link className="wordmark" href="/" aria-label="Softflix Assessment Platform home">SOFTFLIX</Link>
        <span className="product-label">Council reporting</span>
        <form className="topbar-action" action={signOut}><button className="text-button" type="submit">Sign out</button></form>
      </header>
      <nav className="breadcrumb" aria-label="Breadcrumb">
        <Link href="/workspace">Your workspaces</Link><span>/</span>
        <Link href={`/workspace/councils/${councilId}`}>{result.council.name}</Link><span>/</span>
        <Link href={`/workspace/councils/${councilId}/assessments/${assessmentId}`}>{result.assessment.title}</Link><span>/</span><span>Consolidation</span>
      </nav>
      <section className="page-heading">
        <p className="eyebrow">COUNCIL CONSOLIDATION · {result.assessment.periodLabel}</p>
        <h1>{result.assessment.title}</h1>
        <p className="intro">Reproducible candidate and school summaries calculated from explicitly accepted school revisions.</p>
      </section>
      {query.error && messages[query.error] ? <p className="form-alert" role="alert">{messages[query.error]}</p> : null}
      {query.notice ? <p className="form-notice" role="status">{query.notice.replaceAll("_", " ")}</p> : null}
      <section className="workspace-section" aria-labelledby="status-title">
        <div className="section-heading"><h2 id="status-title">Consolidation status</h2><span className="status-pill">{result.assessment.status.toLowerCase().replaceAll("_", " ")}</span></div>
        <div className="admin-form-wrap">
          <p className="form-help">A preview is not an approval or publication. It uses only school submissions explicitly accepted by the council. Required schools without accepted revisions are listed as outstanding and keep the preview provisional.</p>
          {result.canConsolidate && result.assessment.status === "CLOSED_TO_SUBMISSIONS" ? (
            <form action={createCouncilConsolidationPreview}>
              <input type="hidden" name="councilId" value={councilId} />
              <input type="hidden" name="assessmentId" value={assessmentId} />
              <button className="primary-button" type="submit">Generate consolidation preview</button>
            </form>
          ) : result.canConsolidate ? <p className="empty-state">The assessment must be closed to submissions before a new consolidation preview can be generated.</p> : <p className="form-help">Your current council role can review or publish reports but cannot generate a new consolidation preview.</p>}
        </div>
      </section>

      {result.runs.length ? (
        <details className="workspace-section workspace-section--spaced report-collapsible" aria-labelledby="history-title">
          <summary className="section-heading"><h2 id="history-title">Preview history</h2><p>Earlier previews</p></summary>
          <div className="table-scroll"><table><thead><tr><th scope="col">Generated</th><th scope="col">Status</th><th scope="col">Learners</th></tr></thead><tbody>
            {result.runs.map((item) => <tr key={item.id}><th scope="row"><Link className="table-link" href={`?run=${item.id}`}>{displayDate(item.startedAt, result.council.timezone)}</Link></th><td>{item.status.replaceAll("_", " ").toLowerCase()}</td><td>{item.populationCount?.toLocaleString("en-KE") ?? "—"}</td></tr>)}
          </tbody></table></div>
        </details>
      ) : <p className="empty-state">No consolidation previews have been generated for this assessment.</p>}

      {result.publications.length ? (
        <details className="workspace-section workspace-section--spaced report-collapsible" aria-labelledby="publication-history-title">
          <summary className="section-heading"><h2 id="publication-history-title">Publication history</h2><p>Official, versioned council reports</p></summary>
          <div className="table-scroll"><table><thead><tr><th scope="col">Version</th><th scope="col">Status</th><th scope="col">Published</th><th scope="col">Report</th><th scope="col">Reason</th></tr></thead><tbody>
            {result.publications.map((item) => <tr key={item.id}>
              <th scope="row">v{item.version}</th><td>{item.status.toLowerCase().replaceAll("_", " ")}</td>
              <td>{displayDate(item.publishedAt, result.council.timezone)}</td>
              <td><Link className="table-link" href={`?run=${item.reportRunId}`}>View report</Link></td>
              <td>{item.reason ?? "—"}</td>
            </tr>)}
          </tbody></table></div>
        </details>
      ) : null}

      {run ? (
        <>
          <section className="workspace-section workspace-section--spaced" aria-labelledby="preview-title">
            <div className="section-heading"><h2 id="preview-title">Selected preview</h2><span className="status-pill">{run.status.replaceAll("_", " ").toLowerCase()}</span></div>
            <div className="table-scroll"><table className="overview-table"><tbody>
              <tr><th scope="row">Generated</th><td>{displayDate(run.startedAt, result.council.timezone)}</td></tr>
              <tr><th scope="row">Accepted school revisions</th><td>{sources.length.toLocaleString("en-KE")}</td></tr>
              <tr><th scope="row">Required schools</th><td>{String(manifest.requiredSchoolCount ?? "—")}</td></tr>
              <tr><th scope="row">Accepted required schools</th><td>{String(manifest.acceptedRequiredSchoolCount ?? "—")}</td></tr>
              <tr><th scope="row">Outstanding required schools</th><td>{String(manifest.outstandingRequiredSchools instanceof Array ? manifest.outstandingRequiredSchools.length : 0)}</td></tr>
            </tbody></table></div>
            <p className="form-notice" role="status">The results used for this review are fixed. If marks need to change, prepare a new preview after the school revisions are updated.</p>
          </section>

          <section className="workspace-section workspace-section--spaced" aria-labelledby="grade-summary-title">
            <div className="section-heading"><h2 id="grade-summary-title">Grade performance</h2><p>One independent cohort at a time</p></div>
            <ReportGradeSelector
              key={run.selectedGradeId ?? ""}
              baseHref={`/workspace/councils/${councilId}/assessments/${assessmentId}/reports`}
              runId={run.id}
              selectedGradeId={run.selectedGradeId ?? ""}
              grades={gradeOptions}
            />
            {selectedGrade ? <p className="form-help">All performance tables, learner ranks and downloads below are limited to {selectedGrade.label}. No results or averages from other grades are included.</p> : <p className="empty-state">No grade-level results are available in this report.</p>}
            {selectedGrade ? <div className="table-scroll"><table className="report-stat-table report-stat-table--grades"><thead><tr><th scope="col">Grade</th><th scope="col">Candidates</th><th scope="col">Complete</th><th scope="col">Incomplete</th><th scope="col">Rank eligible</th><th scope="col">Mean total</th></tr></thead><tbody>
              <tr><th scope="row">{selectedGrade.label}</th><td>{selectedGrade.candidateCount.toLocaleString("en-KE")}</td><td>{measure(gradeAggregates, "GRADE", selectedGrade.id, "complete_candidate_count")}</td><td>{measure(gradeAggregates, "GRADE", selectedGrade.id, "incomplete_candidate_count")}</td><td>{measure(gradeAggregates, "GRADE", selectedGrade.id, "rank_eligible_count")}</td><td>{measure(gradeAggregates, "GRADE", selectedGrade.id, "total_mean")}</td></tr>
            </tbody></table></div> : null}
          </section>

          {selectedGrade && analyticsGradeGroups.length ? (
            <section className="workspace-section workspace-section--spaced" aria-labelledby="analytics-summary-title">
              <div className="section-heading"><h2 id="analytics-summary-title">Analytical performance</h2><p>Versioned grade-level analysis</p></div>
              <p className="form-help">
                Candidate averages include only candidates with a valid recorded mark in every required learning area and comparable maximum marks across those areas. Learning-area means use recorded marks only. Existing official totals and ranks remain governed by the consolidation rules above.
                {analyticsProfile && typeof analyticsProfile.rubricVersion === "number" && Array.isArray(analyticsProfile.gradeBands) && analyticsProfile.gradeBands.length > 0 ? ` Rubric version ${analyticsProfile.rubricVersion} supplies the learning-area grade bands.` : " No applicable active rubric bands were available for this score scale when the preview was generated."}
              </p>
              <div className="table-scroll"><table className="report-stat-table">
                <thead><tr><th scope="col">Eligible for average</th><th scope="col">Not eligible</th><th scope="col">Mean average</th><th scope="col">Median</th><th scope="col">Population SD</th><th scope="col">Highest</th><th scope="col">Lowest</th></tr></thead>
                <tbody><tr>
                  <td>{analyticsMeasure("analytics_eligible_candidate_count")}</td>
                  <td>{analyticsMeasure("analytics_incomplete_candidate_count")}</td>
                  <td>{analyticsMeasure("candidate_average_mean")}</td>
                  <td>{analyticsMeasure("candidate_average_median")}</td>
                  <td>{analyticsMeasure("candidate_average_population_sd")}</td>
                  <td>{analyticsMeasure("candidate_average_highest")}</td>
                  <td>{analyticsMeasure("candidate_average_lowest")}</td>
                </tr></tbody>
              </table></div>
              {analyticsGradeGroups.some((item) => item.measureCode.startsWith("performance_band_") && item.measureCode.endsWith("_count")) ? (
                <div className="table-scroll"><table className="report-stat-table">
                  <thead><tr><th scope="col">Performance band</th><th scope="col">Candidates</th><th scope="col">Share of eligible cohort</th></tr></thead>
                  <tbody>{(["HIGH", "UPPER_MID", "LOWER_MID", "LOW"] as const).map((code) => {
                    const count = analyticsMeasure(`performance_band_${code.toLowerCase()}_count`);
                    if (count === "—") return null;
                    return <tr key={code}><th scope="row">{({ HIGH: "High", UPPER_MID: "Upper-Mid", LOWER_MID: "Lower-Mid", LOW: "Low" } as const)[code]}</th><td>{count}</td><td>{analyticsMeasure(`performance_band_${code.toLowerCase()}_percentage`)}%</td></tr>;
                  })}</tbody>
                </table></div>
              ) : <p className="form-help">Performance bands are not applied because this grade does not use the verified eight-point LUTASO analytical profile.</p>}
              {analyticsGenderGroups.length ? <div className="table-scroll"><table className="report-stat-table">
                <thead><tr><th scope="col">Gender</th><th scope="col">Candidates</th><th scope="col">Eligible</th><th scope="col">Mean candidate average</th></tr></thead>
                <tbody>{analyticsGenderGroups.map((item, index) => <tr key={index}>
                  <th scope="row">{String(item.groupingKey.genderCode ?? "Not recorded").replaceAll("_", " ").toLowerCase()}</th>
                  <td>{gradeAggregates.find((candidate) => candidate.groupingKey.scope === "ANALYTICS_GENDER" && candidate.groupingKey.genderCode === item.groupingKey.genderCode && candidate.measureCode === "analytics_gender_candidate_count")?.value ?? "—"}</td>
                  <td>{gradeAggregates.find((candidate) => candidate.groupingKey.scope === "ANALYTICS_GENDER" && candidate.groupingKey.genderCode === item.groupingKey.genderCode && candidate.measureCode === "analytics_gender_eligible_count")?.value ?? "—"}</td>
                  <td>{item.value ?? "—"}</td>
                </tr>)}</tbody>
              </table></div> : null}
              {analyticsAreaGroups.length ? <div className="table-scroll"><table className="report-stat-table">
                <thead><tr><th scope="col">Learning area</th><th scope="col">Recorded mean</th><th scope="col">Recorded denominator</th><th scope="col">Male mean</th><th scope="col">Female mean</th></tr></thead>
                <tbody>{analyticsAreaGroups.map((item, index) => {
                  const byGender = (gender: string) => gradeAggregates.find((candidate) =>
                    candidate.groupingKey.scope === "ANALYTICS_LEARNING_AREA" &&
                    candidate.groupingKey.areaId === item.groupingKey.areaId &&
                    candidate.groupingKey.genderCode === gender &&
                    candidate.measureCode === "analytics_area_gender_mean")?.value ?? "—";
                  return <tr key={index}><th scope="row">{String(item.groupingKey.areaName ?? item.groupingKey.areaCode ?? "—")}</th>
                    <td>{item.value ?? "—"}</td>
                    <td>{gradeAggregates.find((candidate) => candidate.groupingKey.scope === "ANALYTICS_LEARNING_AREA" && candidate.groupingKey.areaId === item.groupingKey.areaId && candidate.measureCode === "analytics_learning_area_recorded_count")?.value ?? "—"}</td>
                    <td>{byGender("MALE")}</td><td>{byGender("FEMALE")}</td>
                  </tr>;
                })}</tbody>
              </table></div> : null}
              {analyticsGradeBands.length && analyticsAreaGroups.length ? (
                <div className="table-scroll">
                  <table className="report-stat-table">
                    <thead><tr>
                      <th scope="col">Learning area</th>
                      {analyticsGradeBands.map((band) => <th scope="col" key={String(band.code)}>{String(band.label)}</th>)}
                    </tr></thead>
                    <tbody>{analyticsAreaGroups.map((area, index) => (
                      <tr key={index}>
                        <th scope="row">{String(area.groupingKey.areaName ?? area.groupingKey.areaCode ?? "—")}</th>
                        {analyticsGradeBands.map((band) => {
                          const code = String(band.code).toLowerCase();
                          const count = gradeAggregates.find((item) =>
                            item.groupingKey.scope === "ANALYTICS_LEARNING_AREA" &&
                            item.groupingKey.areaId === area.groupingKey.areaId &&
                            item.measureCode === "rubric_band_" + code + "_count")?.value ?? "—";
                          const share = gradeAggregates.find((item) =>
                            item.groupingKey.scope === "ANALYTICS_LEARNING_AREA" &&
                            item.groupingKey.areaId === area.groupingKey.areaId &&
                            item.measureCode === "rubric_band_" + code + "_percentage")?.value;
                          return <td key={code}>{count}{share === null || share === undefined ? "" : ` (${Number(share).toFixed(1)}%)`}</td>;
                        })}
                      </tr>
                    ))}</tbody>
                  </table>
                </div>
              ) : null}
            </section>
          ) : null}

          {selectedGrade && run.analyticsAvailable ? (
            <AnalyticsTopPerformersTable
              entries={run.analyticsTopPerformers}
              gradeLabel={selectedGrade.label}
            />
          ) : null}

          <section className="workspace-section workspace-section--spaced" aria-labelledby="report-narrative-title">
            <div className="section-heading"><h2 id="report-narrative-title">Report narrative</h2><p>Versioned commentary, separate from calculated results</p></div>
            {(run.status === "PREVIEW_COMPLETE" || (run.status === "SUBMITTED_FOR_REVIEW" && run.approvals.length === 0)) && result.canApprove ? (
              <form action={saveCouncilReportNarrative} className="admin-form-wrap">
                <input type="hidden" name="councilId" value={councilId} />
                <input type="hidden" name="assessmentId" value={assessmentId} />
                <input type="hidden" name="reportRunId" value={run.id} />
                <p className="form-help">Add the council&apos;s introduction, interpretation and recommendations. This text is versioned separately and cannot change marks, totals, averages or ranks. Narrative revisions are versioned separately. Editing locks after a review decision is recorded.</p>
                <label className="form-label" htmlFor="report-narrative">Narrative</label>
                <textarea id="report-narrative" name="content" rows={7} maxLength={5000} defaultValue={run.narrative?.content ?? ""} />
                <p className="field-hint">{(run.narrative?.content ?? "").length.toLocaleString("en-KE")} / 5,000 characters in the saved version</p>
                <button className="primary-button" type="submit">Save narrative revision</button>
              </form>
            ) : (
              <div className="admin-form-wrap">
                {run.narrative?.content ? <p className="report-narrative-content">{run.narrative.content}</p> : <p className="empty-state">No introduction or commentary has been added to this report.</p>}
                {run.narrative ? <p className="field-hint">Narrative revision {run.narrative.version} · {displayDate(run.narrative.editedAt, result.council.timezone)}</p> : null}
              </div>
            )}
          </section>

          {(run.status === "APPROVED" || run.status === "PUBLISHED") ? (
            <section className="workspace-section workspace-section--spaced" aria-labelledby="report-export-title">
              <div className="section-heading"><h2 id="report-export-title">Export approved report</h2><p>Prepared from the approved assessment results</p></div>
              <div className="admin-form-wrap">
                <p className="form-help">Exports are available only after approval. Each download is checked against the approved results and recorded for accountability.</p>
                {run.selectedGradeId && run.selectedGradeLabel ? <div className="workspace-actions" aria-label={`Export ${run.selectedGradeLabel} report`}>
                  <a className="secondary-button" href={`/api/councils/${councilId}/assessments/${assessmentId}/reports/${run.id}/export?format=pdf&grade=${run.selectedGradeId}`}>Download PDF · {run.selectedGradeLabel}</a>
                  <a className="secondary-button" href={`/api/councils/${councilId}/assessments/${assessmentId}/reports/${run.id}/export?format=xlsx&grade=${run.selectedGradeId}`}>Download Excel · {run.selectedGradeLabel}</a>
                  <a className="secondary-button" href={`/api/councils/${councilId}/assessments/${assessmentId}/reports/${run.id}/export?format=docx&grade=${run.selectedGradeId}`}>Download Word · {run.selectedGradeLabel}</a>
                </div> : <p className="empty-state">Exports become available when the report contains grade-level candidate results.</p>}
                {gradeOptions.length > 1 ? (
                  <div className="workspace-section workspace-section--subtle" aria-labelledby="all-grades-export-title">
                    <div className="section-heading"><h3 id="all-grades-export-title">Complete assessment export</h3><p>All grades · kept separate</p></div>
                    <p className="form-help">Download one file containing every grade. Each grade has its own section (PDF/Word) or worksheets (Excel); candidates, totals, averages and ranks are never combined across grades.</p>
                    <div className="workspace-actions" aria-label="Export all grades">
                      <a className="secondary-button" href={`/api/councils/${councilId}/assessments/${assessmentId}/reports/${run.id}/export?format=pdf&grade=all`}>Download all grades · PDF</a>
                      <a className="secondary-button" href={`/api/councils/${councilId}/assessments/${assessmentId}/reports/${run.id}/export?format=xlsx&grade=all`}>Download all grades · Excel</a>
                      <a className="secondary-button" href={`/api/councils/${councilId}/assessments/${assessmentId}/reports/${run.id}/export?format=docx&grade=all`}>Download all grades · Word</a>
                    </div>
                  </div>
                ) : null}
                <div className="workspace-section workspace-section--subtle" aria-labelledby="saved-artifacts-title">
                  <div className="section-heading"><h3 id="saved-artifacts-title">Saved exports</h3><p>{run.artifacts.length} stored artifact{run.artifacts.length === 1 ? "" : "s"}</p></div>
                  {run.artifacts.length ? (
                    <div className="table-scroll"><table><thead><tr><th scope="col">Format</th><th scope="col">Grade scope</th><th scope="col">Generated</th><th scope="col">File</th></tr></thead><tbody>
                      {run.artifacts.map((artifact) => <tr key={artifact.id}><th scope="row">{artifact.format.toUpperCase()}</th><td>{artifact.gradeLabel ?? "Legacy all-grade export"}</td><td>{displayDate(artifact.generatedAt, result.council.timezone)}</td><td><a className="table-link" href={`/api/councils/${councilId}/assessments/${assessmentId}/reports/${run.id}/artifacts/${artifact.id}`}>Download saved file</a></td></tr>)}
                    </tbody></table></div>
                  ) : <p className="empty-state">No saved exports yet. Generate a PDF, Excel or Word file to add it to this report&apos;s artifact history.</p>}
                </div>
              </div>
            </section>
          ) : null}

          <section className="workspace-section workspace-section--spaced" aria-labelledby="report-lifecycle-title">
            <div className="section-heading"><h2 id="report-lifecycle-title">Review and publication</h2><span className="status-pill">{run.status.replaceAll("_", " ").toLowerCase()}</span></div>
            <div className="table-scroll"><table className="overview-table"><tbody>
              <tr><th scope="row">Generated by</th><td><code>{run.requestedBy.slice(0, 8)}</code></td></tr>
              <tr><th scope="row">Review decisions</th><td>{run.approvals.length.toLocaleString("en-KE")}</td></tr>
              <tr><th scope="row">Current official version</th><td>{currentPublication ? `v${currentPublication.version}` : "Not yet published"}</td></tr>
            </tbody></table></div>

            {run.status === "PREVIEW_COMPLETE" && result.canApprove ? (
              <form action={submitCouncilReportForReview} className="admin-form-wrap">
                <input type="hidden" name="councilId" value={councilId} />
                <input type="hidden" name="assessmentId" value={assessmentId} />
                <input type="hidden" name="reportRunId" value={run.id} />
                <p className="form-help">Submit these consolidated results for council review. A council user with approval permission may approve it, including the user who generated it.</p>
                <button className="primary-button" type="submit">Submit for council review</button>
              </form>
            ) : null}

            {run.status === "SUBMITTED_FOR_REVIEW" && run.canReviewSelectedRun ? (
              <div className="admin-form-wrap">
                <p className="form-help">Review the source coverage and candidate results above before deciding. The decision will be recorded against this report and attributed to your council account. The generator may approve their own report if they hold the approval permission.</p>
                <form action={decideCouncilReportReview}>
                  <input type="hidden" name="councilId" value={councilId} />
                  <input type="hidden" name="assessmentId" value={assessmentId} />
                  <input type="hidden" name="reportRunId" value={run.id} />
                  <input type="hidden" name="decision" value="APPROVED" />
                  <button id="approve-council-report" className="primary-button" type="submit">Approve report</button>
                </form>
                <form action={decideCouncilReportReview} className="admin-form-wrap">
                  <input type="hidden" name="councilId" value={councilId} />
                  <input type="hidden" name="assessmentId" value={assessmentId} />
                  <input type="hidden" name="reportRunId" value={run.id} />
                  <input type="hidden" name="decision" value="RETURNED" />
                  <label className="form-label" htmlFor="return-reason">Reason for returning</label>
                  <textarea id="return-reason" name="reason" minLength={5} maxLength={1000} required rows={3} />
                  <button className="secondary-button" type="submit">Return for correction</button>
                </form>
                <form action={decideCouncilReportReview} className="admin-form-wrap">
                  <input type="hidden" name="councilId" value={councilId} />
                  <input type="hidden" name="assessmentId" value={assessmentId} />
                  <input type="hidden" name="reportRunId" value={run.id} />
                  <input type="hidden" name="decision" value="REJECTED" />
                  <label className="form-label" htmlFor="reject-reason">Reason for rejection</label>
                  <textarea id="reject-reason" name="reason" minLength={5} maxLength={1000} required rows={3} />
                  <button className="secondary-button" type="submit">Reject report</button>
                </form>
              </div>
            ) : null}

            {run.status === "SUBMITTED_FOR_REVIEW" && !result.canApprove ? (
              <p className="form-help">Your current council role does not permit report approval.</p>
            ) : null}

            {run.status === "APPROVED" && result.canPublish ? (
              <form action={publishCouncilReport} className="admin-form-wrap">
                <input type="hidden" name="councilId" value={councilId} />
                <input type="hidden" name="assessmentId" value={assessmentId} />
                <input type="hidden" name="reportRunId" value={run.id} />
                {currentPublication ? <input type="hidden" name="supersedesPublicationId" value={currentPublication.id} /> : null}
                {currentPublication ? (
                  <>
                    <p className="form-help">Publishing this corrected report will replace current version v{currentPublication.version}. The previous version remains available as a superseded record.</p>
                    <label className="form-label" htmlFor="supersession-reason">Correction and supersession reason</label>
                    <textarea id="supersession-reason" name="reason" minLength={5} maxLength={1000} required rows={3} />
                  </>
                ) : (
                  <>
                    <p className="form-help">This will make the approved results the official council report, version 1.</p>
                    <label className="form-label" htmlFor="publication-reason">Publication note (optional)</label>
                    <textarea id="publication-reason" name="reason" maxLength={1000} rows={2} />
                  </>
                )}
                <button id="publish-council-report" className="primary-button" type="submit">Publish official report</button>
              </form>
            ) : null}

            {run.approvals.length ? (
              <div className="table-scroll">
                <h3>Review decision history</h3>
                <table><thead><tr><th scope="col">Decision</th><th scope="col">Reviewer</th><th scope="col">Date</th><th scope="col">Reason</th></tr></thead><tbody>
                  {run.approvals.map((approval) => <tr key={approval.id}>
                    <th scope="row">{approval.decision.toLowerCase()}</th><td><code>{approval.approvedBy.slice(0, 8)}</code></td>
                    <td>{displayDate(approval.approvedAt, result.council.timezone)}</td><td>{approval.reason ?? "—"}</td>
                  </tr>)}
                </tbody></table>
              </div>
            ) : null}
          </section>

          {outstanding.length ? (
            <details className="workspace-section workspace-section--spaced report-collapsible" aria-labelledby="outstanding-title">
              <summary className="section-heading"><h2 id="outstanding-title">Outstanding required schools</h2><p>Not included in accepted candidate data</p></summary>
              <div className="table-scroll"><table><thead><tr><th scope="col">School</th><th scope="col">Participation</th><th scope="col">Submission</th></tr></thead><tbody>
                {outstanding.map((item, index) => <tr key={index}><th scope="row">{String(item.schoolName ?? "Unknown school")}</th><td>{String(item.participationStatus ?? "—").toLowerCase()}</td><td>{String(item.submissionStatus ?? "—").toLowerCase()}</td></tr>)}
              </tbody></table></div>
            </details>
          ) : null}

          <details className="workspace-section workspace-section--spaced report-collapsible" aria-labelledby="geography-coverage-title">
            <summary className="section-heading"><h2 id="geography-coverage-title">Assessment-time geography coverage</h2><p>All accepted and active school participations</p></summary>
            <p className="form-help">Coverage is based on each school&apos;s geography recorded when the assessment opened. Schools with incomplete or unavailable geography remain unclassified; current school locations are not substituted into an earlier assessment.</p>
            {hasGeographyCoverageManifest ? (
              <div className="table-scroll"><table className="report-stat-table report-stat-table--coverage"><thead><tr><th scope="col">Geography recorded</th><th scope="col">Participating schools</th></tr></thead><tbody>
                {["COMPLETE", "INCOMPLETE", "UNASSIGNED", "INVALID", "LEGACY_UNAVAILABLE"].map((status) => (
                  <tr key={status}><th scope="row">{status.replaceAll("_", " ").toLowerCase()}</th><td>{(geographySchoolCounts[status] ?? 0).toLocaleString("en-KE")}</td></tr>
                ))}
                <tr><th scope="row">Total participations</th><td>{geographySources.length.toLocaleString("en-KE")}</td></tr>
              </tbody></table></div>
            ) : <p className="empty-state">This older report does not include the geography details needed to group schools into historical zones or clusters.</p>}
          </details>

          <details className="workspace-section workspace-section--spaced report-collapsible" aria-labelledby="zone-summary-title">
            <summary className="section-heading"><h2 id="zone-summary-title">Zone results</h2><p>{run.selectedGradeLabel} only · assessment-time zone</p></summary>
            {zoneGroups.length ? (
              <div className="table-scroll"><table className="report-stat-table report-stat-table--zones"><thead><tr><th scope="col">Region</th><th scope="col">County</th><th scope="col">Subcounty</th><th scope="col">Zone</th><th scope="col">Candidates</th><th scope="col">Complete</th><th scope="col">Incomplete</th><th scope="col">Rank eligible</th><th scope="col">Mean total</th></tr></thead><tbody>
                {zoneGroups.map((item, index) => <tr key={index}>
                  <td>{String(item.groupingKey.regionName ?? "—")}</td><td>{String(item.groupingKey.countyName ?? "—")}</td><td>{String(item.groupingKey.subcountyName ?? "—")}</td>
                  <th scope="row">{String(item.groupingKey.zoneName ?? item.groupingKey.zoneCode ?? "—")}</th><td>{item.value ?? "—"}</td>
                  <td>{geographyMeasure(gradeAggregates, item, "ZONE_GRADE", "complete_candidate_count")}</td><td>{geographyMeasure(gradeAggregates, item, "ZONE_GRADE", "incomplete_candidate_count")}</td>
                  <td>{geographyMeasure(gradeAggregates, item, "ZONE_GRADE", "rank_eligible_count")}</td><td>{geographyMeasure(gradeAggregates, item, "ZONE_GRADE", "total_mean")}</td>
                </tr>)}
              </tbody></table></div>
            ) : <p className="empty-state">No candidates with complete assessment-time geography are available for zone reporting.</p>}
          </details>

          <details className="workspace-section workspace-section--spaced report-collapsible" aria-labelledby="cluster-summary-title">
            <summary className="section-heading"><h2 id="cluster-summary-title">Cluster results</h2><p>{run.selectedGradeLabel} only · assessment-time cluster</p></summary>
            {clusterGroups.length ? (
              <div className="table-scroll"><table className="report-stat-table report-stat-table--clusters"><thead><tr><th scope="col">County</th><th scope="col">Subcounty</th><th scope="col">Zone</th><th scope="col">Cluster</th><th scope="col">Candidates</th><th scope="col">Complete</th><th scope="col">Incomplete</th><th scope="col">Rank eligible</th><th scope="col">Mean total</th></tr></thead><tbody>
                {clusterGroups.map((item, index) => <tr key={index}>
                  <td>{String(item.groupingKey.countyName ?? "—")}</td><td>{String(item.groupingKey.subcountyName ?? "—")}</td><td>{String(item.groupingKey.zoneName ?? "—")}</td>
                  <th scope="row">{String(item.groupingKey.clusterName ?? item.groupingKey.clusterCode ?? "—")}</th><td>{item.value ?? "—"}</td>
                  <td>{geographyMeasure(gradeAggregates, item, "CLUSTER_GRADE", "complete_candidate_count")}</td><td>{geographyMeasure(gradeAggregates, item, "CLUSTER_GRADE", "incomplete_candidate_count")}</td>
                  <td>{geographyMeasure(gradeAggregates, item, "CLUSTER_GRADE", "rank_eligible_count")}</td><td>{geographyMeasure(gradeAggregates, item, "CLUSTER_GRADE", "total_mean")}</td>
                </tr>)}
              </tbody></table></div>
            ) : <p className="empty-state">No candidates with complete assessment-time geography are available for cluster reporting.</p>}
          </details>

          <details className="workspace-section workspace-section--spaced report-collapsible" aria-labelledby="unclassified-geography-title">
            <summary className="section-heading"><h2 id="unclassified-geography-title">Unclassified candidate results</h2><p>Excluded from zone and cluster aggregates</p></summary>
            <p className="form-help">These are the unclassified candidates in {run.selectedGradeLabel}. They are excluded from this grade&apos;s zone and cluster groupings only.</p>
            {unclassifiedGroups.length ? (
              <div className="table-scroll"><table className="report-stat-table report-stat-table--unclassified"><thead><tr><th scope="col">Geography status</th><th scope="col">Candidates</th><th scope="col">Complete</th><th scope="col">Incomplete</th></tr></thead><tbody>
                {unclassifiedGroups.map((item, index) => <tr key={index}><th scope="row">{String(item.groupingKey.geographyStatus ?? "unknown").replaceAll("_", " ").toLowerCase()}</th>
                  <td>{item.value ?? "—"}</td>
                  <td>{geographyMeasure(gradeAggregates, item, "GEOGRAPHY_UNCLASSIFIED_GRADE", "complete_candidate_count")}</td>
                  <td>{geographyMeasure(gradeAggregates, item, "GEOGRAPHY_UNCLASSIFIED_GRADE", "incomplete_candidate_count")}</td></tr>)}
              </tbody></table></div>
            ) : <p className="empty-state">All accepted candidates have complete assessment-time geography.</p>}
          </details>



          <details className="workspace-section workspace-section--spaced report-collapsible" aria-labelledby="school-summary-title">
            <summary className="section-heading"><h2 id="school-summary-title">School results</h2><p>{run.selectedGradeLabel} only</p></summary>
            <div className="table-scroll"><table className="report-stat-table report-stat-table--schools"><thead><tr><th scope="col">School</th><th scope="col">Candidates</th><th scope="col">Complete</th><th scope="col">Incomplete</th><th scope="col">Mean total</th></tr></thead><tbody>
              {schoolGroups.map((item, index) => <tr key={index}><th scope="row">{String(item.groupingKey.schoolName ?? "Unknown school")}</th><td>{item.value ?? "—"}</td><td>{gradeAggregates.find((x) => x.groupingKey.scope === "SCHOOL_GRADE" && x.groupingKey.schoolId === item.groupingKey.schoolId && x.groupingKey.gradeId === item.groupingKey.gradeId && x.measureCode === "complete_candidate_count")?.value ?? "—"}</td><td>{gradeAggregates.find((x) => x.groupingKey.scope === "SCHOOL_GRADE" && x.groupingKey.schoolId === item.groupingKey.schoolId && x.groupingKey.gradeId === item.groupingKey.gradeId && x.measureCode === "incomplete_candidate_count")?.value ?? "—"}</td><td>{gradeAggregates.find((x) => x.groupingKey.scope === "SCHOOL_GRADE" && x.groupingKey.schoolId === item.groupingKey.schoolId && x.groupingKey.gradeId === item.groupingKey.gradeId && x.measureCode === "total_mean")?.value ?? "—"}</td></tr>)}
            </tbody></table></div>
          </details>

          <details className="workspace-section workspace-section--spaced report-collapsible" aria-labelledby="area-summary-title">
            <summary className="section-heading"><h2 id="area-summary-title">Learning-area analysis</h2><p>{run.selectedGradeLabel} only · recorded marks in the mean denominator</p></summary>
            <div className="table-scroll"><table className="report-stat-table report-stat-table--areas"><thead><tr><th scope="col">Learning area</th><th scope="col">Mean</th><th scope="col">Recorded</th><th scope="col">Exempt</th><th scope="col">Not assessed</th><th scope="col">Missing</th><th scope="col">Invalid</th></tr></thead><tbody>
              {areaGroups.map((item, index) => {
                const key = (code: string) => gradeAggregates.find((x) => x.groupingKey.scope === "LEARNING_AREA" && x.groupingKey.areaId === item.groupingKey.areaId && x.groupingKey.gradeId === item.groupingKey.gradeId && x.measureCode === code)?.value ?? "—";
                return <tr key={index}><th scope="row">{String(item.groupingKey.areaName ?? item.groupingKey.areaCode ?? "—")}</th><td>{item.value ?? "—"}</td><td>{key("recorded_count")}</td><td>{key("exempt_count")}</td><td>{key("not_assessed_count")}</td><td>{key("missing_count")}</td><td>{key("invalid_count")}</td></tr>;
              })}
            </tbody></table></div>
          </details>

          {genderGroups.length ? <details className="workspace-section workspace-section--spaced report-collapsible">
            <summary className="section-heading"><h2>Gender analysis</h2><p>{run.selectedGradeLabel} only</p></summary>
            <div className="table-scroll"><table className="report-stat-table"><thead><tr><th scope="col">Gender</th><th scope="col">Learners</th><th scope="col">Mean total</th></tr></thead><tbody>
              {genderGroups.map((item, index) => <tr key={index}><th scope="row">{String(item.groupingKey.genderLabel ?? "Not recorded")}</th><td>{gradeAggregates.find((candidate) => candidate.groupingKey.scope === "GENDER_GRADE" && candidate.groupingKey.gradeId === item.groupingKey.gradeId && candidate.groupingKey.genderCode === item.groupingKey.genderCode && candidate.measureCode === "candidate_count")?.value ?? "—"}</td><td>{item.value ?? "—"}</td></tr>)}
            </tbody></table></div>
          </details> : null}

          {streamGroups.length ? <details className="workspace-section workspace-section--spaced report-collapsible">
            <summary className="section-heading"><h2>Stream analysis</h2><p>{run.selectedGradeLabel} only</p></summary>
            <div className="table-scroll"><table className="report-stat-table"><thead><tr><th scope="col">Stream</th><th scope="col">Learners</th><th scope="col">Mean total</th></tr></thead><tbody>
              {streamGroups.map((item, index) => <tr key={index}><th scope="row">{String(item.groupingKey.streamName ?? "Not assigned")}</th><td>{gradeAggregates.find((candidate) => candidate.groupingKey.scope === "STREAM_GRADE" && candidate.groupingKey.gradeId === item.groupingKey.gradeId && candidate.groupingKey.streamId === item.groupingKey.streamId && candidate.measureCode === "candidate_count")?.value ?? "—"}</td><td>{item.value ?? "—"}</td></tr>)}
            </tbody></table></div>
          </details> : null}

          {run.learningAreaRankings.length ? <LearningAreaRankingTable rankings={run.learningAreaRankings} gradeLabel={run.selectedGradeLabel ?? "Selected grade"} /> : null}

          <details id="candidate-results-view" className="workspace-section workspace-section--spaced report-collapsible" aria-labelledby="candidate-title">
            <summary className="section-heading"><h2 id="candidate-title">Candidate mark sheet · {run.selectedGradeLabel}</h2><p>{run.candidateRowsTotal.toLocaleString("en-KE")} learners</p></summary>
            <p className="field-hint">One learner per row. Learning-area headings use three-letter codes; hover or focus a heading to see its full name. Scores are shown as recorded. EX = exempt, N/A = not assessed, M = missing, INV = invalid.</p>
            <div className="table-scroll candidate-sheet-scroll"><table className="report-candidate-sheet"><thead><tr>
              <th scope="col">Candidate no.</th><th scope="col">Learner</th><th scope="col">School</th>
              {candidateAreas.map((area) => <th scope="col" key={area.id}><abbr title={area.name} aria-label={area.name}>{(area.code.trim().slice(0, 3) || area.name.trim().slice(0, 3)).toUpperCase()}</abbr></th>)}
              <th scope="col" className="numeric">Total</th><th scope="col" className="numeric">Average</th><th scope="col" className="numeric">Analytical avg.</th><th scope="col" className="numeric">Analytical rank</th><th scope="col" className="numeric">Rank</th>
            </tr></thead><tbody>
              {run.candidates.map((candidate) => <tr key={candidate.candidateNumber ?? `${candidate.gradeId}-${candidate.learnerName}`} data-grade-id={candidate.gradeId}>
                <td title={candidate.candidateNumber ?? ""}>{candidate.candidateNumber ?? "—"}</td>
                <th scope="row" title={candidate.learnerName} aria-label={candidate.learnerName}>{candidate.learnerName}</th>
                <td title={candidate.schoolName}>{candidate.schoolName}</td>
                {candidateAreas.map((column) => {
                  const area = candidate.learningAreas.find((item) => item.id === column.id);
                  const score = area?.markState === "RECORDED" && area.numericMark !== null ? area.numericMark
                    : area?.markState === "EXEMPT" ? "EX"
                    : area?.markState === "NOT_ASSESSED" ? "N/A"
                    : area?.markState === "INVALID" ? "INV"
                    : area?.markState === "MISSING" ? "M" : "—";
                  return <td key={column.id} className="numeric" title={`${column.name}: ${area?.markState ?? "unavailable"}`}>{score}</td>;
                })}
                <td className="numeric">{candidate.total ?? (candidate.partialRecordedTotal ? `Partial: ${candidate.partialRecordedTotal}` : "—")}</td>
                <td className="numeric">{candidate.average ?? "—"}</td>
                <td className="numeric" title={candidate.analyticsEligible ? "Calculated from all required learning areas on a comparable score scale" : "Not eligible for analytical average"}>{candidate.analyticsAverage ?? "—"}</td>
                <td className="numeric">{candidate.analyticsRank ?? "—"}</td>
                <td className="numeric">{candidate.rankEligible ? candidate.rank ?? "—" : "—"}</td>
              </tr>)}
            </tbody></table></div>
            {run.candidates.length === 0 ? <p className="empty-state">No candidate rows are available for this grade.</p> : null}
            <div className="workspace-actions" aria-label="Candidate result pagination">
              <p className="field-hint">Page {run.candidatePage.toLocaleString("en-KE")} of {run.candidatePageCount.toLocaleString("en-KE")} · {run.candidatePageSize.toLocaleString("en-KE")} learners per page</p>
              {run.candidatePage > 1 ? <Link className="secondary-button" href={`?run=${run.id}&grade=${run.selectedGradeId}&page=${run.candidatePage - 1}`} rel="prev">Previous page</Link> : null}
              {run.candidatePage < run.candidatePageCount ? <Link className="secondary-button" href={`?run=${run.id}&grade=${run.selectedGradeId}&page=${run.candidatePage + 1}`} rel="next">Next page</Link> : null}
            </div>
          </details>
        </>
      ) : null}

      <footer className="page-footer"><span>Softflix Assessment Platform</span><Link href={`/workspace/councils/${councilId}/assessments/${assessmentId}`}>Back to assessment</Link></footer>
    </main>
  );
}
