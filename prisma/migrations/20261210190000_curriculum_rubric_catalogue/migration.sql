-- Versioned, source-attributed curriculum rubrics and immutable assessment selections.
CREATE TYPE rubric_provenance AS ENUM ('KICD_CURRICULUM', 'KNEC_ASSESSMENT', 'COUNCIL_OVERRIDE');
CREATE TYPE assessment_rubric_source AS ENUM ('CURRICULUM_DEFAULT', 'ASSESSMENT_OVERRIDE');

CREATE TABLE curriculum_rubric_version (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  curriculum_version text NOT NULL,
  grade_code text NOT NULL,
  learning_area_code text NOT NULL,
  version integer NOT NULL CHECK (version > 0),
  provenance rubric_provenance NOT NULL,
  title text NOT NULL,
  source_title text NOT NULL,
  source_url text NOT NULL CHECK (length(btrim(source_url)) > 0),
  source_page text,
  source_checksum text,
  effective_from timestamptz(6),
  effective_to timestamptz(6),
  verified boolean NOT NULL DEFAULT false,
  verified_at timestamptz(6),
  verified_by uuid REFERENCES app_user(id) ON DELETE RESTRICT ON UPDATE CASCADE,
  created_at timestamptz(6) NOT NULL DEFAULT now(),
  CONSTRAINT curriculum_rubric_version_provenance_ck CHECK (provenance <> 'COUNCIL_OVERRIDE'),
  CONSTRAINT curriculum_rubric_version_effective_period_ck
    CHECK (effective_to IS NULL OR effective_from IS NULL OR effective_to > effective_from),
  CONSTRAINT curriculum_rubric_version_verification_ck
    CHECK ((verified = false AND verified_at IS NULL AND verified_by IS NULL)
        OR (verified = true AND verified_at IS NOT NULL AND verified_by IS NOT NULL)),
  CONSTRAINT curriculum_rubric_version_unique UNIQUE (curriculum_version, grade_code, learning_area_code, version)
);
CREATE INDEX curriculum_rubric_lookup_idx
  ON curriculum_rubric_version (grade_code, learning_area_code, verified, effective_from, effective_to);

CREATE TABLE curriculum_rubric_criterion (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  curriculum_rubric_version_id uuid NOT NULL REFERENCES curriculum_rubric_version(id) ON DELETE RESTRICT ON UPDATE CASCADE,
  code text NOT NULL,
  title text NOT NULL,
  description text NOT NULL,
  strand text,
  sub_strand text,
  learning_outcome text,
  display_order integer NOT NULL CHECK (display_order > 0),
  CONSTRAINT curriculum_rubric_criterion_code_uq UNIQUE (curriculum_rubric_version_id, code),
  CONSTRAINT curriculum_rubric_criterion_order_uq UNIQUE (curriculum_rubric_version_id, display_order)
);

CREATE TABLE curriculum_rubric_performance_level (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  curriculum_rubric_version_id uuid NOT NULL REFERENCES curriculum_rubric_version(id) ON DELETE RESTRICT ON UPDATE CASCADE,
  code text NOT NULL,
  label text NOT NULL,
  display_order integer NOT NULL CHECK (display_order > 0),
  CONSTRAINT curriculum_rubric_level_code_uq UNIQUE (curriculum_rubric_version_id, code),
  CONSTRAINT curriculum_rubric_level_order_uq UNIQUE (curriculum_rubric_version_id, display_order)
);

CREATE TABLE curriculum_rubric_descriptor (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  criterion_id uuid NOT NULL REFERENCES curriculum_rubric_criterion(id) ON DELETE RESTRICT ON UPDATE CASCADE,
  performance_level_id uuid NOT NULL REFERENCES curriculum_rubric_performance_level(id) ON DELETE RESTRICT ON UPDATE CASCADE,
  descriptor text NOT NULL,
  CONSTRAINT curriculum_rubric_descriptor_pair_uq UNIQUE (criterion_id, performance_level_id)
);

CREATE TABLE curriculum_rubric_numeric_band (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  curriculum_rubric_version_id uuid NOT NULL REFERENCES curriculum_rubric_version(id) ON DELETE RESTRICT ON UPDATE CASCADE,
  code text NOT NULL,
  label text NOT NULL,
  lower_bound numeric(8,3) NOT NULL,
  upper_bound numeric(8,3),
  display_order integer NOT NULL CHECK (display_order > 0),
  CONSTRAINT curriculum_rubric_numeric_band_bounds_ck CHECK (upper_bound IS NULL OR upper_bound >= lower_bound),
  CONSTRAINT curriculum_rubric_numeric_band_code_uq UNIQUE (curriculum_rubric_version_id, code),
  CONSTRAINT curriculum_rubric_numeric_band_order_uq UNIQUE (curriculum_rubric_version_id, display_order)
);

CREATE TABLE assessment_learning_area_rubric_version (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  assessment_learning_area_id uuid NOT NULL REFERENCES assessment_learning_area(id) ON DELETE RESTRICT ON UPDATE CASCADE,
  version integer NOT NULL CHECK (version > 0),
  source assessment_rubric_source NOT NULL,
  curriculum_rubric_version_id uuid REFERENCES curriculum_rubric_version(id) ON DELETE RESTRICT ON UPDATE CASCADE,
  reason text,
  definition_snapshot jsonb NOT NULL CHECK (jsonb_typeof(definition_snapshot) = 'object'),
  created_by uuid NOT NULL REFERENCES app_user(id) ON DELETE RESTRICT ON UPDATE CASCADE,
  created_at timestamptz(6) NOT NULL DEFAULT now(),
  CONSTRAINT assessment_learning_area_rubric_version_unique UNIQUE (assessment_learning_area_id, version),
  CONSTRAINT assessment_learning_area_rubric_source_ck CHECK (
    (source = 'CURRICULUM_DEFAULT' AND curriculum_rubric_version_id IS NOT NULL AND reason IS NULL)
    OR
    (source = 'ASSESSMENT_OVERRIDE' AND reason IS NOT NULL AND length(btrim(reason)) BETWEEN 5 AND 1000)
  )
);
CREATE INDEX assessment_learning_area_rubric_version_idx
  ON assessment_learning_area_rubric_version (assessment_learning_area_id, created_at);

-- Descriptors must pair a criterion and level from the same curriculum version.
CREATE OR REPLACE FUNCTION enforce_curriculum_rubric_descriptor_scope()
RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE criterion_version uuid;
DECLARE level_version uuid;
BEGIN
  SELECT curriculum_rubric_version_id INTO criterion_version
    FROM curriculum_rubric_criterion WHERE id = NEW.criterion_id;
  SELECT curriculum_rubric_version_id INTO level_version
    FROM curriculum_rubric_performance_level WHERE id = NEW.performance_level_id;
  IF criterion_version IS NULL OR level_version IS NULL OR criterion_version <> level_version THEN
    RAISE EXCEPTION 'Rubric descriptor criterion and performance level must belong to the same rubric version'
      USING ERRCODE = 'foreign_key_violation';
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER curriculum_rubric_descriptor_scope_trg
BEFORE INSERT OR UPDATE OF criterion_id, performance_level_id
ON curriculum_rubric_descriptor
FOR EACH ROW EXECUTE FUNCTION enforce_curriculum_rubric_descriptor_scope();

-- Catalogue rows are source evidence. Corrected content is a new version, never an edit.
CREATE OR REPLACE FUNCTION guard_curriculum_rubric_catalogue_immutable()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'Curriculum rubric catalogue records are immutable; create a new version'
    USING ERRCODE = 'insufficient_privilege';
END;
$$;
CREATE TRIGGER curriculum_rubric_version_immutable_trg
BEFORE UPDATE OR DELETE ON curriculum_rubric_version
FOR EACH ROW EXECUTE FUNCTION guard_curriculum_rubric_catalogue_immutable();
CREATE TRIGGER curriculum_rubric_criterion_immutable_trg
BEFORE UPDATE OR DELETE ON curriculum_rubric_criterion
FOR EACH ROW EXECUTE FUNCTION guard_curriculum_rubric_catalogue_immutable();
CREATE TRIGGER curriculum_rubric_level_immutable_trg
BEFORE UPDATE OR DELETE ON curriculum_rubric_performance_level
FOR EACH ROW EXECUTE FUNCTION guard_curriculum_rubric_catalogue_immutable();
CREATE TRIGGER curriculum_rubric_descriptor_immutable_trg
BEFORE UPDATE OR DELETE ON curriculum_rubric_descriptor
FOR EACH ROW EXECUTE FUNCTION guard_curriculum_rubric_catalogue_immutable();
CREATE TRIGGER curriculum_rubric_numeric_band_immutable_trg
BEFORE UPDATE OR DELETE ON curriculum_rubric_numeric_band
FOR EACH ROW EXECUTE FUNCTION guard_curriculum_rubric_catalogue_immutable();

-- An assessment selection can only be added while its assessment is still a draft.
-- It is append-only; changing the selection means inserting the next version.
CREATE OR REPLACE FUNCTION guard_assessment_rubric_version()
RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE assessment_state assessment_status;
BEGIN
  IF TG_OP <> 'INSERT' THEN
    RAISE EXCEPTION 'Assessment rubric selections are immutable; insert a new version'
      USING ERRCODE = 'insufficient_privilege';
  END IF;
  SELECT a.status INTO assessment_state
  FROM assessment_learning_area la
  JOIN assessment_grade g ON g.id = la.assessment_grade_id
  JOIN assessment a ON a.id = g.assessment_id
  WHERE la.id = NEW.assessment_learning_area_id;
  IF assessment_state IS DISTINCT FROM 'DRAFT'::assessment_status THEN
    RAISE EXCEPTION 'Rubric selection is locked after assessment configuration'
      USING ERRCODE = 'insufficient_privilege';
  END IF;
  IF NEW.curriculum_rubric_version_id IS NOT NULL AND NOT EXISTS (
    SELECT 1
    FROM curriculum_rubric_version source
    JOIN assessment_learning_area la ON la.id = NEW.assessment_learning_area_id
    JOIN assessment_grade grade ON grade.id = la.assessment_grade_id
    WHERE source.id = NEW.curriculum_rubric_version_id
      AND source.verified = true
      AND source.grade_code = grade.grade_code
      AND source.learning_area_code = la.code
  ) THEN
    RAISE EXCEPTION 'Selected curriculum rubric must be verified and match the assessment grade and learning area'
      USING ERRCODE = 'check_violation';
  END IF;
  IF NEW.source = 'CURRICULUM_DEFAULT' AND NEW.curriculum_rubric_version_id IS NULL THEN
    RAISE EXCEPTION 'Curriculum default selection requires a verified curriculum rubric'
      USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER assessment_learning_area_rubric_version_guard_trg
BEFORE INSERT OR UPDATE OR DELETE ON assessment_learning_area_rubric_version
FOR EACH ROW EXECUTE FUNCTION guard_assessment_rubric_version();
