-- Capture one immutable, assessment-scoped geography snapshot per participating school.
ALTER TABLE assessment_school
  ADD CONSTRAINT assessment_school_geography_snapshot_ck CHECK (
    geography_snapshot IS NULL OR (
      jsonb_typeof(geography_snapshot) = 'object'
      AND geography_snapshot->>'schemaVersion' = '1'
      AND COALESCE(geography_snapshot->>'status' IN ('COMPLETE', 'INCOMPLETE', 'UNASSIGNED', 'INVALID'), false)
    )
  );

-- Serialize school-geography changes with assessment-open snapshots.
-- The same advisory key is acquired by the application before it reads assignments.
CREATE OR REPLACE FUNCTION prevent_school_geography_overlap()
RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE lock_keys text[];
DECLARE lock_key text;
BEGIN
  IF TG_OP = 'DELETE' THEN
    lock_keys := ARRAY['school_geography:' || OLD.school_id::text || ':' || OLD.level::text];
  ELSE
    lock_keys := ARRAY['school_geography:' || NEW.school_id::text || ':' || NEW.level::text];
    IF TG_OP = 'UPDATE' THEN
      lock_keys := array_append(lock_keys, 'school_geography:' || OLD.school_id::text || ':' || OLD.level::text);
    END IF;
  END IF;

  FOR lock_key IN
    SELECT DISTINCT item FROM unnest(lock_keys) AS keys(item) ORDER BY item
  LOOP
    PERFORM pg_advisory_xact_lock(hashtextextended(lock_key, 0));
  END LOOP;

  IF TG_OP = 'DELETE' THEN
    RETURN OLD;
  END IF;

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

DROP TRIGGER school_geography_no_overlap_trg ON school_geography;
CREATE TRIGGER school_geography_no_overlap_trg
BEFORE INSERT OR UPDATE OF school_id, geography_node_id, level, valid_from, valid_to OR DELETE
ON school_geography
FOR EACH ROW EXECUTE FUNCTION prevent_school_geography_overlap();

-- A geography snapshot is a one-time write while the assessment is CONFIGURED.
-- Participation rows become non-deletable once the assessment has opened.
CREATE OR REPLACE FUNCTION guard_assessment_school_geography_snapshot()
RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE parent_status assessment_status;
DECLARE parent_participation_status participation_status;
BEGIN
  IF TG_OP = 'INSERT' THEN
    SELECT status INTO parent_status
      FROM assessment
      WHERE id = NEW.assessment_id;
    IF parent_status NOT IN ('DRAFT'::assessment_status, 'CONFIGURED'::assessment_status)
       OR NEW.geography_snapshot IS NOT NULL THEN
      RAISE EXCEPTION 'Assessment participations cannot be added or pre-populated after configuration'
        USING ERRCODE = 'insufficient_privilege';
    END IF;
    RETURN NEW;
  END IF;

  SELECT status INTO parent_status
    FROM assessment
    WHERE id = OLD.assessment_id;
  parent_participation_status := OLD.status;

  IF TG_OP = 'DELETE' THEN
    IF parent_status NOT IN ('DRAFT'::assessment_status, 'CONFIGURED'::assessment_status) THEN
      RAISE EXCEPTION 'Assessment participations cannot be deleted after opening'
        USING ERRCODE = 'insufficient_privilege';
    END IF;
    RETURN OLD;
  END IF;

  IF OLD.geography_snapshot IS NOT NULL
     OR NEW.geography_snapshot IS NULL
     OR parent_status <> 'CONFIGURED'::assessment_status
     OR parent_participation_status NOT IN ('ACCEPTED'::participation_status, 'ACTIVE'::participation_status) THEN
    RAISE EXCEPTION 'Assessment geography snapshot can only be written once for an accepted participation while CONFIGURED'
      USING ERRCODE = 'insufficient_privilege';
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER assessment_school_geography_snapshot_guard_trg
BEFORE INSERT OR UPDATE OF geography_snapshot OR DELETE
ON assessment_school
FOR EACH ROW EXECUTE FUNCTION guard_assessment_school_geography_snapshot();

-- Prevent direct database updates from opening an assessment without snapshots.
CREATE OR REPLACE FUNCTION require_assessment_geography_snapshots()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF OLD.status = 'CONFIGURED'::assessment_status
     AND NEW.status = 'OPEN'::assessment_status
     AND EXISTS (
       SELECT 1
       FROM assessment_school participation
       WHERE participation.assessment_id = NEW.id
         AND participation.status IN ('ACCEPTED'::participation_status, 'ACTIVE'::participation_status)
         AND (
           participation.geography_snapshot IS NULL
           OR jsonb_typeof(participation.geography_snapshot) <> 'object'
           OR participation.geography_snapshot->>'schemaVersion' <> '1'
         )
     ) THEN
    RAISE EXCEPTION 'Every accepted assessment participation requires a geography snapshot before opening'
      USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER assessment_geography_snapshot_required_trg
BEFORE UPDATE OF status ON assessment
FOR EACH ROW EXECUTE FUNCTION require_assessment_geography_snapshots();
