-- PostgreSQL 18.7 physical integrity constraints.
-- Apply only AFTER the baseline Prisma-generated migration has created these tables.
-- This file is reviewed source SQL, not a standalone initial migration.
-- No extension is required.

-- Canonical identifier normalization: trim, remove all embedded whitespace,
-- and uppercase. Preserve learner_identifier/official_code as source display values.
ALTER TABLE learner
  ADD CONSTRAINT learner_identifier_normalized_ck
  CHECK (normalized_identifier = upper(regexp_replace(btrim(learner_identifier), '\s+', '', 'g')));

ALTER TABLE school
  ADD CONSTRAINT school_code_normalized_ck
  CHECK (
    (official_code IS NULL AND normalized_official_code IS NULL)
    OR
    (official_code IS NOT NULL AND normalized_official_code =
      upper(regexp_replace(btrim(official_code), '\s+', '', 'g')))
  );

-- Exactly one tenant scope per membership.
ALTER TABLE membership
  ADD CONSTRAINT membership_scope_ck CHECK (
    (scope = 'PLATFORM' AND council_id IS NULL AND school_id IS NULL)
    OR (scope = 'COUNCIL' AND council_id IS NOT NULL AND school_id IS NULL)
    OR (scope = 'SCHOOL' AND council_id IS NULL AND school_id IS NOT NULL)
  ),
  ADD CONSTRAINT membership_period_ck CHECK (ends_at IS NULL OR starts_at IS NULL OR ends_at > starts_at);

ALTER TABLE council_school
  ADD CONSTRAINT council_school_period_ck CHECK (ends_at IS NULL OR starts_at IS NULL OR ends_at > starts_at);

ALTER TABLE assessment
  ADD CONSTRAINT assessment_period_ck CHECK (closes_at IS NULL OR starts_at IS NULL OR closes_at > starts_at);

ALTER TABLE school_geography
  ADD CONSTRAINT school_geography_period_ck CHECK (valid_to IS NULL OR valid_to > valid_from);

ALTER TABLE school_enrolment
  ADD CONSTRAINT school_enrolment_period_ck CHECK (ends_on IS NULL OR ends_on > starts_on);

ALTER TABLE assessment_learning_area
  ADD CONSTRAINT assessment_learning_area_max_ck CHECK (max_mark > 0),
  ADD CONSTRAINT assessment_learning_area_order_ck CHECK (display_order > 0);

ALTER TABLE rubric_band
  ADD CONSTRAINT rubric_band_bounds_ck CHECK (upper_bound IS NULL OR upper_bound >= lower_bound);

ALTER TABLE submission_revision
  ADD CONSTRAINT submission_revision_number_ck CHECK (revision_number > 0);

ALTER TABLE import_sheet
  ADD CONSTRAINT import_sheet_index_ck CHECK (sheet_index >= 0);

ALTER TABLE import_row
  ADD CONSTRAINT import_row_number_ck CHECK (row_number > 0);

ALTER TABLE source_file
  ADD CONSTRAINT source_file_size_ck CHECK (byte_size > 0);

ALTER TABLE snapshot_candidate_result
  ADD CONSTRAINT snapshot_total_nonnegative_ck CHECK (total_snapshot IS NULL OR total_snapshot >= 0);

ALTER TABLE snapshot_aggregate
  ADD CONSTRAINT snapshot_aggregate_denominator_ck CHECK (denominator IS NULL OR denominator >= 0);


-- Candidate-to-selected-school-grade and staged-candidate-to-import-batch
-- composite foreign keys are represented directly in prisma/schema.prisma.
-- A candidate result must belong to the same school participation as the
-- submission revision's owning submission. This cross-table invariant cannot
-- be expressed as a simple foreign key in the current normalized shape.
CREATE OR REPLACE FUNCTION enforce_candidate_result_submission_scope()
RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE submission_school uuid;
DECLARE candidate_school uuid;
BEGIN
  SELECT s.assessment_school_id INTO submission_school
    FROM submission_revision r
    JOIN assessment_submission s ON s.id = r.assessment_submission_id
    WHERE r.id = NEW.submission_revision_id;
  SELECT assessment_school_id INTO candidate_school
    FROM assessment_candidate WHERE id = NEW.assessment_candidate_id;
  IF submission_school IS NULL OR candidate_school IS NULL
     OR submission_school <> candidate_school THEN
    RAISE EXCEPTION 'Candidate result and submission must belong to the same assessment-school participation'
      USING ERRCODE = 'foreign_key_violation';
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER candidate_result_submission_scope_trg
BEFORE INSERT OR UPDATE OF submission_revision_id, assessment_candidate_id
ON candidate_result FOR EACH ROW
EXECUTE FUNCTION enforce_candidate_result_submission_scope();

-- Mark-state semantics: a recorded value (including zero) is numeric; every
-- non-recorded state is represented by NULL, never by a synthetic zero.
ALTER TABLE staged_result
  ADD CONSTRAINT staged_result_mark_state_ck CHECK (
    (mark_state = 'RECORDED' AND numeric_mark IS NOT NULL AND numeric_mark >= 0)
    OR (mark_state <> 'RECORDED' AND numeric_mark IS NULL)
  );

ALTER TABLE learning_area_result
  ADD CONSTRAINT learning_area_result_mark_state_ck CHECK (
    (mark_state = 'RECORDED' AND numeric_mark IS NOT NULL AND numeric_mark >= 0)
    OR (mark_state <> 'RECORDED' AND numeric_mark IS NULL)
  );

-- A numeric result cannot exceed the configured learning-area maximum.
CREATE OR REPLACE FUNCTION enforce_learning_area_max_mark()
RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE configured_max numeric(8,3);
BEGIN
  IF NEW.mark_state = 'RECORDED' THEN
    SELECT max_mark INTO configured_max
      FROM assessment_learning_area
      WHERE id = NEW.assessment_learning_area_id;
    IF configured_max IS NULL OR NEW.numeric_mark > configured_max THEN
      RAISE EXCEPTION 'Recorded mark exceeds configured learning-area maximum'
        USING ERRCODE = 'check_violation';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER staged_result_max_mark_trg
BEFORE INSERT OR UPDATE OF mark_state, numeric_mark, assessment_learning_area_id
ON staged_result FOR EACH ROW EXECUTE FUNCTION enforce_learning_area_max_mark();

CREATE TRIGGER learning_area_result_max_mark_trg
BEFORE INSERT OR UPDATE OF mark_state, numeric_mark, assessment_learning_area_id
ON learning_area_result FOR EACH ROW EXECUTE FUNCTION enforce_learning_area_max_mark();

-- Geography hierarchy is controlled: root Region; then County -> Subcounty ->
-- Zone -> Cluster. Parent must be exactly one level above the child.
CREATE OR REPLACE FUNCTION enforce_geography_parent_level()
RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE parent_level geography_level;
BEGIN
  IF NEW.level = 'REGION' THEN
    IF NEW.parent_id IS NOT NULL THEN
      RAISE EXCEPTION 'Region nodes cannot have a parent' USING ERRCODE = 'check_violation';
    END IF;
    RETURN NEW;
  END IF;
  IF NEW.parent_id IS NULL THEN
    RAISE EXCEPTION 'Non-region geography nodes require a parent' USING ERRCODE = 'check_violation';
  END IF;
  SELECT level INTO parent_level FROM geography_node WHERE id = NEW.parent_id;
  IF parent_level IS NULL OR
     NOT ((NEW.level = 'COUNTY' AND parent_level = 'REGION')
       OR (NEW.level = 'SUBCOUNTY' AND parent_level = 'COUNTY')
       OR (NEW.level = 'ZONE' AND parent_level = 'SUBCOUNTY')
       OR (NEW.level = 'CLUSTER' AND parent_level = 'ZONE')) THEN
    RAISE EXCEPTION 'Invalid geography parent level' USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER geography_parent_level_trg
BEFORE INSERT OR UPDATE OF level, parent_id ON geography_node
FOR EACH ROW EXECUTE FUNCTION enforce_geography_parent_level();

-- Prevent overlapping effective-dated assignments without requiring btree_gist.
CREATE OR REPLACE FUNCTION prevent_school_geography_overlap()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  PERFORM pg_advisory_xact_lock(
    hashtextextended('school_geography:' || NEW.school_id::text || ':' || NEW.level::text, 0)
  );
  IF EXISTS (
    SELECT 1 FROM school_geography g
    WHERE g.school_id = NEW.school_id AND g.level = NEW.level AND g.id <> NEW.id
      AND tstzrange(g.valid_from, g.valid_to, '[)') &&
          tstzrange(NEW.valid_from, NEW.valid_to, '[)')
  ) THEN
    RAISE EXCEPTION 'Overlapping school geography assignment' USING ERRCODE = 'exclusion_violation';
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER school_geography_no_overlap_trg
BEFORE INSERT OR UPDATE OF school_id, level, valid_from, valid_to ON school_geography
FOR EACH ROW EXECUTE FUNCTION prevent_school_geography_overlap();

CREATE OR REPLACE FUNCTION prevent_school_enrolment_overlap()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  PERFORM pg_advisory_xact_lock(
    hashtextextended('school_enrolment:' || NEW.learner_id::text, 0)
  );
  IF EXISTS (
    SELECT 1 FROM school_enrolment e
    WHERE e.learner_id = NEW.learner_id AND e.id <> NEW.id
      AND daterange(e.starts_on, e.ends_on, '[)') &&
          daterange(NEW.starts_on, NEW.ends_on, '[)')
  ) THEN
    RAISE EXCEPTION 'Overlapping learner school enrolment' USING ERRCODE = 'exclusion_violation';
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER school_enrolment_no_overlap_trg
BEFORE INSERT OR UPDATE OF learner_id, starts_on, ends_on ON school_enrolment
FOR EACH ROW EXECUTE FUNCTION prevent_school_enrolment_overlap();

-- Submitted revisions and their result rows are immutable. Draft rows remain editable.
CREATE OR REPLACE FUNCTION guard_submitted_revision_mutation()
RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE revision_state revision_status;
DECLARE revision_id uuid;
BEGIN
  IF TG_TABLE_NAME = 'submission_revision' THEN
    IF TG_OP = 'DELETE' AND OLD.status <> 'DRAFT' THEN
      RAISE EXCEPTION 'Submitted revisions cannot be deleted' USING ERRCODE = 'insufficient_privilege';
    END IF;
    IF TG_OP = 'UPDATE' AND OLD.status <> 'DRAFT' THEN
      RAISE EXCEPTION 'Submitted revisions are immutable' USING ERRCODE = 'insufficient_privilege';
    END IF;
  ELSE
    IF TG_TABLE_NAME = 'candidate_result' THEN
      revision_id := COALESCE(OLD.submission_revision_id, NEW.submission_revision_id);
    ELSE
      SELECT submission_revision_id INTO revision_id
        FROM candidate_result
        WHERE id = COALESCE(OLD.candidate_result_id, NEW.candidate_result_id);
    END IF;
    SELECT status INTO revision_state FROM submission_revision WHERE id = revision_id;
    IF revision_state IS DISTINCT FROM 'DRAFT'::revision_status THEN
      RAISE EXCEPTION 'Results in submitted revisions are immutable' USING ERRCODE = 'insufficient_privilege';
    END IF;
  END IF;
  RETURN CASE WHEN TG_OP = 'DELETE' THEN OLD ELSE NEW END;
END;
$$;
CREATE TRIGGER submission_revision_immutable_trg
BEFORE UPDATE OR DELETE ON submission_revision
FOR EACH ROW EXECUTE FUNCTION guard_submitted_revision_mutation();
CREATE TRIGGER candidate_result_revision_guard_trg
BEFORE INSERT OR UPDATE OR DELETE ON candidate_result
FOR EACH ROW EXECUTE FUNCTION guard_submitted_revision_mutation();
CREATE TRIGGER learning_area_result_revision_guard_trg
BEFORE INSERT OR UPDATE OR DELETE ON learning_area_result
FOR EACH ROW EXECUTE FUNCTION guard_submitted_revision_mutation();

-- Source evidence, published snapshots, snapshot rows and audit events are append-only.
CREATE OR REPLACE FUNCTION reject_update_delete()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION '% rows are immutable', TG_TABLE_NAME USING ERRCODE = 'insufficient_privilege';
END;
$$;
CREATE TRIGGER source_file_immutable_trg
BEFORE UPDATE OR DELETE ON source_file FOR EACH ROW EXECUTE FUNCTION reject_update_delete();
CREATE TRIGGER published_snapshot_immutable_trg
BEFORE UPDATE OR DELETE ON published_snapshot FOR EACH ROW EXECUTE FUNCTION reject_update_delete();
CREATE TRIGGER snapshot_candidate_immutable_trg
BEFORE UPDATE OR DELETE ON snapshot_candidate_result FOR EACH ROW EXECUTE FUNCTION reject_update_delete();
CREATE TRIGGER snapshot_aggregate_immutable_trg
BEFORE UPDATE OR DELETE ON snapshot_aggregate FOR EACH ROW EXECUTE FUNCTION reject_update_delete();
CREATE TRIGGER audit_event_append_only_trg
BEFORE UPDATE OR DELETE ON audit_event FOR EACH ROW EXECUTE FUNCTION reject_update_delete();

-- Note: overlap triggers must run under SERIALIZABLE isolation or acquire a
-- transaction-scoped advisory lock keyed by school/learner to prevent races.
-- The application transaction layer must acquire that lock before writes.


-- Candidate streams must belong to the school participating in the assessment.
CREATE OR REPLACE FUNCTION enforce_candidate_stream_school()
RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE participation_school uuid;
DECLARE stream_school uuid;
BEGIN
  IF NEW.school_stream_id IS NULL THEN
    RETURN NEW;
  END IF;
  SELECT cs.school_id INTO participation_school
    FROM assessment_school aps
    JOIN council_school cs ON cs.id = aps.council_school_id
    WHERE aps.id = NEW.assessment_school_id;
  SELECT school_id INTO stream_school FROM school_stream WHERE id = NEW.school_stream_id;
  IF participation_school IS NULL OR stream_school IS NULL
     OR participation_school <> stream_school THEN
    RAISE EXCEPTION 'Candidate stream must belong to the participating school'
      USING ERRCODE = 'foreign_key_violation';
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER candidate_stream_school_trg
BEFORE INSERT OR UPDATE OF assessment_school_id, school_stream_id
ON assessment_candidate FOR EACH ROW
EXECUTE FUNCTION enforce_candidate_stream_school();
