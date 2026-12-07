-- Allow school administrators and teachers to read only their school's published assessment results.
INSERT INTO permission (id, code, description)
VALUES (
  gen_random_uuid(),
  'school.assessments.results.read',
  'View published assessment results within the assigned school and teaching assignments.'
)
ON CONFLICT (code) DO UPDATE
SET description = EXCLUDED.description;

INSERT INTO role_permission (role_id, permission_id)
SELECT r.id, p.id
FROM role r
JOIN permission p ON p.code = 'school.assessments.results.read'
WHERE r.code IN ('SCHOOL_ADMIN', 'SCHOOL_TEACHER')
ON CONFLICT DO NOTHING;
