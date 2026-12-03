-- PostgreSQL 18.7 runtime invariants not expressible in Prisma's schema language.

-- Candidate streams are owned by the same school as the assessment participation.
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
  SELECT school_id INTO stream_school
    FROM school_stream WHERE id = NEW.school_stream_id;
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

-- Serialize overlap checks for the same logical key. Advisory transaction locks
-- close the read-before-write race under READ COMMITTED without a new extension.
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
