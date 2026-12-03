-- Enforce append-only council report review evidence and immutable published versions.
-- A publication may only change status from PUBLISHED to SUPERSEDED; no report content or identity may change.

CREATE OR REPLACE FUNCTION guard_publication_mutation()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'Publication records cannot be deleted' USING ERRCODE = 'insufficient_privilege';
  END IF;

  IF OLD.status = 'PUBLISHED'::publication_status
     AND NEW.status = 'SUPERSEDED'::publication_status
     AND NEW.id IS NOT DISTINCT FROM OLD.id
     AND NEW.published_snapshot_id IS NOT DISTINCT FROM OLD.published_snapshot_id
     AND NEW.version IS NOT DISTINCT FROM OLD.version
     AND NEW.published_by IS NOT DISTINCT FROM OLD.published_by
     AND NEW.published_at IS NOT DISTINCT FROM OLD.published_at
     AND NEW.supersedes_publication_id IS NOT DISTINCT FROM OLD.supersedes_publication_id THEN
    RETURN NEW;
  END IF;

  RAISE EXCEPTION 'Publication content is immutable; only PUBLISHED to SUPERSEDED is permitted'
    USING ERRCODE = 'insufficient_privilege';
END;
$$;

CREATE TRIGGER publication_immutable_trg
BEFORE UPDATE OR DELETE ON publication
FOR EACH ROW EXECUTE FUNCTION guard_publication_mutation();

CREATE OR REPLACE FUNCTION reject_publication_approval_mutation()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'Publication review decisions are append-only' USING ERRCODE = 'insufficient_privilege';
END;
$$;

CREATE TRIGGER publication_approval_append_only_trg
BEFORE UPDATE OR DELETE ON publication_approval
FOR EACH ROW EXECUTE FUNCTION reject_publication_approval_mutation();

-- A snapshot can be published once, and a publication can have at most one successor.
CREATE UNIQUE INDEX publication_snapshot_once_uq ON publication(published_snapshot_id);
CREATE UNIQUE INDEX publication_single_successor_uq
  ON publication(supersedes_publication_id)
  WHERE supersedes_publication_id IS NOT NULL;

-- Serialize and validate every official publication at the database boundary.
-- The assessment row is the lock shared by all report types and application publication actions.
CREATE OR REPLACE FUNCTION enforce_publication_version_chain()
RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE target_assessment_id uuid;
DECLARE target_report_type text;
DECLARE latest_publication_id uuid;
DECLARE latest_status publication_status;
DECLARE latest_version integer;
DECLARE expected_version integer;
BEGIN
  IF NEW.status <> 'PUBLISHED'::publication_status THEN
    RAISE EXCEPTION 'New publication records must be created in PUBLISHED state'
      USING ERRCODE = 'check_violation';
  END IF;

  SELECT rr.assessment_id, rd.report_type
    INTO target_assessment_id, target_report_type
    FROM published_snapshot ps
    JOIN report_run rr ON rr.id = ps.report_run_id
    JOIN report_definition rd ON rd.id = rr.report_definition_id
    WHERE ps.id = NEW.published_snapshot_id;
  IF target_assessment_id IS NULL THEN
    RAISE EXCEPTION 'Publication snapshot has no report definition'
      USING ERRCODE = 'foreign_key_violation';
  END IF;

  PERFORM 1 FROM assessment WHERE id = target_assessment_id FOR UPDATE;

  IF EXISTS (
    SELECT 1
      FROM publication p
      JOIN published_snapshot ps ON ps.id = p.published_snapshot_id
      JOIN report_run rr ON rr.id = ps.report_run_id
      JOIN report_definition rd ON rd.id = rr.report_definition_id
      WHERE rr.assessment_id = target_assessment_id
        AND rd.report_type = target_report_type
        AND p.status = 'PUBLISHED'::publication_status
  ) THEN
    RAISE EXCEPTION 'A current publication already exists for this assessment and report type'
      USING ERRCODE = 'unique_violation';
  END IF;

  SELECT p.id, p.status, p.version
    INTO latest_publication_id, latest_status, latest_version
    FROM publication p
    JOIN published_snapshot ps ON ps.id = p.published_snapshot_id
    JOIN report_run rr ON rr.id = ps.report_run_id
    JOIN report_definition rd ON rd.id = rr.report_definition_id
    WHERE rr.assessment_id = target_assessment_id
      AND rd.report_type = target_report_type
    ORDER BY p.version DESC
    LIMIT 1
    FOR UPDATE OF p;

  expected_version := COALESCE(latest_version, 0) + 1;
  IF NEW.version <> expected_version THEN
    RAISE EXCEPTION 'Publication version must be the next version: %', expected_version
      USING ERRCODE = 'check_violation';
  END IF;

  IF latest_publication_id IS NULL THEN
    IF NEW.supersedes_publication_id IS NOT NULL THEN
      RAISE EXCEPTION 'First publication cannot supersede another publication'
        USING ERRCODE = 'check_violation';
    END IF;
  ELSE
    IF latest_status <> 'SUPERSEDED'::publication_status
       OR NEW.supersedes_publication_id IS DISTINCT FROM latest_publication_id THEN
      RAISE EXCEPTION 'Corrected publication must supersede the latest superseded version'
        USING ERRCODE = 'check_violation';
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

CREATE TRIGGER publication_version_chain_trg
BEFORE INSERT ON publication
FOR EACH ROW EXECUTE FUNCTION enforce_publication_version_chain();

CREATE OR REPLACE FUNCTION guard_published_report_run_mutation()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' AND OLD.status = 'PUBLISHED' THEN
    RAISE EXCEPTION 'Published report runs cannot be deleted' USING ERRCODE = 'insufficient_privilege';
  END IF;
  IF TG_OP = 'UPDATE' AND OLD.status = 'PUBLISHED' AND (
    NEW.status IS DISTINCT FROM OLD.status
    OR NEW.id IS DISTINCT FROM OLD.id
    OR NEW.assessment_id IS DISTINCT FROM OLD.assessment_id
    OR NEW.report_definition_id IS DISTINCT FROM OLD.report_definition_id
    OR NEW.source_manifest IS DISTINCT FROM OLD.source_manifest
    OR NEW.requested_by IS DISTINCT FROM OLD.requested_by
    OR NEW.started_at IS DISTINCT FROM OLD.started_at
    OR NEW.completed_at IS DISTINCT FROM OLD.completed_at
  ) THEN
    RAISE EXCEPTION 'Published report runs are immutable' USING ERRCODE = 'insufficient_privilege';
  END IF;
  RETURN CASE WHEN TG_OP = 'DELETE' THEN OLD ELSE NEW END;
END;
$$;

CREATE TRIGGER published_report_run_immutable_trg
BEFORE UPDATE OR DELETE ON report_run
FOR EACH ROW EXECUTE FUNCTION guard_published_report_run_mutation();

CREATE OR REPLACE FUNCTION guard_published_report_content()
RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE old_run_status text;
DECLARE new_run_status text;
BEGIN
  IF TG_OP IN ('UPDATE', 'DELETE') THEN
    SELECT status INTO old_run_status FROM report_run WHERE id = OLD.report_run_id;
    IF old_run_status = 'PUBLISHED' THEN
      RAISE EXCEPTION 'Published report content is immutable' USING ERRCODE = 'insufficient_privilege';
    END IF;
  END IF;
  IF TG_OP IN ('INSERT', 'UPDATE') THEN
    SELECT status INTO new_run_status FROM report_run WHERE id = NEW.report_run_id;
    IF new_run_status = 'PUBLISHED' THEN
      RAISE EXCEPTION 'Published report content is immutable' USING ERRCODE = 'insufficient_privilege';
    END IF;
  END IF;
  RETURN CASE WHEN TG_OP = 'DELETE' THEN OLD ELSE NEW END;
END;
$$;

CREATE TRIGGER published_report_artifact_guard_trg
BEFORE INSERT OR UPDATE OR DELETE ON report_artifact
FOR EACH ROW EXECUTE FUNCTION guard_published_report_content();

CREATE TRIGGER published_report_narrative_guard_trg
BEFORE INSERT OR UPDATE OR DELETE ON report_narrative_revision
FOR EACH ROW EXECUTE FUNCTION guard_published_report_content();
