-- Executed only against a fresh disposable CI database.
\set ON_ERROR_STOP on
BEGIN;

CREATE OR REPLACE FUNCTION pg_temp.expect_rejected(statement text, label text) RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  BEGIN EXECUTE statement;
    RAISE EXCEPTION 'Expected rejection: %', label;
  EXCEPTION WHEN foreign_key_violation OR unique_violation OR check_violation OR exclusion_violation OR insufficient_privilege
    THEN RAISE NOTICE 'PASS: %', label;
  END;
END;
$$;

INSERT INTO council (id,name,slug) VALUES
 ('10000000-0000-0000-0000-000000000001','Council A','council-a'),
 ('10000000-0000-0000-0000-000000000002','Council B','council-b');
INSERT INTO school (id,name,school_type,official_code,normalized_official_code) VALUES
 ('20000000-0000-0000-0000-000000000001','School A','PUBLIC',' sch 001 ','SCH001'),
 ('20000000-0000-0000-0000-000000000002','School B','PUBLIC','SCH002','SCH002');
INSERT INTO council_school (id,council_id,school_id) VALUES
 ('30000000-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000001','20000000-0000-0000-0000-000000000001'),
 ('30000000-0000-0000-0000-000000000002','10000000-0000-0000-0000-000000000002','20000000-0000-0000-0000-000000000002'),
 ('30000000-0000-0000-0000-000000000003','10000000-0000-0000-0000-000000000001','20000000-0000-0000-0000-000000000002');
INSERT INTO assessment (id,council_id,title,slug,period_label,created_by) VALUES
 ('40000000-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000001','Assessment A','assessment-a','2026',gen_random_uuid()),
 ('40000000-0000-0000-0000-000000000002','10000000-0000-0000-0000-000000000002','Assessment B','assessment-b','2026',gen_random_uuid());
INSERT INTO assessment_grade (id,assessment_id,grade_code,grade_label) VALUES
 ('50000000-0000-0000-0000-000000000001','40000000-0000-0000-0000-000000000001','G6','Grade 6'),
 ('50000000-0000-0000-0000-000000000002','40000000-0000-0000-0000-000000000001','G7','Grade 7');
INSERT INTO assessment_school (id,assessment_id,council_id,council_school_id,status) VALUES
 ('60000000-0000-0000-0000-000000000001','40000000-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000001','30000000-0000-0000-0000-000000000001','ACTIVE'),
 ('60000000-0000-0000-0000-000000000003','40000000-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000001','30000000-0000-0000-0000-000000000003','ACTIVE');
INSERT INTO assessment_school (id,assessment_id,council_id,council_school_id,status) VALUES
 ('60000000-0000-0000-0000-000000000002','40000000-0000-0000-0000-000000000002','10000000-0000-0000-0000-000000000002','30000000-0000-0000-0000-000000000002','ACTIVE');
INSERT INTO app_user (id,auth_user_id,display_name,updated_at) VALUES
 ('11000000-0000-0000-0000-000000000001','12000000-0000-0000-0000-000000000001','Import Test User',now());
INSERT INTO source_file (id,storage_key,original_name,mime_type,byte_size,sha256,uploaded_by) VALUES
 ('13000000-0000-0000-0000-000000000001','test/council.xlsx','council.xlsx','application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',1024,repeat('a',64),'11000000-0000-0000-0000-000000000001');
INSERT INTO import_batch (id,source_file_id,assessment_id,assessment_school_id,batch_kind,idempotency_key,initiated_by,status) VALUES
 ('14000000-0000-0000-0000-000000000001','13000000-0000-0000-0000-000000000001','40000000-0000-0000-0000-000000000001',NULL,'COUNCIL_WORKBOOK','parent-test','11000000-0000-0000-0000-000000000001','RECEIVED');
INSERT INTO import_batch (id,source_file_id,assessment_id,assessment_school_id,batch_kind,parent_batch_id,idempotency_key,initiated_by,status) VALUES
 ('14000000-0000-0000-0000-000000000002','13000000-0000-0000-0000-000000000001','40000000-0000-0000-0000-000000000001','60000000-0000-0000-0000-000000000001','COUNCIL_CHILD','14000000-0000-0000-0000-000000000001','child-test','11000000-0000-0000-0000-000000000001','PARSING');
INSERT INTO import_batch (id,source_file_id,assessment_id,assessment_school_id,batch_kind,parent_batch_id,idempotency_key,initiated_by,status) VALUES
 ('14000000-0000-0000-0000-000000000005','13000000-0000-0000-0000-000000000001','40000000-0000-0000-0000-000000000001','60000000-0000-0000-0000-000000000003','COUNCIL_CHILD','14000000-0000-0000-0000-000000000001','child-test-2','11000000-0000-0000-0000-000000000001','PARSING');
INSERT INTO assessment_school_grade (assessment_school_id,assessment_id,assessment_grade_id) VALUES
 ('60000000-0000-0000-0000-000000000001','40000000-0000-0000-0000-000000000001','50000000-0000-0000-0000-000000000001');
INSERT INTO assessment_learning_area (id,assessment_grade_id,code,name,display_order,max_mark) VALUES
 ('70000000-0000-0000-0000-000000000001','50000000-0000-0000-0000-000000000001','ENG','English',1,100);
-- Curriculum rubric catalogue provenance, descriptor scope and immutable assessment selection.
INSERT INTO curriculum_rubric_version (
  id,curriculum_version,grade_code,learning_area_code,version,provenance,title,
  source_title,source_url,source_page,source_checksum,verified,verified_at,verified_by
) VALUES (
  '17000000-0000-0000-0000-000000000001','CBC-2026','G6','ENG',1,'KICD_CURRICULUM',
  'English Grade 6 rubric','KICD English Grade 6 curriculum design','https://kicd.ac.ke/cbc-materials/curriculum-designs/',
  'p. 42',repeat('a',64),true,now(),'11000000-0000-0000-0000-000000000001'
);
INSERT INTO curriculum_rubric_criterion (
  id,curriculum_rubric_version_id,code,title,description,display_order
) VALUES (
  '17100000-0000-0000-0000-000000000001','17000000-0000-0000-0000-000000000001',
  'ORAL','Oral communication','Criterion fixture',1
);
INSERT INTO curriculum_rubric_performance_level (
  id,curriculum_rubric_version_id,code,label,display_order
) VALUES
 ('17200000-0000-0000-0000-000000000001','17000000-0000-0000-0000-000000000001','EE','Exceeding expectation',1),
 ('17200000-0000-0000-0000-000000000002','17000000-0000-0000-0000-000000000001','ME','Meeting expectation',2);
INSERT INTO curriculum_rubric_descriptor(id,criterion_id,performance_level_id,descriptor)
VALUES ('17300000-0000-0000-0000-000000000001','17100000-0000-0000-0000-000000000001','17200000-0000-0000-0000-000000000001','Fixture descriptor');
SELECT pg_temp.expect_rejected(
  $q$INSERT INTO curriculum_rubric_descriptor(id,criterion_id,performance_level_id,descriptor)
     VALUES ('17300000-0000-0000-0000-000000000002','17100000-0000-0000-0000-000000000001','17200000-0000-0000-0000-000000000001','Duplicate criterion-level pair')$q$,
  'duplicate criterion and performance-level descriptor'
);
-- Content verification alone does not permit descriptor reuse.
SELECT pg_temp.expect_rejected($q$INSERT INTO assessment_learning_area_rubric_version(id,assessment_learning_area_id,version,source,curriculum_rubric_version_id,definition_snapshot,created_by)
VALUES ('17400000-0000-0000-0000-000000000001','70000000-0000-0000-0000-000000000001',1,'CURRICULUM_DEFAULT','17000000-0000-0000-0000-000000000001','{"schemaVersion":1}'::jsonb,'11000000-0000-0000-0000-000000000001')$q$,'unreviewed source is rejected');
INSERT INTO curriculum_rubric_source_rights_review(id,curriculum_rubric_version_id,status,evidence_reference,evidence_url,reviewed_by)
VALUES ('17500000-0000-0000-0000-000000000001','17000000-0000-0000-0000-000000000001','PERMISSION_REQUIRED','KICD rights terms review','https://kicd.ac.ke/','11000000-0000-0000-0000-000000000001');
SELECT pg_temp.expect_rejected($q$INSERT INTO assessment_learning_area_rubric_version(id,assessment_learning_area_id,version,source,curriculum_rubric_version_id,definition_snapshot,created_by)
VALUES ('17400000-0000-0000-0000-000000000001','70000000-0000-0000-0000-000000000001',1,'CURRICULUM_DEFAULT','17000000-0000-0000-0000-000000000001','{"schemaVersion":1}'::jsonb,'11000000-0000-0000-0000-000000000001')$q$,'permission-required source is rejected');
INSERT INTO curriculum_rubric_source_rights_review(id,curriculum_rubric_version_id,status,evidence_reference,reviewed_by)
VALUES ('17500000-0000-0000-0000-000000000002','17000000-0000-0000-0000-000000000001','RESTRICTED_REFERENCE_ONLY','Reproduction is restricted','11000000-0000-0000-0000-000000000001');
SELECT pg_temp.expect_rejected($q$INSERT INTO assessment_learning_area_rubric_version(id,assessment_learning_area_id,version,source,curriculum_rubric_version_id,definition_snapshot,created_by)
VALUES ('17400000-0000-0000-0000-000000000001','70000000-0000-0000-0000-000000000001',1,'CURRICULUM_DEFAULT','17000000-0000-0000-0000-000000000001','{"schemaVersion":1}'::jsonb,'11000000-0000-0000-0000-000000000001')$q$,'reference-only source is rejected');
INSERT INTO curriculum_rubric_source_rights_review(id,curriculum_rubric_version_id,status,evidence_reference,evidence_url,reviewed_by)
VALUES ('17500000-0000-0000-0000-000000000004','17000000-0000-0000-0000-000000000001','OPEN_LICENSE','Open licence evidence and attribution','https://example.org/licence','11000000-0000-0000-0000-000000000001');
INSERT INTO assessment_learning_area_rubric_version(id,assessment_learning_area_id,version,source,curriculum_rubric_version_id,definition_snapshot,created_by)
VALUES ('17400000-0000-0000-0000-000000000001','70000000-0000-0000-0000-000000000001',1,'CURRICULUM_DEFAULT','17000000-0000-0000-0000-000000000001','{"schemaVersion":1,"title":"English Grade 6 rubric","criteria":[],"performanceLevels":[],"numericBands":[]}'::jsonb,'11000000-0000-0000-0000-000000000001');
INSERT INTO assessment_learning_area_rubric_version(id,assessment_learning_area_id,version,source,curriculum_rubric_version_id,reason,definition_snapshot,created_by)
VALUES ('17400000-0000-0000-0000-000000000002','70000000-0000-0000-0000-000000000001',2,'ASSESSMENT_OVERRIDE','17000000-0000-0000-0000-000000000001','Council agreed descriptor adjustment','{"schemaVersion":1,"title":"Council override","criteria":[],"performanceLevels":[],"numericBands":[]}'::jsonb,'11000000-0000-0000-0000-000000000001');
INSERT INTO curriculum_rubric_source_rights_review(id,curriculum_rubric_version_id,status,evidence_reference,reviewed_by)
VALUES ('17500000-0000-0000-0000-000000000003','17000000-0000-0000-0000-000000000001','PERMISSION_REQUIRED','Permission withdrawn pending review','11000000-0000-0000-0000-000000000001');
SELECT pg_temp.expect_rejected($q$UPDATE curriculum_rubric_source_rights_review SET evidence_reference='changed' WHERE id='17500000-0000-0000-0000-000000000004'$q$,'rights review update is rejected');
SELECT pg_temp.expect_rejected($q$DELETE FROM curriculum_rubric_source_rights_review WHERE id='17500000-0000-0000-0000-000000000003'$q$,'rights review delete is rejected');
SELECT pg_temp.expect_rejected($q$INSERT INTO assessment_learning_area_rubric_version(id,assessment_learning_area_id,version,source,curriculum_rubric_version_id,definition_snapshot,created_by)
VALUES ('17400000-0000-0000-0000-000000000003','70000000-0000-0000-0000-000000000001',3,'CURRICULUM_DEFAULT','17000000-0000-0000-0000-000000000001','{"schemaVersion":1}'::jsonb,'11000000-0000-0000-0000-000000000001')$q$,'latest rights decision overrides an earlier grant');
-- All four decisions share this transaction timestamp. UUID order deliberately differs from insertion order:
-- the older OPEN_LICENSE row has the greatest UUID, while the newest PERMISSION_REQUIRED row has a lower UUID.
DO $$
BEGIN
  IF (SELECT status FROM curriculum_rubric_source_rights_review
      WHERE curriculum_rubric_version_id='17000000-0000-0000-0000-000000000001'
      ORDER BY review_sequence DESC LIMIT 1) <> 'PERMISSION_REQUIRED'::curriculum_source_rights_status THEN
    RAISE EXCEPTION 'Latest rights decision must follow review_sequence, not timestamp or UUID order';
  END IF;
END $$;
SELECT pg_temp.expect_rejected($q$INSERT INTO assessment_learning_area_rubric_version(id,assessment_learning_area_id,version,source,curriculum_rubric_version_id,reason,definition_snapshot,created_by)
VALUES ('17400000-0000-0000-0000-000000000004','70000000-0000-0000-0000-000000000001',3,'ASSESSMENT_OVERRIDE','17000000-0000-0000-0000-000000000001','Base from protected catalogue','{"schemaVersion":1}'::jsonb,'11000000-0000-0000-0000-000000000001')$q$,'override base from restricted source is rejected');
INSERT INTO assessment_learning_area_rubric_version(id,assessment_learning_area_id,version,source,curriculum_rubric_version_id,reason,definition_snapshot,created_by)
VALUES ('17400000-0000-0000-0000-000000000005','70000000-0000-0000-0000-000000000001',3,'ASSESSMENT_OVERRIDE',NULL,'Council authored a new rubric from its own work','{"schemaVersion":1,"provenance":"COUNCIL_OVERRIDE"}'::jsonb,'11000000-0000-0000-0000-000000000001');

SELECT pg_temp.expect_rejected(
  $q$UPDATE assessment_learning_area_rubric_version SET reason='tampered' WHERE id='17400000-0000-0000-0000-000000000002'$q$,
  'assessment rubric version is immutable'
);
SELECT pg_temp.expect_rejected(
  $q$UPDATE curriculum_rubric_version SET title='tampered' WHERE id='17000000-0000-0000-0000-000000000001'$q$,
  'curriculum catalogue version is immutable'
);
INSERT INTO learner (id,learner_identifier,normalized_identifier,display_name) VALUES
 ('80000000-0000-0000-0000-000000000001','L 001','L001','Learner One');
INSERT INTO school_stream (id,school_id,code,name) VALUES
 ('90000000-0000-0000-0000-000000000001','20000000-0000-0000-0000-000000000001','A','Stream A'),
 ('90000000-0000-0000-0000-000000000002','20000000-0000-0000-0000-000000000002','B','Stream B');
INSERT INTO assessment_candidate (id,assessment_id,assessment_school_id,assessment_grade_id,learner_id,school_stream_id,learner_name_snapshot,school_name_snapshot)
VALUES ('a0000000-0000-0000-0000-000000000001','40000000-0000-0000-0000-000000000001','60000000-0000-0000-0000-000000000001','50000000-0000-0000-0000-000000000001','80000000-0000-0000-0000-000000000001','90000000-0000-0000-0000-000000000001','Learner One','School A');

SELECT pg_temp.expect_rejected($q$INSERT INTO import_batch (id,source_file_id,assessment_id,assessment_school_id,batch_kind,parent_batch_id,idempotency_key,initiated_by,status)
VALUES ('14000000-0000-0000-0000-000000000003','13000000-0000-0000-0000-000000000001','40000000-0000-0000-0000-000000000001','60000000-0000-0000-0000-000000000002','COUNCIL_CHILD','14000000-0000-0000-0000-000000000001','wrong-school-assessment','11000000-0000-0000-0000-000000000001','PARSING')$q$,'council child participation must belong to its assessment');
SELECT pg_temp.expect_rejected($q$INSERT INTO import_batch (id,source_file_id,assessment_id,assessment_school_id,batch_kind,idempotency_key,initiated_by,status)
VALUES ('14000000-0000-0000-0000-000000000004','13000000-0000-0000-0000-000000000001','40000000-0000-0000-0000-000000000001','60000000-0000-0000-0000-000000000001','COUNCIL_WORKBOOK','invalid-parent-scope','11000000-0000-0000-0000-000000000001','RECEIVED')$q$,'council workbook parent cannot be school-scoped');
SELECT pg_temp.expect_rejected($q$UPDATE import_batch SET assessment_school_id='60000000-0000-0000-0000-000000000002' WHERE id='14000000-0000-0000-0000-000000000002'$q$,'council child school participation cannot be changed across assessments');


SELECT pg_temp.expect_rejected($q$INSERT INTO assessment_school(id,assessment_id,council_id,council_school_id) VALUES ('60000000-0000-0000-0000-000000000004','40000000-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000001','30000000-0000-0000-0000-000000000002')$q$,'cross-council participation');
SELECT pg_temp.expect_rejected($q$INSERT INTO assessment_candidate(id,assessment_id,assessment_school_id,assessment_grade_id,learner_id,learner_name_snapshot,school_name_snapshot) VALUES ('a0000000-0000-0000-0000-000000000002','40000000-0000-0000-0000-000000000001','60000000-0000-0000-0000-000000000001','50000000-0000-0000-0000-000000000002','80000000-0000-0000-0000-000000000001','Bad grade','School A')$q$,'cross-grade candidate');
SELECT pg_temp.expect_rejected($q$INSERT INTO assessment_candidate(id,assessment_id,assessment_school_id,assessment_grade_id,learner_id,school_stream_id,learner_name_snapshot,school_name_snapshot) VALUES ('a0000000-0000-0000-0000-000000000003','40000000-0000-0000-0000-000000000001','60000000-0000-0000-0000-000000000001','50000000-0000-0000-0000-000000000001','80000000-0000-0000-0000-000000000001','90000000-0000-0000-0000-000000000002','Bad school','School A')$q$,'cross-school stream');

INSERT INTO assessment_submission(id,assessment_school_id,status) VALUES ('b0000000-0000-0000-0000-000000000001','60000000-0000-0000-0000-000000000001','DRAFT');
INSERT INTO submission_revision(id,assessment_submission_id,revision_number,status,created_by) VALUES
 ('c0000000-0000-0000-0000-000000000001','b0000000-0000-0000-0000-000000000001',1,'DRAFT',gen_random_uuid());

DO $$
BEGIN
  BEGIN
    INSERT INTO import_commit (id,import_batch_id,submission_revision_id,committed_by)
    VALUES ('15000000-0000-0000-0000-000000000001','14000000-0000-0000-0000-000000000002','c0000000-0000-0000-0000-000000000001','11000000-0000-0000-0000-000000000001');
    INSERT INTO import_commit (id,import_batch_id,submission_revision_id,committed_by)
    VALUES ('15000000-0000-0000-0000-000000000002','14000000-0000-0000-0000-000000000005','16000000-0000-0000-0000-000000000099','11000000-0000-0000-0000-000000000001');
    RAISE EXCEPTION 'Expected the second school commit to fail';
  EXCEPTION WHEN foreign_key_violation THEN
    IF EXISTS (SELECT 1 FROM import_commit WHERE id='15000000-0000-0000-0000-000000000001') THEN
      RAISE EXCEPTION 'Atomic multi-school commit rollback left a partial child commit behind';
    END IF;
    RAISE NOTICE 'PASS: a failed later school commit rolls back the earlier child commit';
  END;
END $$;
INSERT INTO candidate_result(id,submission_revision_id,assessment_candidate_id,assessment_grade_id,completeness_state)
VALUES ('d0000000-0000-0000-0000-000000000001','c0000000-0000-0000-0000-000000000001','a0000000-0000-0000-0000-000000000001','50000000-0000-0000-0000-000000000001','COMPLETE');
INSERT INTO learning_area_result(id,candidate_result_id,assessment_grade_id,assessment_learning_area_id,mark_state,numeric_mark)
VALUES ('e0000000-0000-0000-0000-000000000001','d0000000-0000-0000-0000-000000000001','50000000-0000-0000-0000-000000000001','70000000-0000-0000-0000-000000000001','RECORDED',0);
SELECT pg_temp.expect_rejected($q$INSERT INTO learning_area_result(id,candidate_result_id,assessment_grade_id,assessment_learning_area_id,mark_state,numeric_mark) VALUES ('e0000000-0000-0000-0000-000000000002','d0000000-0000-0000-0000-000000000001','50000000-0000-0000-0000-000000000001','70000000-0000-0000-0000-000000000001','MISSING',0)$q$,'non-recorded state cannot carry numeric mark');
SELECT pg_temp.expect_rejected($q$INSERT INTO learning_area_result(id,candidate_result_id,assessment_grade_id,assessment_learning_area_id,mark_state,numeric_mark) VALUES ('e0000000-0000-0000-0000-000000000003','d0000000-0000-0000-0000-000000000001','50000000-0000-0000-0000-000000000001','70000000-0000-0000-0000-000000000001','RECORDED',100.001)$q$,'mark above maximum');
SELECT pg_temp.expect_rejected($q$INSERT INTO learning_area_result(id,candidate_result_id,assessment_grade_id,assessment_learning_area_id,mark_state,numeric_mark) VALUES ('e0000000-0000-0000-0000-000000000004','d0000000-0000-0000-0000-000000000001','50000000-0000-0000-0000-000000000001','70000000-0000-0000-0000-000000000001','RECORDED',NULL)$q$,'recorded mark requires a value');

INSERT INTO assessment_submission(id,assessment_school_id,status) VALUES ('b0000000-0000-0000-0000-000000000002','60000000-0000-0000-0000-000000000003','DRAFT');
INSERT INTO submission_revision(id,assessment_submission_id,revision_number,status,created_by) VALUES ('c0000000-0000-0000-0000-000000000002','b0000000-0000-0000-0000-000000000002',1,'DRAFT',gen_random_uuid());
SELECT pg_temp.expect_rejected($q$INSERT INTO candidate_result(id,submission_revision_id,assessment_candidate_id,assessment_grade_id,completeness_state) VALUES ('d0000000-0000-0000-0000-000000000002','c0000000-0000-0000-0000-000000000002','a0000000-0000-0000-0000-000000000001','50000000-0000-0000-0000-000000000001','COMPLETE')$q$,'cross-school submission result');
UPDATE submission_revision SET status='SUBMITTED', submitted_at=now() WHERE id='c0000000-0000-0000-0000-000000000001';
SELECT pg_temp.expect_rejected($q$UPDATE submission_revision SET revision_reason='tampered' WHERE id='c0000000-0000-0000-0000-000000000001'$q$,'submitted revision update');
SELECT pg_temp.expect_rejected($q$UPDATE learning_area_result SET numeric_mark=99 WHERE id='e0000000-0000-0000-0000-000000000001'$q$,'submitted result update');

INSERT INTO report_definition(id,assessment_id,report_type,version,rule_definition,template_version)
VALUES ('f0000000-0000-0000-0000-000000000001','40000000-0000-0000-0000-000000000001','SCHOOL',1,'{}','1');
INSERT INTO report_run(id,assessment_id,report_definition_id,source_manifest,status,requested_by)
VALUES ('f1000000-0000-0000-0000-000000000001','40000000-0000-0000-0000-000000000001','f0000000-0000-0000-0000-000000000001','{}','COMPLETE',gen_random_uuid());
INSERT INTO published_snapshot(id,report_run_id,snapshot_hash,population_count)
VALUES ('f2000000-0000-0000-0000-000000000001','f1000000-0000-0000-0000-000000000001',repeat('a',64),1);
SELECT pg_temp.expect_rejected($q$UPDATE published_snapshot SET population_count=2 WHERE id='f2000000-0000-0000-0000-000000000001'$q$,'published snapshot update');
INSERT INTO snapshot_candidate_result(id,published_snapshot_id,assessment_candidate_id,result_snapshot,completeness_state)
VALUES ('f3000000-0000-0000-0000-000000000001','f2000000-0000-0000-0000-000000000001','a0000000-0000-0000-0000-000000000001','{}','COMPLETE');
SELECT pg_temp.expect_rejected($q$DELETE FROM snapshot_candidate_result WHERE id='f3000000-0000-0000-0000-000000000001'$q$,'published snapshot row delete');

INSERT INTO geography_node(id,level,code,name,source_version) VALUES
 ('11000000-0000-0000-0000-000000000001','REGION','R1','Region','v1');
INSERT INTO school_geography(id,school_id,geography_node_id,level,valid_from,valid_to) VALUES
 ('12000000-0000-0000-0000-000000000001','20000000-0000-0000-0000-000000000001','11000000-0000-0000-0000-000000000001','REGION','2026-01-01','2026-12-01');
SELECT pg_temp.expect_rejected($q$INSERT INTO school_geography(id,school_id,geography_node_id,level,valid_from,valid_to) VALUES ('12000000-0000-0000-0000-000000000002','20000000-0000-0000-0000-000000000001','11000000-0000-0000-0000-000000000001','REGION','2026-06-01','2027-01-01')$q$,'overlapping geography assignment');

INSERT INTO school_enrolment(id,learner_id,school_id,starts_on,ends_on) VALUES
 ('13000000-0000-0000-0000-000000000001','80000000-0000-0000-0000-000000000001','20000000-0000-0000-0000-000000000001','2026-01-01','2026-12-01');
SELECT pg_temp.expect_rejected($q$INSERT INTO school_enrolment(id,learner_id,school_id,starts_on,ends_on) VALUES ('13000000-0000-0000-0000-000000000002','80000000-0000-0000-0000-000000000001','20000000-0000-0000-0000-000000000002','2026-06-01','2027-01-01')$q$,'overlapping enrolment');


-- Publication history permits only the narrow supersession transition.
INSERT INTO report_run(id,assessment_id,report_definition_id,source_manifest,status,requested_by)
VALUES ('f1000000-0000-0000-0000-000000000002','40000000-0000-0000-0000-000000000001','f0000000-0000-0000-0000-000000000001','{}','APPROVED',gen_random_uuid());
INSERT INTO published_snapshot(id,report_run_id,snapshot_hash,population_count)
VALUES ('f2000000-0000-0000-0000-000000000002','f1000000-0000-0000-0000-000000000002',repeat('b',64),0);
INSERT INTO publication(id,published_snapshot_id,status,version,published_by,published_at)
VALUES ('f4000000-0000-0000-0000-000000000001','f2000000-0000-0000-0000-000000000001','PUBLISHED',1,gen_random_uuid(),now());
SELECT pg_temp.expect_rejected($q$UPDATE publication SET version=9 WHERE id='f4000000-0000-0000-0000-000000000001'$q$,'published publication content update');
SELECT pg_temp.expect_rejected($q$DELETE FROM publication WHERE id='f4000000-0000-0000-0000-000000000001'$q$,'published publication delete');
UPDATE publication SET status='SUPERSEDED'
WHERE id='f4000000-0000-0000-0000-000000000001';
SELECT pg_temp.expect_rejected($q$INSERT INTO publication(id,published_snapshot_id,status,version,published_by,published_at,supersedes_publication_id) VALUES ('f4000000-0000-0000-0000-000000000003','f2000000-0000-0000-0000-000000000002','PUBLISHED',3,gen_random_uuid(),now(),'f4000000-0000-0000-0000-000000000001')$q$,'publication version must be sequential');
INSERT INTO publication(id,published_snapshot_id,status,version,published_by,published_at,supersedes_publication_id)
VALUES ('f4000000-0000-0000-0000-000000000002','f2000000-0000-0000-0000-000000000002','PUBLISHED',2,gen_random_uuid(),now(),'f4000000-0000-0000-0000-000000000001');

INSERT INTO publication_approval(id,assessment_id,report_run_id,source_manifest_hash,approved_by,decision)
VALUES ('f5000000-0000-0000-0000-000000000001','40000000-0000-0000-0000-000000000001','f1000000-0000-0000-0000-000000000002',repeat('b',64),gen_random_uuid(),'APPROVED');
SELECT pg_temp.expect_rejected($q$UPDATE publication_approval SET reason='tampered' WHERE id='f5000000-0000-0000-0000-000000000001'$q$,'review decision update');
SELECT pg_temp.expect_rejected($q$DELETE FROM publication_approval WHERE id='f5000000-0000-0000-0000-000000000001'$q$,'review decision delete');

UPDATE report_run SET status='PUBLISHED' WHERE id='f1000000-0000-0000-0000-000000000002';
SELECT pg_temp.expect_rejected($q$UPDATE report_run SET source_manifest='{"tampered":true}' WHERE id='f1000000-0000-0000-0000-000000000002'$q$,'published report manifest update');
INSERT INTO report_artifact(report_run_id,format,storage_key,sha256)
VALUES ('f1000000-0000-0000-0000-000000000002','pdf','reports/test.pdf',repeat('c',64));
SELECT pg_temp.expect_rejected($q$UPDATE report_artifact SET sha256=repeat('d',64) WHERE storage_key='reports/test.pdf'$q$,'published report artifact update');
SELECT pg_temp.expect_rejected($q$DELETE FROM report_artifact WHERE storage_key='reports/test.pdf'$q$,'published report artifact delete');


-- Assessment-time geography snapshots are required for accepted participants before opening.
SELECT pg_temp.expect_rejected(
  $q$UPDATE assessment_school SET geography_snapshot='{"schemaVersion":1,"status":"COMPLETE"}'::jsonb WHERE id='60000000-0000-0000-0000-000000000001'$q$,
  'geography snapshot cannot be written while assessment is DRAFT'
);
UPDATE assessment SET status='CONFIGURED' WHERE id='40000000-0000-0000-0000-000000000001';
INSERT INTO school_geography(id,school_id,geography_node_id,level,valid_from,valid_to)
VALUES ('12000000-0000-0000-0000-000000000003','20000000-0000-0000-0000-000000000001','11000000-0000-0000-0000-000000000001','REGION',now() - interval '1 day',NULL);
SELECT pg_temp.expect_rejected(
  $q$UPDATE assessment SET status='OPEN' WHERE id='40000000-0000-0000-0000-000000000001'$q$,
  'assessment cannot open while an accepted participation lacks a geography snapshot'
);
UPDATE assessment_school
SET geography_snapshot='{"schemaVersion":1,"status":"COMPLETE","levels":{"REGION":{"nodeId":"11000000-0000-0000-0000-000000000001","name":"Region"}}}'::jsonb
WHERE id='60000000-0000-0000-0000-000000000001';
UPDATE assessment_school
SET geography_snapshot='{"schemaVersion":1,"status":"UNASSIGNED","levels":{}}'::jsonb
WHERE id='60000000-0000-0000-0000-000000000003';
SELECT pg_temp.expect_rejected(
  $q$UPDATE assessment_school SET geography_snapshot='{"schemaVersion":1,"status":"INVALID"}'::jsonb WHERE id='60000000-0000-0000-0000-000000000001'$q$,
  'geography snapshot is append-only even before assessment opens'
);
UPDATE assessment SET status='OPEN' WHERE id='40000000-0000-0000-0000-000000000001';
SELECT pg_temp.expect_rejected(
  $q$UPDATE assessment_school SET geography_snapshot=NULL WHERE id='60000000-0000-0000-0000-000000000001'$q$,
  'geography snapshot cannot be cleared after opening'
);
SELECT pg_temp.expect_rejected(
  $q$UPDATE assessment_school SET geography_snapshot='{"schemaVersion":1,"status":"COMPLETE"}'::jsonb WHERE id='60000000-0000-0000-0000-000000000001'$q$,
  'geography snapshot cannot be rewritten after opening'
);
SELECT pg_temp.expect_rejected(
  $q$DELETE FROM assessment_school WHERE id='60000000-0000-0000-0000-000000000003'$q$,
  'assessment participation cannot be deleted after opening'
);
DELETE FROM school_geography WHERE id='12000000-0000-0000-0000-000000000003';
INSERT INTO school (id,name,school_type) VALUES
 ('20000000-0000-0000-0000-000000000003','School C','PUBLIC');
INSERT INTO council_school (id,council_id,school_id) VALUES
 ('30000000-0000-0000-0000-000000000004','10000000-0000-0000-0000-000000000001','20000000-0000-0000-0000-000000000003');
SELECT pg_temp.expect_rejected(
  $q$INSERT INTO assessment_school(id,assessment_id,council_id,council_school_id,status) VALUES ('60000000-0000-0000-0000-000000000005','40000000-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000001','30000000-0000-0000-0000-000000000004','ACCEPTED')$q$,
  'participations cannot be added after assessment opens'
);
DO $geo_snapshot_test$
BEGIN
  IF (SELECT geography_snapshot->'levels'->'REGION'->>'nodeId'
      FROM assessment_school WHERE id='60000000-0000-0000-0000-000000000001')
     <> '11000000-0000-0000-0000-000000000001' THEN
    RAISE EXCEPTION 'Assessment geography snapshot changed after source assignment deletion';
  END IF;
END $geo_snapshot_test$;


-- Council workbook parent/child lineage must preserve one assessment and one source file.
INSERT INTO app_user(id,auth_user_id,display_name,status,updated_at)
VALUES ('14000000-0000-0000-0000-000000000001','14000000-0000-0000-0000-000000000002','Import Test User','ACTIVE',CURRENT_TIMESTAMP);
INSERT INTO source_file(id,storage_key,original_name,mime_type,byte_size,sha256,uploaded_by)
VALUES
 ('15000000-0000-0000-0000-000000000001','test/council/source.xlsx','source.xlsx','application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',1024,repeat('d',64),'14000000-0000-0000-0000-000000000001'),
 ('15000000-0000-0000-0000-000000000002','test/council/other.xlsx','other.xlsx','application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',1024,repeat('e',64),'14000000-0000-0000-0000-000000000001');
INSERT INTO import_batch(id,source_file_id,assessment_id,assessment_school_id,batch_kind,idempotency_key,initiated_by)
VALUES ('16000000-0000-0000-0000-000000000001','15000000-0000-0000-0000-000000000001','40000000-0000-0000-0000-000000000001',NULL,'COUNCIL_WORKBOOK','council-parent-1','14000000-0000-0000-0000-000000000001');
INSERT INTO import_batch(id,source_file_id,assessment_id,assessment_school_id,batch_kind,parent_batch_id,idempotency_key,initiated_by)
VALUES ('16000000-0000-0000-0000-000000000002','15000000-0000-0000-0000-000000000001','40000000-0000-0000-0000-000000000001','60000000-0000-0000-0000-000000000001','COUNCIL_CHILD','16000000-0000-0000-0000-000000000001','council-child-1','14000000-0000-0000-0000-000000000001');
INSERT INTO import_batch(id,source_file_id,assessment_id,assessment_school_id,batch_kind,idempotency_key,initiated_by)
VALUES ('16000000-0000-0000-0000-000000000003','15000000-0000-0000-0000-000000000002','40000000-0000-0000-0000-000000000001','60000000-0000-0000-0000-000000000001','SCHOOL_WORKBOOK','school-root-1','14000000-0000-0000-0000-000000000001');
SELECT pg_temp.expect_rejected(
  $q$INSERT INTO import_batch(id,source_file_id,assessment_id,assessment_school_id,batch_kind,parent_batch_id,idempotency_key,initiated_by) VALUES ('16000000-0000-0000-0000-000000000004','15000000-0000-0000-0000-000000000002','40000000-0000-0000-0000-000000000001','60000000-0000-0000-0000-000000000001','COUNCIL_CHILD','16000000-0000-0000-0000-000000000003','bad-school-parent','14000000-0000-0000-0000-000000000001')$q$,
  'council child cannot reference a school workbook parent'
);
SELECT pg_temp.expect_rejected(
  $q$INSERT INTO import_batch(id,source_file_id,assessment_id,assessment_school_id,batch_kind,parent_batch_id,idempotency_key,initiated_by) VALUES ('16000000-0000-0000-0000-000000000005','15000000-0000-0000-0000-000000000002','40000000-0000-0000-0000-000000000001','60000000-0000-0000-0000-000000000001','COUNCIL_CHILD','16000000-0000-0000-0000-000000000001','bad-source-parent','14000000-0000-0000-0000-000000000001')$q$,
  'council child must use its parent source file'
);
SELECT pg_temp.expect_rejected(
  $q$INSERT INTO import_batch(id,source_file_id,assessment_id,assessment_school_id,batch_kind,idempotency_key,initiated_by) VALUES ('16000000-0000-0000-0000-000000000006','15000000-0000-0000-0000-000000000001','40000000-0000-0000-0000-000000000001','60000000-0000-0000-0000-000000000001','COUNCIL_WORKBOOK','bad-council-scope','14000000-0000-0000-0000-000000000001')$q$,
  'council workbook parent must not be school scoped'
);
SELECT pg_temp.expect_rejected(
  $q$INSERT INTO import_batch(id,source_file_id,assessment_id,assessment_school_id,batch_kind,idempotency_key,initiated_by) VALUES ('16000000-0000-0000-0000-000000000007','15000000-0000-0000-0000-000000000001','40000000-0000-0000-0000-000000000001',NULL,'SCHOOL_WORKBOOK','bad-school-scope','14000000-0000-0000-0000-000000000001')$q$,
  'school workbook must be school scoped'
);



-- Assessment rubric selections cannot be added after the assessment leaves DRAFT.
SELECT pg_temp.expect_rejected(
  $q$INSERT INTO assessment_learning_area_rubric_version (
       id,assessment_learning_area_id,version,source,curriculum_rubric_version_id,definition_snapshot,created_by
     ) VALUES (
       '17400000-0000-0000-0000-000000000003','70000000-0000-0000-0000-000000000001',3,'CURRICULUM_DEFAULT',
       '17000000-0000-0000-0000-000000000001','{"schemaVersion":1}'::jsonb,'11000000-0000-0000-0000-000000000001'
     )$q$,
  'assessment rubric selection is frozen after configuration'
);

COMMIT;
