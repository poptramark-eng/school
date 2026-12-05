-- School-admin-managed teacher assignments for assessment learning areas and class streams.
CREATE TABLE teacher_assignment (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  membership_id uuid NOT NULL REFERENCES membership(id) ON DELETE RESTRICT ON UPDATE CASCADE,
  assessment_learning_area_id uuid NOT NULL REFERENCES assessment_learning_area(id) ON DELETE RESTRICT ON UPDATE CASCADE,
  school_stream_id uuid REFERENCES school_stream(id) ON DELETE RESTRICT ON UPDATE CASCADE,
  assigned_by uuid NOT NULL REFERENCES app_user(id) ON DELETE RESTRICT ON UPDATE CASCADE,
  status account_status NOT NULL DEFAULT 'ACTIVE',
  created_at timestamptz(6) NOT NULL DEFAULT now()
);

CREATE INDEX teacher_assignment_membership_id_status_idx
  ON teacher_assignment (membership_id, status);
CREATE INDEX teacher_assignment_assessment_learning_area_id_status_idx
  ON teacher_assignment (assessment_learning_area_id, status);
CREATE INDEX teacher_assignment_school_stream_id_status_idx
  ON teacher_assignment (school_stream_id, status);

CREATE UNIQUE INDEX teacher_assignment_active_school_scope_uq
  ON teacher_assignment (membership_id, assessment_learning_area_id)
  WHERE school_stream_id IS NULL AND status = 'ACTIVE';
CREATE UNIQUE INDEX teacher_assignment_active_stream_scope_uq
  ON teacher_assignment (membership_id, assessment_learning_area_id, school_stream_id)
  WHERE school_stream_id IS NOT NULL AND status = 'ACTIVE';

CREATE OR REPLACE FUNCTION enforce_teacher_assignment_scope()
RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  assignment_school_id uuid;
  assignment_membership_status membership_status;
  assignment_membership_starts_at timestamptz(6);
  assignment_membership_ends_at timestamptz(6);
  assignment_area_status account_status;
  assignment_grade_status account_status;
  assignment_assessment_id uuid;
BEGIN
  SELECT m.school_id, m.status, m.starts_at, m.ends_at, la.status, g.status, g.assessment_id
    INTO assignment_school_id, assignment_membership_status, assignment_membership_starts_at,
         assignment_membership_ends_at, assignment_area_status, assignment_grade_status, assignment_assessment_id
  FROM membership m
  JOIN assessment_learning_area la ON la.id = NEW.assessment_learning_area_id
  JOIN assessment_grade g ON g.id = la.assessment_grade_id
  WHERE m.id = NEW.membership_id
    AND m.scope = 'SCHOOL'
    AND m.council_id IS NULL;

  IF TG_OP = 'UPDATE' AND NEW.status <> 'ACTIVE' THEN
    RETURN NEW;
  END IF;

  IF assignment_school_id IS NULL OR assignment_membership_status <> 'ACTIVE'
     OR (assignment_membership_starts_at IS NOT NULL AND assignment_membership_starts_at > now())
     OR (assignment_membership_ends_at IS NOT NULL AND assignment_membership_ends_at <= now())
     OR assignment_area_status <> 'ACTIVE' OR assignment_grade_status <> 'ACTIVE' THEN
    RAISE EXCEPTION 'Teacher assignment requires an active school membership and learning area'
      USING ERRCODE = 'check_violation';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM membership_role mr
    JOIN role r ON r.id = mr.role_id
    WHERE mr.membership_id = NEW.membership_id AND r.code = 'SCHOOL_TEACHER'
  ) THEN
    RAISE EXCEPTION 'Teaching assignments can only be granted to school teacher memberships'
      USING ERRCODE = 'check_violation';
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM assessment_school participation
    JOIN council_school affiliation ON affiliation.id = participation.council_school_id
    JOIN school school_record ON school_record.id = affiliation.school_id
    JOIN assessment assessment_record ON assessment_record.id = participation.assessment_id
    WHERE participation.assessment_id = assignment_assessment_id
      AND participation.status IN ('ACCEPTED', 'ACTIVE')
      AND affiliation.school_id = assignment_school_id
      AND affiliation.status = 'ACTIVE'
      AND school_record.status = 'ACTIVE'
      AND assessment_record.status <> 'ARCHIVED'
  ) THEN
    RAISE EXCEPTION 'Teaching assignment assessment must be accepted by the teacher school'
      USING ERRCODE = 'check_violation';
  END IF;

  IF NEW.school_stream_id IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM school_stream stream_record
    WHERE stream_record.id = NEW.school_stream_id
      AND stream_record.school_id = assignment_school_id
      AND stream_record.status = 'ACTIVE'
  ) THEN
    RAISE EXCEPTION 'Teaching assignment stream must belong to the teacher school and be active'
      USING ERRCODE = 'check_violation';
  END IF;

  RETURN NEW;
END;
$$;

CREATE TRIGGER teacher_assignment_scope_trg
BEFORE INSERT OR UPDATE OF membership_id, assessment_learning_area_id, school_stream_id, status
ON teacher_assignment
FOR EACH ROW EXECUTE FUNCTION enforce_teacher_assignment_scope();

-- Teachers work within explicit teaching assignments. Learner register, candidate
-- selection and bulk workbook import remain school-administrator workflows.
DELETE FROM role_permission rp
USING role r, permission p
WHERE rp.role_id = r.id
  AND rp.permission_id = p.id
  AND r.code = 'SCHOOL_TEACHER'
  AND p.code IN (
    'school.learners.manage',
    'school.assessments.candidates.manage',
    'school.assessments.results.import'
  );
