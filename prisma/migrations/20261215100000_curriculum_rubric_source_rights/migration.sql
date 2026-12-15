CREATE TYPE curriculum_source_rights_status AS ENUM ('NOT_REVIEWED','PERMISSION_REQUIRED','PERMISSION_GRANTED','OPEN_LICENSE','RESTRICTED_REFERENCE_ONLY');
CREATE TABLE curriculum_rubric_source_rights_review (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 review_sequence bigserial NOT NULL UNIQUE,
 curriculum_rubric_version_id uuid NOT NULL,
 status curriculum_source_rights_status NOT NULL,
 evidence_reference text NOT NULL CHECK (length(btrim(evidence_reference)) BETWEEN 1 AND 500),
 evidence_url text CHECK (evidence_url IS NULL OR (length(btrim(evidence_url)) >= 1 AND length(btrim(evidence_url)) <= 2048 AND evidence_url ~ '^https://')),
 notes text CHECK (notes IS NULL OR length(notes) <= 2000),
 reviewed_by uuid NOT NULL REFERENCES app_user(id) ON DELETE RESTRICT ON UPDATE CASCADE,
 reviewed_at timestamptz(6) NOT NULL DEFAULT now(),
 CONSTRAINT curriculum_rubric_source_rights_review_curriculum_rubric_v_fkey
   FOREIGN KEY (curriculum_rubric_version_id) REFERENCES curriculum_rubric_version(id) ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE INDEX curriculum_rubric_rights_latest_idx ON curriculum_rubric_source_rights_review (curriculum_rubric_version_id, review_sequence);
CREATE OR REPLACE FUNCTION guard_curriculum_rubric_source_rights_review_immutable()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 RAISE EXCEPTION 'Curriculum source-rights reviews are append-only; add a new review decision' USING ERRCODE = 'insufficient_privilege';
END;
$$;
CREATE TRIGGER curriculum_rubric_source_rights_review_immutable_trg
BEFORE UPDATE OR DELETE ON curriculum_rubric_source_rights_review
FOR EACH ROW EXECUTE FUNCTION guard_curriculum_rubric_source_rights_review_immutable();

CREATE OR REPLACE FUNCTION guard_assessment_rubric_version()
RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE assessment_state assessment_status;
BEGIN
 IF TG_OP <> 'INSERT' THEN
  RAISE EXCEPTION 'Assessment rubric selections are immutable; insert a new version' USING ERRCODE = 'insufficient_privilege';
 END IF;
 SELECT a.status INTO assessment_state FROM assessment_learning_area la
 JOIN assessment_grade g ON g.id = la.assessment_grade_id
 JOIN assessment a ON a.id = g.assessment_id WHERE la.id = NEW.assessment_learning_area_id;
 IF assessment_state IS DISTINCT FROM 'DRAFT'::assessment_status THEN
  RAISE EXCEPTION 'Rubric selection is locked after assessment configuration' USING ERRCODE = 'insufficient_privilege';
 END IF;
 IF NEW.curriculum_rubric_version_id IS NOT NULL AND NOT EXISTS (
  SELECT 1 FROM curriculum_rubric_version source
  JOIN assessment_learning_area la ON la.id = NEW.assessment_learning_area_id
  JOIN assessment_grade grade ON grade.id = la.assessment_grade_id
  WHERE source.id = NEW.curriculum_rubric_version_id AND source.verified = true
   AND source.grade_code = grade.grade_code AND source.learning_area_code = la.code
   AND COALESCE((
    SELECT rights.status IN ('PERMISSION_GRANTED'::curriculum_source_rights_status,'OPEN_LICENSE'::curriculum_source_rights_status)
    FROM curriculum_rubric_source_rights_review rights
    WHERE rights.curriculum_rubric_version_id = source.id
    ORDER BY rights.reviewed_at DESC, rights.id DESC LIMIT 1
   ),false)
 ) THEN
  RAISE EXCEPTION 'Selected curriculum rubric must be verified, rights-cleared and match the assessment grade and learning area' USING ERRCODE = 'check_violation';
 END IF;
 IF NEW.source = 'CURRICULUM_DEFAULT' AND NEW.curriculum_rubric_version_id IS NULL THEN
  RAISE EXCEPTION 'Curriculum default selection requires a verified, rights-cleared curriculum rubric' USING ERRCODE = 'check_violation';
 END IF;
 RETURN NEW;
END;
$$;
