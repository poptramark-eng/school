import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";

/**
 * Exercises the teacher's real browser-driven XLSX upload, assignment-scoped
 * mapping, staging and commit path inside the disposable school onboarding E2E.
 */
export async function runTeacherWorkbookImportE2E({
  database,
  schoolPage,
  teacherPage,
  schoolId,
  assessmentId,
  teacherMembershipId,
  teacherProfileId,
  teacherName,
  streamId,
  gradeId,
  mathematicsAreaId,
  candidateIdentifier,
  candidateName,
  outOfScopeCandidateIdentifier,
  outOfScopeCandidateName,
  createTestWorkbook,
  suffix
}) {
  const optionalAreaId = randomUUID();
  const optionalAreaCode = "E2E_OPT_" + suffix.slice(0, 8).toUpperCase();
  const optionalAreaName = "E2E Optional Learning Area";
  const createdArea = await database.query(
    `INSERT INTO public.assessment_learning_area
       (id, assessment_grade_id, code, name, display_order, max_mark, required, status)
     SELECT $1, $2, $3, $4, COALESCE(MAX(display_order), 0) + 1, 100, false, 'ACTIVE'
     FROM public.assessment_learning_area
     WHERE assessment_grade_id = $2
     RETURNING id`,
    [optionalAreaId, gradeId, optionalAreaCode, optionalAreaName]
  );
  assert.equal(createdArea.rowCount, 1, "the disposable assessment receives an optional teacher-import learning area");

  const assignmentsUrl = `${process.env.APP_BASE_URL ?? "http://127.0.0.1:3001"}/workspace/schools/${schoolId}/teaching-assignments`;
  await schoolPage.goto(assignmentsUrl);
  const mathematicsAssignment = schoolPage.getByRole("row")
    .filter({ hasText: teacherName })
    .filter({ hasText: "Mathematics" });
  await mathematicsAssignment.getByRole("button", { name: "Remove" }).click();
  await schoolPage.waitForURL((url) => url.searchParams.get("result") === "removed");

  await schoolPage.goto(assignmentsUrl);
  await schoolPage.locator("#membershipId").selectOption(teacherMembershipId);
  await schoolPage.locator("#areaId").selectOption(optionalAreaId);
  await schoolPage.locator("#schoolStreamId").selectOption(streamId);
  await schoolPage.getByRole("button", { name: "Save teaching assignment" }).click();
  await schoolPage.waitForURL((url) => url.searchParams.get("result") === "assigned");
  await schoolPage.getByRole("status").filter({ hasText: "Teaching assignment saved." }).waitFor();

  const assignmentState = await database.query(
    `SELECT
       (SELECT status FROM public.teacher_assignment
        WHERE membership_id = $1 AND assessment_learning_area_id = $2 AND school_stream_id = $3) AS optional_status,
       (SELECT status FROM public.teacher_assignment
        WHERE membership_id = $1 AND assessment_learning_area_id = $4 AND school_stream_id = $3) AS mathematics_status`,
    [teacherMembershipId, optionalAreaId, streamId, mathematicsAreaId]
  );
  assert.deepEqual(assignmentState.rows[0], { optional_status: "ACTIVE", mathematics_status: "INACTIVE" },
    "the teacher's active assignment changes from Mathematics to the optional test area");

  await teacherPage.reload();
  const candidateGrid = teacherPage.locator(".marks-grid-section").filter({ hasText: "Grade 7 East" });
  await candidateGrid.waitFor();
  const visibleAreaHeaders = await candidateGrid.locator("thead th").allTextContents();
  assert.ok(visibleAreaHeaders.some((value) => value.includes(optionalAreaName)),
    "the teacher's grid shows the currently assigned learning area: " + JSON.stringify(visibleAreaHeaders));
  assert.equal(visibleAreaHeaders.some((value) => value.includes("Mathematics")), false,
    "the teacher's grid hides the previously assigned learning area");
  assert.equal(await candidateGrid.locator("tbody tr").filter({ hasText: candidateName }).count(), 1,
    "the teacher sees the candidate in the assigned stream");
  assert.equal(await teacherPage.locator(".marks-grid-section tbody tr").filter({ hasText: outOfScopeCandidateName }).count(), 0,
    "the teacher cannot see a candidate in the other stream");

  const workbookBytes = createTestWorkbook([
    ["Learner ID", "Learner Name", optionalAreaName],
    [candidateIdentifier, candidateName, 96]
  ]);
  const workbookInput = teacherPage.locator("#school-workbook-file");
  await workbookInput.setInputFiles({
    name: "teacher-assigned-results.xlsx",
    mimeType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    buffer: workbookBytes
  });
  await teacherPage.getByRole("button", { name: "Upload workbook" }).click();
  await teacherPage.waitForURL((url) => url.pathname.includes("/imports/") && !url.pathname.endsWith("/imports/new"));
  const batchId = new URL(teacherPage.url()).pathname.split("/").at(-1);
  assert.match(batchId, /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i,
    "teacher upload creates an import batch");
  const mappingSection = teacherPage.locator('section[aria-label="Mapping for School Results"]');
  await mappingSection.waitFor({ timeout: 15_000 });
  await mappingSection.locator('input[type="checkbox"]').check();
  const mappingSelects = mappingSection.locator("select");
  await mappingSelects.nth(0).selectOption(gradeId);
  await mappingSelects.nth(1).selectOption("A");
  await mappingSelects.nth(2).selectOption("B");
  await mappingSelects.nth(4).selectOption("C");
  assert.equal(await mappingSection.locator("select").nth(4).inputValue(), "C",
    "the assigned learning-area row maps to the workbook's Mathematics/optional-area column");
  assert.equal(await teacherPage.evaluate(() => {
    const event = new Event("beforeunload", { cancelable: true });
    window.dispatchEvent(event);
    return event.defaultPrevented;
  }), true, "the browser warns before leaving while workbook mappings are unsaved");
  const schoolMappingJson = teacherPage.locator('input[name="mappingJson"]');
  const validSchoolMapping = await schoolMappingJson.inputValue();
  const invalidSchoolMapping = JSON.parse(validSchoolMapping);
  invalidSchoolMapping.sheets[0].gradeId = "00000000-0000-4000-8000-000000000001";
  await schoolMappingJson.evaluate((input, value) => {
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set;
    setter?.call(input, value);
    input.dispatchEvent(new Event("input", { bubbles: true }));
    input.dispatchEvent(new Event("change", { bubbles: true }));
  }, JSON.stringify(invalidSchoolMapping));
  assert.match(await schoolMappingJson.inputValue(), /00000000-0000-4000-8000-000000000001/,
    "the invalid server-side test mapping is present in the submitted form data");
  await teacherPage.getByRole("button", { name: "Validate and stage workbook" }).click();
  await teacherPage.getByRole("alert").filter({ hasText: "no selected candidates for grade" }).waitFor();
  assert.equal(await mappingSection.locator("select").nth(0).inputValue(), gradeId,
    "grade selection survives server-side workbook staging rejection");
  assert.equal(await mappingSection.locator("select").nth(1).inputValue(), "A",
    "learner identifier mapping survives server-side workbook staging rejection");
  assert.equal(await mappingSection.locator("select").nth(2).inputValue(), "B",
    "learner name mapping survives server-side workbook staging rejection");
  assert.equal(await mappingSection.locator("select").nth(4).inputValue(), "C",
    "learning-area mapping survives server-side workbook staging rejection");
  await schoolMappingJson.evaluate((input, value) => { input.value = value; }, validSchoolMapping);
  await teacherPage.getByRole("button", { name: "Validate and stage workbook" }).click();

  const commitButton = teacherPage.getByRole("button", { name: "Commit validated results to draft revision" });
  await commitButton.waitFor({ timeout: 30_000 });
  assert.equal(await teacherPage.evaluate(() => {
    const event = new Event("beforeunload", { cancelable: true });
    window.dispatchEvent(event);
    return event.defaultPrevented;
  }), false, "the unsaved-workbook warning clears after successful staging");
  const staged = await database.query(
    `SELECT b.status, sf.uploaded_by, sc.identity_status, sr.mark_state, sr.numeric_mark::text AS numeric_mark
     FROM public.import_batch b
     JOIN public.source_file sf ON sf.id = b.source_file_id
     JOIN public.staged_candidate sc ON sc.import_batch_id = b.id
     JOIN public.staged_result sr ON sr.import_batch_id = b.id AND sr.staged_candidate_id = sc.id
     WHERE b.id = $1 AND sr.assessment_learning_area_id = $2`,
    [batchId, optionalAreaId]
  );
  assert.equal(staged.rowCount, 1, "the teacher workbook stages one assigned candidate and result");
  assert.equal(staged.rows[0].status, "READY_TO_COMMIT");
  assert.equal(staged.rows[0].uploaded_by, teacherProfileId, "the workbook batch belongs to the uploading teacher");
  assert.equal(staged.rows[0].identity_status, "MATCHED");
  assert.equal(staged.rows[0].mark_state, "RECORDED");
  assert.equal(staged.rows[0].numeric_mark, "96.000");

  await commitButton.click();
  await teacherPage.waitForURL((url) => url.searchParams.get("committed") === "1");
  const committedBatch = await database.query(
    "SELECT status FROM public.import_batch WHERE id = $1",
    [batchId]
  );
  assert.equal(committedBatch.rows[0].status, "COMMITTED", "teacher workbook import is committed");
  const revisionCommitCount = await database.query(
    `SELECT count(*)::int AS count
     FROM public.import_commit
     WHERE submission_revision_id = (
       SELECT current_revision_id
       FROM public.assessment_submission
       WHERE assessment_school_id = (
         SELECT id FROM public.assessment_school
         WHERE assessment_id = $1 AND council_school_id = (
           SELECT id FROM public.council_school WHERE school_id = $2 LIMIT 1
         ) LIMIT 1
       )
     )`,
    [assessmentId, schoolId]
  );
  assert.equal(revisionCommitCount.rows[0].count, 2,
    "the same draft revision retains both the council workbook and teacher workbook commit records");

  const importedResult = await database.query(
    `SELECT r.mark_state, r.numeric_mark::text AS numeric_mark, r.source_cell_value_id
     FROM public.learning_area_result r
     JOIN public.candidate_result cr ON cr.id = r.candidate_result_id
     JOIN public.assessment_candidate ac ON ac.id = cr.assessment_candidate_id
     JOIN public.learner l ON l.id = ac.learner_id
     JOIN public.assessment_submission s ON s.assessment_school_id = ac.assessment_school_id
     WHERE s.assessment_school_id = (
       SELECT id FROM public.assessment_school
       WHERE assessment_id = $1 AND council_school_id = (
         SELECT id FROM public.council_school WHERE school_id = $2 LIMIT 1
       ) LIMIT 1
     ) AND l.learner_identifier = $3 AND r.assessment_learning_area_id = $4
       AND cr.submission_revision_id = s.current_revision_id`,
    [assessmentId, schoolId, candidateIdentifier, optionalAreaId]
  );
  assert.equal(importedResult.rowCount, 1);
  assert.equal(importedResult.rows[0].mark_state, "RECORDED");
  assert.equal(importedResult.rows[0].numeric_mark, "96.000");
  assert.ok(importedResult.rows[0].source_cell_value_id, "the imported result retains its workbook cell lineage");

  const preservedMathematics = await database.query(
    `SELECT r.numeric_mark::text AS numeric_mark
     FROM public.learning_area_result r
     JOIN public.candidate_result cr ON cr.id = r.candidate_result_id
     JOIN public.assessment_candidate ac ON ac.id = cr.assessment_candidate_id
     JOIN public.learner l ON l.id = ac.learner_id
     JOIN public.assessment_submission s ON s.assessment_school_id = ac.assessment_school_id
     WHERE s.assessment_school_id = (
       SELECT id FROM public.assessment_school
       WHERE assessment_id = $1 AND council_school_id = (
         SELECT id FROM public.council_school WHERE school_id = $2 LIMIT 1
       ) LIMIT 1
     ) AND l.learner_identifier = $3 AND r.assessment_learning_area_id = $4
       AND cr.submission_revision_id = s.current_revision_id`,
    [assessmentId, schoolId, candidateIdentifier, mathematicsAreaId]
  );
  assert.equal(preservedMathematics.rows[0]?.numeric_mark, "91.000",
    "importing an assigned optional area does not overwrite the teacher's existing Mathematics result");

  const outsideStreamResult = await database.query(
    `SELECT count(*)::int AS count
     FROM public.learning_area_result r
     JOIN public.candidate_result cr ON cr.id = r.candidate_result_id
     JOIN public.assessment_candidate ac ON ac.id = cr.assessment_candidate_id
     JOIN public.learner l ON l.id = ac.learner_id
     WHERE ac.assessment_id = $1 AND l.learner_identifier = $2
       AND r.assessment_learning_area_id = $3`,
    [assessmentId, outOfScopeCandidateIdentifier, optionalAreaId]
  );
  assert.equal(outsideStreamResult.rows[0].count, 0,
    "the teacher import does not write an optional-area result for a candidate in another stream");

  process.stdout.write("PASS: teacher XLSX upload, own-batch ownership, assignment-scoped mapping, stream restriction, staging, commit, workbook lineage and preservation of another learning area's mark.\\n");
  return optionalAreaId;
}
