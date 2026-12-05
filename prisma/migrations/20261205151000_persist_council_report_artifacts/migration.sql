-- Generated artifacts are append-only evidence. A published report may gain a newly generated
-- export artifact, but neither an artifact nor a narrative revision can be changed after publication.

CREATE OR REPLACE FUNCTION guard_published_report_content()
RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE target_run_id uuid;
DECLARE target_run_status text;
BEGIN
  IF TG_OP IN ('UPDATE', 'DELETE') THEN
    target_run_id := OLD.report_run_id;
    SELECT status INTO target_run_status FROM report_run WHERE id = target_run_id;
    IF TG_TABLE_NAME = 'report_artifact' OR target_run_status = 'PUBLISHED' THEN
      RAISE EXCEPTION 'Report artifacts are append-only and published report content is immutable'
        USING ERRCODE = 'insufficient_privilege';
    END IF;
    RETURN OLD;
  END IF;

  IF TG_OP = 'INSERT' THEN
    target_run_id := NEW.report_run_id;
    SELECT status INTO target_run_status FROM report_run WHERE id = target_run_id;
    IF TG_TABLE_NAME = 'report_narrative_revision' AND target_run_status = 'PUBLISHED' THEN
      RAISE EXCEPTION 'Published report content is immutable' USING ERRCODE = 'insufficient_privilege';
    END IF;
    RETURN NEW;
  END IF;

  RETURN NULL;
END;
$$;
