import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { signOut } from "@/app/actions/auth";
import { configureAssessment } from "@/app/actions/assessment-configuration";
import { AssessmentWindowForm } from "./AssessmentWindowForm";
import { ReopenAssessmentConfigurationForm } from "./ReopenAssessmentConfigurationForm";
import { AssessmentLearningAreaForm } from "./AssessmentLearningAreaForm";
import { AssessmentLearningAreaEditForm } from "./AssessmentLearningAreaEditForm";
import { AssessmentSchoolParticipationForm } from "./AssessmentSchoolParticipationForm";
import { AssessmentSchoolWithdrawalForm } from "./AssessmentSchoolWithdrawalForm";
import { selectAssessmentCurriculumRubric } from "@/app/actions/assessment-rubrics";
import { RubricOverrideEditor } from "./RubricOverrideEditor";
import { getCouncilAssessmentWorkspace } from "@/lib/assessments/server";
import { closeCouncilAssessment, openCouncilAssessment } from "@/app/actions/assessment-lifecycle";
import { acceptCouncilSubmission, returnCouncilSubmission, verifyCouncilSubmission } from "@/app/actions/council-submissions";

export const metadata: Metadata = { title: "Assessment configuration" };

function localDateTime(value: Date | null, timeZone: string): string {
  if (!value) return "";
  const parts = new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(value);
  const fields = Object.fromEntries(parts.map((part) => [part.type, part.value]));
  return `${fields.year}-${fields.month}-${fields.day}T${fields.hour}:${fields.minute}`;
}

const messages: Record<string, string> = {
  forbidden: "Your council membership does not permit this action.",
  not_found: "The assessment or council could not be found.",
  locked: "This assessment is no longer a draft. Its configuration is locked.",
  invalid_grade: "The selected grade does not belong to this assessment.",
  duplicate_area: "That learning area already exists for this grade.",
  invalid_area: "Enter a valid learning area name. Names must contain between 2 and 100 characters.",
  invalid_scoring: "Enter a maximum mark greater than zero with no more than three decimal places.",
  invalid_selection: "Select at least one active affiliated school and an eligible assessment grade.",
  participation_conflict: "A selected school previously declined or withdrew from this assessment. Its participation cannot be silently reactivated.",
  invalid_window: "Enter valid opening and closing date-times in the council timezone. Closing must be later than opening.",
  configuration_incomplete: "Configuration is incomplete. Every assessment grade needs at least one learning area, every participating school needs at least one selected grade, every assessment grade must be covered by a school, and an assessment window is required.",
  not_configured: "This assessment is no longer configured. Refresh the page and review its current state.",
  submission_exists: "Configuration cannot be reopened because a school submission or draft results already exist. Use the submission correction workflow instead.",
  pending_imports: "Configuration cannot be reopened while a workbook import is pending. Complete or reject the import first.",
  reopen_conflict: "The assessment changed while configuration was being reopened. Refresh and try again.",
  reopen_failed: "The assessment configuration could not be reopened. No success was recorded; try again.",
  outside_window: "The assessment can only be opened during its scheduled window. It must have reached its opening time and remain before its closing time.",
  no_required_schools: "At least one required participating school is needed before opening.",
  inactive_affiliation: "A required participating school or its council affiliation is no longer active.",
  schools_pending: "Every required school must accept its invitation before the assessment can be opened.",
  missing_learning_areas: "Every selected grade must have at least one active learning area.",
  incomplete_grade_coverage: "Every selected assessment grade must be covered by an accepted participating school.",
  open_failed: "The assessment could not be opened. No success was recorded; check the application logs.",
  geography_snapshot_conflict: "Assessment geography has already been recorded for a participating school. Refresh the assessment; it was not opened.",
  not_open: "Only an open assessment can be closed.",
  missing_close_time: "The assessment has no configured closing time. It cannot be closed automatically.",
  before_close: "The scheduled closing time has not been reached. The assessment remains open.",
  close_failed: "The assessment could not be closed. No success was recorded; check the application logs.",
  save_failed: "The change could not be saved. No success was recorded; check the application logs.",
  rubric_source_unavailable: "That curriculum rubric is no longer verified, effective or valid for this grade and learning area.",
  rubric_source_rights_unapproved: "This curriculum source has not been cleared for reuse. Choose a rights-cleared source or create a council rubric from scratch.",
  invalid_rubric_scope: "Select at least one valid curriculum criterion. Duplicate or unknown criteria are not accepted.",
  rubric_source_invalid: "The verified curriculum rubric contains inconsistent criterion descriptors or numeric bands and cannot be selected.",
  invalid_rubric_definition: "The override is incomplete or invalid. Check criterion codes, performance levels, descriptor matrix and numeric bands.",
  rubric_area_unavailable: "This learning area is not part of the selected draft assessment.",
  rubric_save_failed: "The rubric could not be saved. No success was recorded; try again.",
  submission_unavailable: "This submission or revision is no longer available for the requested review action.",
  submission_not_verified: "Only a verified submission can be accepted.",
  assessment_not_returnable: "A submission can be returned for correction only while the assessment is OPEN and before its closing time.",
  invalid_return_reason: "Enter a return reason between 10 and 500 characters.",
  review_failed: "The council review action could not be completed. No success was recorded; try again."
};

export default async function AssessmentConfigurationPage({
  params, searchParams
}: { params: Promise<{ councilId: string; assessmentId: string }>; searchParams: Promise<{ error?: string; saved?: string; configured?: string; opened?: string; closed?: string; reopened?: string; review?: string; schoolPage?: string; schoolSearch?: string }> }) {
  const [{ councilId, assessmentId }, query] = await Promise.all([params, searchParams]);
  const result = await getCouncilAssessmentWorkspace(councilId, assessmentId, { schoolPage: query.schoolPage, schoolSearch: query.schoolSearch });
  if (result.kind === "unauthenticated") redirect("/login");
  if (result.kind === "profile_missing") redirect("/workspace");
  if (result.kind === "forbidden" || result.kind === "not_found") notFound();

  return (
    <main className="page-shell">
      <header className="topbar">
        <Link className="wordmark" href="/" aria-label="Softflix Assessment Platform home">SOFTFLIX</Link>
        <span className="product-label">Assessment configuration</span>
        <form className="topbar-action" action={signOut}><button className="text-button" type="submit">Sign out</button></form>
      </header>
      {result.kind === "unavailable" ? (
        <section className="page-heading"><p className="eyebrow">ASSESSMENT CONFIGURATION</p><h1>Workspace unavailable</h1><p className="intro">Assessment details could not be loaded. No records have been displayed.</p></section>
      ) : (
        <>
          <nav className="breadcrumb" aria-label="Breadcrumb"><Link href="/workspace">Your workspaces</Link><span>/</span><Link href={`/workspace/councils/${councilId}`}>{result.council.name}</Link><span>/</span><span>{result.assessment.title}</span></nav>
          <section className="page-heading"><p className="eyebrow">ASSESSMENT SETUP · {result.assessment.periodLabel}</p><h1>{result.assessment.title}</h1><p className="intro">Configure learning areas, participating schools and the assessment window. All date-times use {result.council.timezone}.</p>
            {result.canImportWorkbooks ? <p className="form-help"><Link className="table-link" href={`/workspace/councils/${councilId}/assessments/${assessmentId}/imports/new`}>Import consolidated council workbook</Link></p> : null}</section>
          <section className="workspace-section" aria-label="Assessment details">
            <div className="table-scroll"><table className="overview-table"><tbody>
              <tr><th scope="row">Assessment status</th><td><span className="status-pill">{result.assessment.status.toLowerCase().replaceAll("_", " ")}</span></td></tr>
              <tr><th scope="row">Council</th><td>{result.council.name}</td></tr>
              <tr><th scope="row">Time zone</th><td>{result.council.timezone}</td></tr>
              <tr><th scope="row">Participating grades</th><td>{result.assessment.grades.map((grade) => grade.gradeLabel).join(", ") || "None"}</td></tr>
            </tbody></table></div>
          </section>
          <section className="workspace-section workspace-section--spaced" aria-labelledby="rubric-catalogue-title">
            <div className="section-heading"><h2 id="rubric-catalogue-title">Curriculum rubrics</h2><p>Verified source catalogue and assessment history</p></div>
            <p className="form-help">A curriculum rubric is available only when its source is verified, rights-cleared for reuse, matches the exact grade and learning-area code, and is within its effective dates. No generic scale is substituted when a source is missing. Rubric versions already attached to an assessment are immutable.</p>
            {result.assessment.grades.map((grade) => (
              <details className="grade-config" key={grade.id} aria-labelledby={`rubric-grade-${grade.id}`} open={grade.id === result.assessment.grades[0]?.id}>
                <summary className="grade-config-heading"><h3 id={`rubric-grade-${grade.id}`}>{grade.gradeLabel}</h3><span>{grade.areas.length} learning areas · {grade.areas.filter((area) => Boolean(area.rubricCatalogue[0])).length} rights-cleared defaults</span></summary>
                {grade.areas.length ? (
                  <div className="table-scroll"><table>
                    <thead><tr><th scope="col">Learning area</th><th scope="col">Verified curriculum default</th><th scope="col">Rubric structure</th><th scope="col">Assessment versions</th><th scope="col">Draft configuration</th></tr></thead>
                    <tbody>{grade.areas.map((area) => {
                      const rubric = area.rubricCatalogue[0];
                      const criterionGroups = new Map<string, NonNullable<typeof rubric>["criteria"]>();
                      for (const criterion of rubric?.criteria ?? []) {
                        const groupLabel = [criterion.strand || "Uncategorised", criterion.subStrand].filter(Boolean).join(" · ");
                        const group = criterionGroups.get(groupLabel) ?? [];
                        group.push(criterion);
                        criterionGroups.set(groupLabel, group);
                      }
                      return <tr key={area.id}>
                        <th scope="row">{area.name}<span className="status-text"> · {area.code}</span></th>
                        <td>{rubric ? <><strong>{rubric.title}</strong><span className="status-text">Curriculum {rubric.curriculumVersion} · v{rubric.version}</span><a className="table-link" href={rubric.sourceUrl} target="_blank" rel="noreferrer">{rubric.sourceTitle}{rubric.sourcePage ? ` · page ${rubric.sourcePage}` : ""}</a><span className="status-text">Rights: {rubric.rightsStatus.toLowerCase().replaceAll("_", " ")}</span><span className="status-text">Content verified {rubric.verifiedAt ? new Intl.DateTimeFormat("en-KE", { dateStyle: "medium", timeZone: result.council.timezone }).format(rubric.verifiedAt) : "date not recorded"}</span></> : <span className="status-text">No verified current default loaded</span>}</td>
                        <td>{rubric ? <span>{rubric.criteriaCount} criteria · {rubric.performanceLevelCount} performance levels · {rubric.numericBandCount} numeric bands</span> : <span>Not available · rights status: {area.rubricRightsStatus.toLowerCase().replaceAll("_", " ")}</span>}</td>
                        <td>{area.rubricHistory.length ? <div className="admin-form-wrap">{area.rubricHistory.map((entry) => <div key={entry.id}><strong>v{entry.version} · {entry.source === "CURRICULUM_DEFAULT" ? "Curriculum default" : "Council override"}</strong><span className="status-text">{entry.curriculumTitle ? `${entry.curriculumTitle} · curriculum v${entry.curriculumVersion}` : entry.reason ?? "No reason recorded"}</span>{entry.criterionCodes.length ? <span className="status-text">Criteria: {entry.criterionCodes.join(", ")}</span> : null}<span className="status-text">{new Intl.DateTimeFormat("en-KE", { dateStyle: "medium", timeStyle: "short", timeZone: result.council.timezone }).format(entry.createdAt)} · {entry.creatorName}</span></div>)}</div> : <span className="status-text">No rubric version selected</span>}</td>
                        <td>{result.assessment.status === "DRAFT" && result.canConfigure ? (
                          <div className="admin-form-wrap">
                            {rubric && rubric.criteria.length > 0 ? (
                              <form className="admin-form" action={selectAssessmentCurriculumRubric}>
                                <input type="hidden" name="councilId" value={councilId} />
                                <input type="hidden" name="assessmentId" value={assessmentId} />
                                <input type="hidden" name="assessmentLearningAreaId" value={area.id} />
                                <input type="hidden" name="curriculumRubricVersionId" value={rubric.id} />
                                <fieldset className="rubric-criteria-selection">
                                  <legend>Select curriculum criteria for this assessment</legend>
                                  <p className="form-help">All verified curriculum criteria are selected by default so the current curriculum rubric can be used as published. Uncheck only criteria this assessment intentionally excludes. Only selected descriptors are copied into this immutable assessment version.</p>
                                  {Array.from(criterionGroups.entries()).map(([groupLabel, criteria]) => (
                                    <div className="rubric-criterion-group" key={groupLabel}>
                                      <strong>{groupLabel}</strong>
                                      {criteria.map((criterion) => (
                                        <label className="rubric-criterion-option" key={criterion.code}>
                                          <input type="checkbox" name="criterionCode" value={criterion.code} defaultChecked />
                                          <span>
                                            <strong>{criterion.title}</strong>
                                            <span className="status-text">{criterion.code}</span>
                                            {criterion.description ? <span className="status-text">{criterion.description}</span> : null}
                                          </span>
                                        </label>
                                      ))}
                                    </div>
                                  ))}
                                </fieldset>
                                <button className="secondary-button" type="submit">Use current curriculum criteria</button>
                              </form>
                            ) : rubric ? <p className="status-text">This verified catalogue entry has no selectable criteria yet.</p> : <p className="status-text">No rights-cleared curriculum default to select. Current source-rights status: {area.rubricRightsStatus.toLowerCase().replaceAll("_", " ")}.</p>}
                            <RubricOverrideEditor
                              councilId={councilId}
                              assessmentId={assessmentId}
                              assessmentLearningAreaId={area.id}
                              gradeLabel={grade.gradeLabel}
                              learningAreaName={area.name}
                              maxMark={area.maxMark}
                              catalogue={area.rubricCatalogue}
                            />
                          </div>
                        ) : <span className="status-text">{result.assessment.status === "DRAFT" ? "Configuration permission required" : "Locked after draft configuration"}</span>}</td>
                      </tr>;
                    })}</tbody>
                  </table></div>
                ) : <p className="empty-state">Add learning areas to inspect their curriculum rubric availability.</p>}
              </details>
            ))}
          </section>
          {query.configured === "1" ? <p className="form-notice" role="status">Assessment configuration is complete. The assessment remains closed and has not been opened.</p> : null}
          {query.reopened === "1" ? <p className="form-notice" role="status">Assessment configuration reopened. Accepted schools have been returned to INVITED and must accept the revised configuration again. No email was sent.</p> : null}
          {query.opened === "1" ? <p className="form-notice" role="status">Assessment opened. The transition and readiness checks have been recorded in the council audit log.</p> : null}
          {query.closed === "1" ? <p className="form-notice" role="status">Assessment closed to further submissions. Existing school submission states were preserved and the closure was recorded in the council audit log.</p> : null}
          {query.review === "success" ? <p className="form-notice" role="status">Council submission review action saved and audited.</p> : null}
          {query.saved ? <p className="form-notice" role="status">{query.saved === "area" ? "Learning area saved." : query.saved === "window" ? "Assessment window saved." : query.saved === "unchanged" ? "No new school-grade selections were needed; existing selections remain unchanged." : query.saved === "rubric" ? "A new immutable rubric version was saved and audited." : query.saved === "rubric_unchanged" ? "This curriculum rubric version is already selected." : "Participating school-grade selections saved."}</p> : null}
          {query.error && messages[query.error] ? <p className="form-alert" role="alert">{messages[query.error]}</p> : null}

          {result.canConfigure && (result.assessment.status === "DRAFT" || result.assessment.status === "CONFIGURED") && result.assessment.participations.some((item) => ["INVITED", "ACCEPTED", "ACTIVE"].includes(item.status)) ? (
            <section className="workspace-section workspace-section--spaced" aria-labelledby="withdraw-school-title">
              <div className="section-heading"><h2 id="withdraw-school-title">Withdraw a participating school</h2><p>Pre-opening correction · audited and non-destructive</p></div>
              <div className="admin-form-wrap">
                <p className="form-help">Use this only when a school must leave the assessment entirely. This is available before opening, only when other active schools continue to cover every assessment grade, and only before the school has candidates, submissions or imports. The participation and its historical grade links are retained; no records are deleted and no email is sent.</p>
                {result.assessment.participations.filter((item) => ["INVITED", "ACCEPTED", "ACTIVE"].includes(item.status)).map((item) => (
                  <AssessmentSchoolWithdrawalForm
                    key={item.id}
                    councilId={councilId}
                    assessmentId={assessmentId}
                    councilSchoolId={item.councilSchoolId}
                    schoolName={item.schoolName}
                    status={item.status}
                    gradeCount={item.grades.length}
                  />
                ))}
              </div>
            </section>
          ) : null}
          {result.assessment.status === "DRAFT" && result.canConfigure ? (
            <>
              <section className="workspace-section workspace-section--spaced" aria-labelledby="window-title">
                <div className="section-heading"><h2 id="window-title">Assessment window</h2><p>Required before configuration</p></div>
                <div className="admin-form-wrap">
                  <p className="form-help">Choose when the assessment is scheduled to open and close. These dates do not open submissions; a separate authorised lifecycle action will do that later.</p>
                  <AssessmentWindowForm
                    councilId={councilId}
                    assessmentId={assessmentId}
                    initialStartsAt={localDateTime(result.assessment.startsAt, result.council.timezone)}
                    initialClosesAt={localDateTime(result.assessment.closesAt, result.council.timezone)}
                    timeZone={result.council.timezone}
                  />
                </div>
              </section>

              <section className="workspace-section workspace-section--spaced" aria-labelledby="areas-title">
                <div className="section-heading"><h2 id="areas-title">Learning areas by grade</h2><p>Manually configured · per-area scoring</p></div>
                <div className="admin-form-wrap">
                  <p className="form-help">Enter only learning areas approved for this assessment and grade. Set the maximum mark and whether the area is required for completeness. The current curriculum rubric can be selected below, or a reasoned council override can be created.</p>
                  {result.assessment.grades.map((grade) => (
                    <section className="grade-config" key={grade.id} aria-labelledby={`grade-${grade.id}`}>
                      <div className="grade-config-heading"><h3 id={`grade-${grade.id}`}>{grade.gradeLabel}</h3><span>{grade.areas.length} learning areas</span></div>
                      {grade.areas.length ? (
                        <div className="table-scroll"><table><thead><tr><th scope="col">Learning area</th><th scope="col">Code</th><th scope="col">Maximum mark</th><th scope="col">Required</th></tr></thead><tbody>
                          {grade.areas.map((area) => <tr key={area.id}><th scope="row">{area.name}</th><td>{area.code}</td><td>{area.maxMark}</td><td>{area.required ? "Yes" : "No"}</td></tr>)}
                        </tbody></table></div>
                      ) : <p className="empty-state">No learning areas have been added for this grade.</p>}
                      {grade.areas.map((area) => (
                        <AssessmentLearningAreaEditForm
                          key={area.id}
                          councilId={councilId}
                          assessmentId={assessmentId}
                          gradeId={grade.id}
                          area={{ id: area.id, name: area.name, code: area.code, maxMark: String(area.maxMark), required: area.required }}
                        />
                      ))}
                      <AssessmentLearningAreaForm
                        councilId={councilId}
                        assessmentId={assessmentId}
                        gradeId={grade.id}
                        gradeLabel={grade.gradeLabel}
                      />
                    </section>
                  ))}
                </div>
              </section>

              <section className="workspace-section workspace-section--spaced" aria-labelledby="schools-title">
                <div className="section-heading"><h2 id="schools-title">Participating schools and grade eligibility</h2><p>Active council affiliations only</p></div>
                <div className="admin-form-wrap">
                  <p className="form-help">Select or clear the grade levels each affiliated school will participate in. Each participating school must retain at least one grade, and every assessment grade must remain covered. Scope already tied to candidates, submissions or imports is protected. Changed accepted schools must accept the revised scope again; no email is sent.</p>
                  {result.schools.length && result.assessment.grades.length ? (
                    <AssessmentSchoolParticipationForm
                      key={result.schoolSearch + ":" + result.preservedSchoolGradePairs.map((pair) => pair.councilSchoolId + ":" + pair.assessmentGradeId).sort().join("|")}
                      councilId={councilId}
                      assessmentId={assessmentId}
                      schools={result.schools.map((school) => {
                        const participation = result.assessment.participations.find((item) => item.councilSchoolId === school.id);
                        return {
                          id: school.id,
                          schoolName: school.schoolName,
                          officialCode: school.officialCode,
                          participationStatus: participation?.status ?? null,
                        };
                      })}
                      grades={result.assessment.grades.map((grade) => ({ id: grade.id, gradeLabel: grade.gradeLabel }))}
                      existingPairs={result.preservedSchoolGradePairs.map((pair) => pair.councilSchoolId + ":" + pair.assessmentGradeId)}
                      schoolPage={result.schoolsPage}
                      schoolPageCount={result.schoolsPageCount}
                      schoolSearch={result.schoolSearch}
                    />
                  ) : <p className="empty-state">{result.schoolSearch ? "No active affiliated schools match that name or official code." : "At least one active affiliated school and one assessment grade are required."}</p>}
                  {result.assessment.participations.length ? (
                    <div className="table-scroll participation-summary"><table><thead><tr><th scope="col">Participating school</th><th scope="col">Participation status</th><th scope="col">Eligible grades</th></tr></thead><tbody>
                      {result.assessment.participations.map((item) => <tr key={item.id}><th scope="row">{item.schoolName}</th><td>{item.status.toLowerCase()}</td><td>{item.grades.map((pair) => result.assessment.grades.find((grade) => grade.id === pair.assessmentGradeId)?.gradeLabel ?? "Unknown grade").join(", ")}</td></tr>)}
                    </tbody></table></div>
                  ) : null}
                </div>
              </section>

              <section className="workspace-section workspace-section--spaced" aria-labelledby="complete-title">
                <div className="section-heading"><h2 id="complete-title">Complete configuration</h2><p>Validation before the assessment can be opened</p></div>
                <div className="admin-form-wrap">
                  <p className="form-help">The system checks that every selected grade has at least one learning area, participating schools cover the assessment grades, and the assessment window is valid.</p>
                  <form action={configureAssessment}><input type="hidden" name="councilId" value={councilId} /><input type="hidden" name="assessmentId" value={assessmentId} /><button className="primary-button" type="submit">Validate and mark as configured</button></form>
                </div>
              </section>
            </>
          ) : result.assessment.status === "CONFIGURED" ? (
            <>
            {result.canConfigure ? (
              <section className="workspace-section workspace-section--spaced" aria-labelledby="reopen-configuration-title">
                <div className="section-heading"><h2 id="reopen-configuration-title">Correct assessment configuration</h2><p>Controlled recovery before submissions begin</p></div>
                <div className="admin-form-wrap">
                  <p className="form-help">If the configured dates, learning areas or school-grade scope need correction, reopen the assessment as a draft. Every accepted or active school response will reset to INVITED, so schools must accept the revised configuration again. This sends no email and is unavailable after a school submission or while an import is pending.</p>
                  <ReopenAssessmentConfigurationForm councilId={councilId} assessmentId={assessmentId} />
                </div>
              </section>
            ) : null}
            <section className="workspace-section workspace-section--spaced" aria-labelledby="open-assessment-title">
              <div className="section-heading"><h2 id="open-assessment-title">Open assessment</h2><p>Explicit lifecycle transition</p></div>
              <div className="admin-form-wrap">
                <p className="form-help">Opening is permitted only during the configured date window, after all required schools have accepted, every required school and affiliation remains active, and all selected grades are covered by participating schools with learning areas. No invitations are sent by this action.</p>
                {result.canOpen ? (
                  <form action={openCouncilAssessment}>
                    <input type="hidden" name="councilId" value={councilId} />
                    <input type="hidden" name="assessmentId" value={assessmentId} />
                    <button className="primary-button" type="submit">Open assessment</button>
                  </form>
                ) : <p className="empty-state">You do not have the council assessment opening permission.</p>}
              </div>
            </section>
            <section className="workspace-section workspace-section--spaced" aria-labelledby="participation-update-title">
              <div className="section-heading"><h2 id="participation-update-title">School participation and grade eligibility</h2><p>Review responses and add replacement coverage</p></div>
              <div className="admin-form-wrap">
                <div className="table-scroll"><table><thead><tr><th scope="col">School</th><th scope="col">Participation</th><th scope="col">Eligible grades</th></tr></thead><tbody>
                  {result.assessment.participations.map((item) => <tr key={item.id}><th scope="row">{item.schoolName}</th><td>{item.status.toLowerCase()}</td><td>{item.grades.map((pair) => result.assessment.grades.find((grade) => grade.id === pair.assessmentGradeId)?.gradeLabel ?? "Unknown grade").join(", ")}</td></tr>)}
                </tbody></table></div>
                <p className="form-help">A declined or withdrawn school cannot be silently reactivated. You can correct grade eligibility before opening, but each school must retain one grade and every assessment grade must remain covered. Scope tied to candidates, submissions or imports is protected. Any accepted school affected by a scope change returns to INVITED and must accept again; no email is sent.</p>
                {result.canConfigure && result.schools.length && result.assessment.grades.length ? (
                  <AssessmentSchoolParticipationForm
                    key={result.schoolSearch + ":" + result.preservedSchoolGradePairs.map((pair) => pair.councilSchoolId + ":" + pair.assessmentGradeId).sort().join("|")}
                    councilId={councilId}
                    assessmentId={assessmentId}
                    schools={result.schools.map((school) => {
                      const participation = result.assessment.participations.find((item) => item.councilSchoolId === school.id);
                      return {
                        id: school.id,
                        schoolName: school.schoolName,
                        officialCode: school.officialCode,
                        participationStatus: participation?.status ?? null,
                      };
                    })}
                    grades={result.assessment.grades.map((grade) => ({ id: grade.id, gradeLabel: grade.gradeLabel }))}
                    existingPairs={result.preservedSchoolGradePairs.map((pair) => pair.councilSchoolId + ":" + pair.assessmentGradeId)}
                    schoolPage={result.schoolsPage}
                    schoolPageCount={result.schoolsPageCount}
                    schoolSearch={result.schoolSearch}
                  />
                ) : <p className="empty-state">You do not have permission to configure school participation, or no active affiliated schools and grades are available.</p>}
              </div>
            </section>
            </>
          ) : result.assessment.status === "OPEN" ? (
            <section className="workspace-message workspace-message--subtle"><h2>Assessment is open</h2><p>The assessment lifecycle status is OPEN. Schools can select learners, enter draft results and submit completed revisions. Council review and acceptance are handled below.</p>{result.canClose && result.assessment.closesAt && result.assessment.closesAt <= new Date() ? <div className="admin-form-wrap"><p className="form-help">The scheduled closing time has passed. Closing stops further school submissions and correction cycles. Existing submission states—including schools that have not submitted—will be preserved for council follow-up.</p><form action={closeCouncilAssessment}><input type="hidden" name="councilId" value={councilId} /><input type="hidden" name="assessmentId" value={assessmentId} /><button className="primary-button" type="submit">Close assessment to submissions</button></form></div> : result.canClose && result.assessment.closesAt ? <p className="form-help">Scheduled closing: {new Intl.DateTimeFormat("en-KE", { dateStyle: "medium", timeStyle: "short", timeZone: result.council.timezone }).format(result.assessment.closesAt)}. Closing becomes available after this time.</p> : null}</section>
          ) : (
            <section className="workspace-message workspace-message--subtle"><h2>Configuration locked</h2><p>This assessment is {result.assessment.status.toLowerCase().replaceAll("_", " ")}. Configuration and opening actions are unavailable in this state.</p>{result.assessment.status === "CLOSED_TO_SUBMISSIONS" ? <p>School intake is closed. Existing submissions remain available for council review; closure does not accept, reject or publish any school result.</p> : null}</section>
          )}
          {result.assessment.status !== "DRAFT" && result.assessment.status !== "CONFIGURED" ? (
            <section className="workspace-section workspace-section--spaced" aria-labelledby="geography-snapshot-title">
              <div className="section-heading"><h2 id="geography-snapshot-title">School geography when the assessment opened</h2><p>Used for this assessment&apos;s zone and cluster grouping</p></div>
              <p className="form-help">These records preserve the geography assigned to each participating school at assessment opening. Missing or inconsistent assignments remain explicit; historical reports will not substitute current school locations.</p>
              <div className="table-scroll">
                <table>
                  <thead><tr><th scope="col">School</th><th scope="col">Recorded status</th><th scope="col">Missing levels</th><th scope="col">Validation issues</th></tr></thead>
                  <tbody>{result.assessment.participations.map((item) => (
                    <tr key={item.id}>
                      <th scope="row">{item.schoolName}</th>
                      <td>{item.geographySnapshotStatus ? item.geographySnapshotStatus.toLowerCase() : item.status === "ACCEPTED" || item.status === "ACTIVE" ? "not available" : "not captured"}</td>
                      <td>{item.geographyMissingLevels.length ? item.geographyMissingLevels.map((level) => level.toLowerCase()).join(", ") : "—"}</td>
                      <td>{item.geographySnapshotIssues.length ? item.geographySnapshotIssues.map((issue) => issue.toLowerCase().replaceAll("_", " ")).join(", ") : "—"}</td>
                    </tr>
                  ))}</tbody>
                </table>
              </div>
            </section>
          ) : null}
          {result.canConsolidate || result.canApproveReports || result.canPublishReports ? <section className="workspace-section workspace-section--spaced" aria-labelledby="consolidation-title"><div className="section-heading"><h2 id="consolidation-title">Council reporting</h2><p>Consolidation, review and publication</p></div><div className="admin-form-wrap">{result.canConsolidate && result.assessment.status === "CLOSED_TO_SUBMISSIONS" ? <p className="form-help">Prepare a reviewable preview from accepted school submissions. Outstanding required schools and incomplete candidates remain visible; creating a preview does not approve or publish results.</p> : <p className="form-help">Open the report workspace to inspect existing previews, review decisions, official publications and saved exports. Actions remain limited to your council permissions.</p>}<Link className="primary-button" href={`/workspace/councils/${councilId}/assessments/${assessmentId}/reports`}>Open consolidation and reports</Link></div></section> : null}
          <section className="workspace-section workspace-section--spaced" aria-labelledby="submissions-title">
            <div className="section-heading"><h2 id="submissions-title">School submissions</h2><p>Verification and acceptance</p></div>
            {result.canReviewSubmissions ? (
              <>
                <p className="form-help">Verify each submitted revision first. Verification and final acceptance are separate decisions. Returning a submission is available only before the assessment closing time and opens a correction cycle for the school.</p>
                <div className="table-scroll">
                  <table>
                    <thead><tr><th scope="col">School</th><th scope="col">Participation</th><th scope="col">Submission</th><th scope="col">Revision</th><th scope="col">Learners</th><th scope="col">Incomplete</th><th scope="col">Submitted</th><th scope="col">Council action</th></tr></thead>
                    <tbody>{result.assessment.participations.map((item) => {
                      const submission = item.submission;
                      const canReturn = result.assessment.status === "OPEN" && !!result.assessment.closesAt && result.assessment.closesAt > new Date();
                      return (
                        <tr key={item.id}>
                          <th scope="row">{item.schoolName}</th>
                          <td>{item.status.toLowerCase()}</td>
                          <td>{submission?.status.toLowerCase() ?? "not started"}</td>
                          <td>{submission?.revisionNumber ?? "—"}</td>
                          <td>{submission?.candidateCount ?? "—"}</td>
                          <td>{submission?.incompleteCandidateCount ?? "—"}</td>
                          <td>{submission?.submittedAt ? new Intl.DateTimeFormat("en-KE", { dateStyle: "medium", timeZone: result.council.timezone }).format(submission.submittedAt) : "—"}</td>
                          <td>
                            {submission?.status === "SUBMITTED" && submission.revisionStatus === "SUBMITTED" ? (
                              <div className="admin-form-wrap">
                                <form action={verifyCouncilSubmission}><input type="hidden" name="councilId" value={councilId} /><input type="hidden" name="assessmentId" value={assessmentId} /><input type="hidden" name="submissionId" value={submission.id} /><button className="secondary-button" type="submit">Verify</button></form>
                                {canReturn ? <form className="inline-admin-form" action={returnCouncilSubmission}><input type="hidden" name="councilId" value={councilId} /><input type="hidden" name="assessmentId" value={assessmentId} /><input type="hidden" name="submissionId" value={submission.id} /><label htmlFor={"return-" + submission.id}>Return reason</label><input id={"return-" + submission.id} name="reason" required minLength={10} maxLength={500} placeholder="Explain required correction" /><button className="secondary-button" type="submit">Return</button></form> : null}
                              </div>
                            ) : submission?.status === "VERIFIED" && submission.revisionStatus === "SUBMITTED" ? (
                              <div className="admin-form-wrap">
                                <form action={acceptCouncilSubmission}><input type="hidden" name="councilId" value={councilId} /><input type="hidden" name="assessmentId" value={assessmentId} /><input type="hidden" name="submissionId" value={submission.id} /><button className="primary-button" type="submit">Accept submission</button></form>
                                {canReturn ? <form className="inline-admin-form" action={returnCouncilSubmission}><input type="hidden" name="councilId" value={councilId} /><input type="hidden" name="assessmentId" value={assessmentId} /><input type="hidden" name="submissionId" value={submission.id} /><label htmlFor={"return-" + submission.id}>Return reason</label><input id={"return-" + submission.id} name="reason" required minLength={10} maxLength={500} placeholder="Explain required correction" /><button className="secondary-button" type="submit">Return</button></form> : null}
                              </div>
                            ) : <span className="status-text">{submission ? "No action available" : "Awaiting school submission"}</span>}
                          </td>
                        </tr>
                      );
                    })}</tbody>
                  </table>
                </div>
              </>
            ) : <p className="empty-state">You can view the assessment but do not have permission to verify or accept school submissions.</p>}
          </section>
          <footer className="page-footer"><span>Softflix Assessment Platform</span><Link href={`/workspace/councils/${councilId}`}>Back to council workspace</Link></footer>
        </>
      )}
    </main>
  );
}