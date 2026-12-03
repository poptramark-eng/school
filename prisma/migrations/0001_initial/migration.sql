-- CreateSchema
CREATE SCHEMA IF NOT EXISTS "public";

-- CreateEnum
CREATE TYPE "account_status" AS ENUM ('ACTIVE', 'INACTIVE', 'SUSPENDED', 'PENDING');

-- CreateEnum
CREATE TYPE "membership_scope" AS ENUM ('PLATFORM', 'COUNCIL', 'SCHOOL');

-- CreateEnum
CREATE TYPE "membership_status" AS ENUM ('INVITED', 'ACTIVE', 'SUSPENDED', 'REVOKED', 'EXPIRED');

-- CreateEnum
CREATE TYPE "override_effect" AS ENUM ('ALLOW', 'DENY');

-- CreateEnum
CREATE TYPE "school_type" AS ENUM ('PUBLIC', 'PRIVATE');

-- CreateEnum
CREATE TYPE "geography_level" AS ENUM ('REGION', 'COUNTY', 'SUBCOUNTY', 'ZONE', 'CLUSTER');

-- CreateEnum
CREATE TYPE "assessment_status" AS ENUM ('DRAFT', 'CONFIGURED', 'OPEN', 'CLOSED_TO_SUBMISSIONS', 'UNDER_REVIEW', 'APPROVED', 'PUBLISHED', 'ARCHIVED');

-- CreateEnum
CREATE TYPE "participation_status" AS ENUM ('INVITED', 'ACCEPTED', 'DECLINED', 'ACTIVE', 'WITHDRAWN');

-- CreateEnum
CREATE TYPE "mark_state" AS ENUM ('RECORDED', 'MISSING', 'EXEMPT', 'NOT_ASSESSED', 'INVALID');

-- CreateEnum
CREATE TYPE "submission_status" AS ENUM ('DRAFT', 'SUBMITTED', 'RETURNED', 'VERIFIED', 'REJECTED', 'ACCEPTED');

-- CreateEnum
CREATE TYPE "revision_status" AS ENUM ('DRAFT', 'SUBMITTED', 'SUPERSEDED');

-- CreateEnum
CREATE TYPE "import_status" AS ENUM ('RECEIVED', 'PARSING', 'VALIDATING', 'NEEDS_REVIEW', 'READY_TO_COMMIT', 'COMMITTED', 'FAILED', 'REJECTED');

-- CreateEnum
CREATE TYPE "issue_severity" AS ENUM ('INFO', 'WARNING', 'ERROR');

-- CreateEnum
CREATE TYPE "issue_status" AS ENUM ('OPEN', 'RESOLVED', 'WAIVED');

-- CreateEnum
CREATE TYPE "review_decision" AS ENUM ('APPROVED', 'RETURNED', 'REJECTED');

-- CreateEnum
CREATE TYPE "publication_status" AS ENUM ('DRAFT', 'APPROVED', 'PUBLISHED', 'SUPERSEDED', 'WITHDRAWN');

-- CreateTable
CREATE TABLE "app_user" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "auth_user_id" UUID NOT NULL,
    "display_name" TEXT NOT NULL,
    "email_snapshot" TEXT,
    "status" "account_status" NOT NULL DEFAULT 'ACTIVE',
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "app_user_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "role" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT,

    CONSTRAINT "role_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "permission" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "code" TEXT NOT NULL,
    "description" TEXT,

    CONSTRAINT "permission_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "role_permission" (
    "role_id" UUID NOT NULL,
    "permission_id" UUID NOT NULL,

    CONSTRAINT "role_permission_pkey" PRIMARY KEY ("role_id","permission_id")
);

-- CreateTable
CREATE TABLE "council" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "name" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "timezone" TEXT NOT NULL DEFAULT 'Africa/Nairobi',
    "status" "account_status" NOT NULL DEFAULT 'ACTIVE',

    CONSTRAINT "council_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "school" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "official_code" TEXT,
    "normalized_official_code" TEXT,
    "name" TEXT NOT NULL,
    "school_type" "school_type" NOT NULL,
    "special_school" BOOLEAN NOT NULL DEFAULT false,
    "status" "account_status" NOT NULL DEFAULT 'PENDING',

    CONSTRAINT "school_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "membership" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "app_user_id" UUID NOT NULL,
    "scope" "membership_scope" NOT NULL,
    "council_id" UUID,
    "school_id" UUID,
    "status" "membership_status" NOT NULL DEFAULT 'INVITED',
    "starts_at" TIMESTAMPTZ(6),
    "ends_at" TIMESTAMPTZ(6),

    CONSTRAINT "membership_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "membership_role" (
    "membership_id" UUID NOT NULL,
    "role_id" UUID NOT NULL,

    CONSTRAINT "membership_role_pkey" PRIMARY KEY ("membership_id","role_id")
);

-- CreateTable
CREATE TABLE "capability_override" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "membership_id" UUID NOT NULL,
    "permission_id" UUID NOT NULL,
    "effect" "override_effect" NOT NULL,
    "resource_scope" JSONB,
    "reason" TEXT NOT NULL,
    "created_by" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "capability_override_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "council_school" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "council_id" UUID NOT NULL,
    "school_id" UUID NOT NULL,
    "status" "account_status" NOT NULL DEFAULT 'ACTIVE',
    "starts_at" TIMESTAMPTZ(6),
    "ends_at" TIMESTAMPTZ(6),

    CONSTRAINT "council_school_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "geography_node" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "level" "geography_level" NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "parent_id" UUID,
    "source_version" TEXT NOT NULL,

    CONSTRAINT "geography_node_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "school_geography" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "school_id" UUID NOT NULL,
    "geography_node_id" UUID NOT NULL,
    "level" "geography_level" NOT NULL,
    "valid_from" TIMESTAMPTZ(6) NOT NULL,
    "valid_to" TIMESTAMPTZ(6),

    CONSTRAINT "school_geography_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "school_stream" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "school_id" UUID NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "status" "account_status" NOT NULL DEFAULT 'ACTIVE',

    CONSTRAINT "school_stream_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "membership_assessment_scope" (
    "membership_id" UUID NOT NULL,
    "assessment_id" UUID NOT NULL,

    CONSTRAINT "membership_assessment_scope_pkey" PRIMARY KEY ("membership_id","assessment_id")
);

-- CreateTable
CREATE TABLE "membership_geography_scope" (
    "membership_id" UUID NOT NULL,
    "geography_node_id" UUID NOT NULL,

    CONSTRAINT "membership_geography_scope_pkey" PRIMARY KEY ("membership_id","geography_node_id")
);

-- CreateTable
CREATE TABLE "assessment" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "council_id" UUID NOT NULL,
    "title" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "period_label" TEXT NOT NULL,
    "starts_at" TIMESTAMPTZ(6),
    "closes_at" TIMESTAMPTZ(6),
    "status" "assessment_status" NOT NULL DEFAULT 'DRAFT',
    "created_by" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "assessment_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "assessment_grade" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "assessment_id" UUID NOT NULL,
    "grade_code" TEXT NOT NULL,
    "grade_label" TEXT NOT NULL,
    "status" "account_status" NOT NULL DEFAULT 'ACTIVE',

    CONSTRAINT "assessment_grade_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "assessment_school" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "assessment_id" UUID NOT NULL,
    "council_id" UUID NOT NULL,
    "council_school_id" UUID NOT NULL,
    "status" "participation_status" NOT NULL DEFAULT 'INVITED',
    "invited_at" TIMESTAMPTZ(6),
    "accepted_at" TIMESTAMPTZ(6),
    "required_submission" BOOLEAN NOT NULL DEFAULT true,
    "geography_snapshot" JSONB,

    CONSTRAINT "assessment_school_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "assessment_school_grade" (
    "assessment_school_id" UUID NOT NULL,
    "assessment_id" UUID NOT NULL,
    "assessment_grade_id" UUID NOT NULL,

    CONSTRAINT "assessment_school_grade_pkey" PRIMARY KEY ("assessment_school_id","assessment_grade_id")
);

-- CreateTable
CREATE TABLE "assessment_learning_area" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "assessment_grade_id" UUID NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "display_order" INTEGER NOT NULL,
    "max_mark" DECIMAL(8,3) NOT NULL,
    "required" BOOLEAN NOT NULL DEFAULT true,
    "status" "account_status" NOT NULL DEFAULT 'ACTIVE',

    CONSTRAINT "assessment_learning_area_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "learner" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "learner_identifier" TEXT NOT NULL,
    "normalized_identifier" TEXT NOT NULL,
    "display_name" TEXT NOT NULL,
    "gender_code" TEXT,
    "date_of_birth" DATE,

    CONSTRAINT "learner_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "school_enrolment" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "learner_id" UUID NOT NULL,
    "school_id" UUID NOT NULL,
    "starts_on" DATE NOT NULL,
    "ends_on" DATE,
    "status" "account_status" NOT NULL DEFAULT 'ACTIVE',

    CONSTRAINT "school_enrolment_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "assessment_candidate" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "assessment_id" UUID NOT NULL,
    "assessment_school_id" UUID NOT NULL,
    "assessment_grade_id" UUID NOT NULL,
    "learner_id" UUID NOT NULL,
    "school_stream_id" UUID,
    "candidate_number" TEXT,
    "learner_name_snapshot" TEXT NOT NULL,
    "school_name_snapshot" TEXT NOT NULL,
    "geography_snapshot" JSONB,

    CONSTRAINT "assessment_candidate_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "source_file" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "storage_key" TEXT NOT NULL,
    "original_name" TEXT NOT NULL,
    "mime_type" TEXT NOT NULL,
    "byte_size" BIGINT NOT NULL,
    "sha256" CHAR(64) NOT NULL,
    "uploaded_by" UUID NOT NULL,
    "uploaded_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "source_file_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "import_batch" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "source_file_id" UUID NOT NULL,
    "assessment_id" UUID NOT NULL,
    "assessment_school_id" UUID,
    "profile_version_id" UUID,
    "idempotency_key" TEXT NOT NULL,
    "status" "import_status" NOT NULL DEFAULT 'RECEIVED',
    "initiated_by" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "completed_at" TIMESTAMPTZ(6),

    CONSTRAINT "import_batch_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "import_sheet" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "import_batch_id" UUID NOT NULL,
    "sheet_name" TEXT NOT NULL,
    "sheet_index" INTEGER NOT NULL,
    "dimensions" JSONB,

    CONSTRAINT "import_sheet_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "import_row" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "import_sheet_id" UUID NOT NULL,
    "row_number" INTEGER NOT NULL,
    "row_kind" TEXT NOT NULL,
    "identity_fields" JSONB NOT NULL,
    "parsed_context" JSONB,

    CONSTRAINT "import_row_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "import_cell_value" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "import_row_id" UUID NOT NULL,
    "cell_reference" TEXT NOT NULL,
    "raw_type" TEXT NOT NULL,
    "raw_text" TEXT,
    "formula_text" TEXT,
    "cached_value_text" TEXT,
    "mapped_field" TEXT,

    CONSTRAINT "import_cell_value_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "staged_result" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "import_batch_id" UUID NOT NULL,
    "staged_candidate_id" UUID NOT NULL,
    "assessment_learning_area_id" UUID NOT NULL,
    "source_cell_value_id" UUID NOT NULL,
    "mark_state" "mark_state" NOT NULL,
    "numeric_mark" DECIMAL(8,3),

    CONSTRAINT "staged_result_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "assessment_submission" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "assessment_school_id" UUID NOT NULL,
    "status" "submission_status" NOT NULL DEFAULT 'DRAFT',
    "current_revision_id" UUID,

    CONSTRAINT "assessment_submission_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "submission_revision" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "assessment_submission_id" UUID NOT NULL,
    "revision_number" INTEGER NOT NULL,
    "status" "revision_status" NOT NULL DEFAULT 'DRAFT',
    "created_by" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "submitted_at" TIMESTAMPTZ(6),
    "revision_reason" TEXT,

    CONSTRAINT "submission_revision_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "candidate_result" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "submission_revision_id" UUID NOT NULL,
    "assessment_candidate_id" UUID NOT NULL,
    "assessment_grade_id" UUID NOT NULL,
    "completeness_state" TEXT NOT NULL,

    CONSTRAINT "candidate_result_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "learning_area_result" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "candidate_result_id" UUID NOT NULL,
    "assessment_grade_id" UUID NOT NULL,
    "assessment_learning_area_id" UUID NOT NULL,
    "mark_state" "mark_state" NOT NULL,
    "numeric_mark" DECIMAL(8,3),
    "source_cell_value_id" UUID,
    "corrected_from_id" UUID,

    CONSTRAINT "learning_area_result_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "import_commit" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "import_batch_id" UUID NOT NULL,
    "submission_revision_id" UUID NOT NULL,
    "committed_by" UUID NOT NULL,
    "committed_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "import_commit_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "validation_issue" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "import_batch_id" UUID NOT NULL,
    "import_row_reference" TEXT,
    "code" TEXT NOT NULL,
    "severity" "issue_severity" NOT NULL,
    "message" TEXT NOT NULL,
    "status" "issue_status" NOT NULL DEFAULT 'OPEN',
    "resolution" TEXT,
    "resolved_by" UUID,
    "resolved_at" TIMESTAMPTZ(6),

    CONSTRAINT "validation_issue_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "verification_review" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "submission_revision_id" UUID NOT NULL,
    "reviewer_user_id" UUID NOT NULL,
    "decision" "review_decision" NOT NULL,
    "reason" TEXT,
    "reviewed_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "verification_review_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ranking_definition" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "assessment_id" UUID NOT NULL,
    "version" INTEGER NOT NULL,
    "scope" TEXT NOT NULL,
    "tie_method" TEXT NOT NULL DEFAULT 'STANDARD_COMPETITION',
    "rule_definition" JSONB NOT NULL,

    CONSTRAINT "ranking_definition_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "report_definition" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "assessment_id" UUID NOT NULL,
    "report_type" TEXT NOT NULL,
    "version" INTEGER NOT NULL,
    "rule_definition" JSONB NOT NULL,
    "template_version" TEXT NOT NULL,

    CONSTRAINT "report_definition_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "report_run" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "assessment_id" UUID NOT NULL,
    "report_definition_id" UUID NOT NULL,
    "source_manifest" JSONB NOT NULL,
    "status" TEXT NOT NULL,
    "requested_by" UUID NOT NULL,
    "started_at" TIMESTAMPTZ(6),
    "completed_at" TIMESTAMPTZ(6),

    CONSTRAINT "report_run_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "published_snapshot" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "report_run_id" UUID NOT NULL,
    "snapshot_hash" CHAR(64) NOT NULL,
    "population_count" INTEGER NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "published_snapshot_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "snapshot_candidate_result" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "published_snapshot_id" UUID NOT NULL,
    "assessment_candidate_id" UUID NOT NULL,
    "result_snapshot" JSONB NOT NULL,
    "total_snapshot" DECIMAL(10,3),
    "completeness_state" TEXT NOT NULL,
    "rank_values" JSONB,

    CONSTRAINT "snapshot_candidate_result_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "snapshot_aggregate" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "published_snapshot_id" UUID NOT NULL,
    "grouping_key" JSONB NOT NULL,
    "measure_code" TEXT NOT NULL,
    "numerator" DECIMAL(18,6),
    "denominator" INTEGER,
    "value" DECIMAL(18,6),

    CONSTRAINT "snapshot_aggregate_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "report_narrative_revision" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "report_run_id" UUID NOT NULL,
    "version" INTEGER NOT NULL,
    "content" TEXT NOT NULL,
    "edited_by" UUID NOT NULL,
    "edited_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "report_narrative_revision_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "report_artifact" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "report_run_id" UUID NOT NULL,
    "format" TEXT NOT NULL,
    "storage_key" TEXT NOT NULL,
    "sha256" CHAR(64) NOT NULL,
    "generated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "report_artifact_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "publication" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "published_snapshot_id" UUID NOT NULL,
    "status" "publication_status" NOT NULL DEFAULT 'DRAFT',
    "version" INTEGER NOT NULL,
    "published_by" UUID,
    "published_at" TIMESTAMPTZ(6),
    "supersedes_publication_id" UUID,

    CONSTRAINT "publication_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "import_profile" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "council_id" UUID,
    "name" TEXT NOT NULL,
    "format" TEXT NOT NULL DEFAULT 'XLSX',
    "status" "account_status" NOT NULL DEFAULT 'ACTIVE',

    CONSTRAINT "import_profile_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "import_profile_version" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "import_profile_id" UUID NOT NULL,
    "version" INTEGER NOT NULL,
    "mapping_definition" JSONB NOT NULL,
    "parser_version" TEXT NOT NULL,
    "status" "account_status" NOT NULL DEFAULT 'ACTIVE',

    CONSTRAINT "import_profile_version_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "staged_candidate" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "import_batch_id" UUID NOT NULL,
    "import_row_id" UUID NOT NULL,
    "matched_learner_id" UUID,
    "grade_code" TEXT NOT NULL,
    "identity_status" TEXT NOT NULL,

    CONSTRAINT "staged_candidate_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "candidate_identity_review" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "assessment_candidate_id" UUID NOT NULL,
    "proposed_learner_id" UUID,
    "issue_code" TEXT NOT NULL,
    "decision" TEXT NOT NULL,
    "reason" TEXT,
    "decided_by" UUID,
    "decided_at" TIMESTAMPTZ(6),

    CONSTRAINT "candidate_identity_review_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "rubric_version" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "assessment_grade_id" UUID NOT NULL,
    "version" INTEGER NOT NULL,
    "status" "account_status" NOT NULL DEFAULT 'ACTIVE',
    "effective_from" TIMESTAMPTZ(6),
    "effective_to" TIMESTAMPTZ(6),

    CONSTRAINT "rubric_version_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "rubric_band" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "rubric_version_id" UUID NOT NULL,
    "code" TEXT NOT NULL,
    "label" TEXT NOT NULL,
    "lower_bound" DECIMAL(8,3) NOT NULL,
    "upper_bound" DECIMAL(8,3),
    "display_order" INTEGER NOT NULL,

    CONSTRAINT "rubric_band_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "calculation_version" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "assessment_grade_id" UUID NOT NULL,
    "version" INTEGER NOT NULL,
    "rule_definition" JSONB NOT NULL,
    "status" "account_status" NOT NULL DEFAULT 'ACTIVE',

    CONSTRAINT "calculation_version_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "publication_approval" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "assessment_id" UUID NOT NULL,
    "report_run_id" UUID NOT NULL,
    "source_manifest_hash" CHAR(64) NOT NULL,
    "approved_by" UUID NOT NULL,
    "decision" "review_decision" NOT NULL,
    "reason" TEXT,
    "approved_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "publication_approval_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "audit_event" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "actor_user_id" UUID,
    "scope_type" TEXT NOT NULL,
    "scope_id" UUID,
    "action" TEXT NOT NULL,
    "resource_type" TEXT NOT NULL,
    "resource_id" UUID,
    "occurred_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "correlation_id" UUID,
    "reason" TEXT,
    "before_ref" JSONB,
    "after_ref" JSONB,

    CONSTRAINT "audit_event_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "app_user_auth_user_id_key" ON "app_user"("auth_user_id");

-- CreateIndex
CREATE UNIQUE INDEX "role_code_key" ON "role"("code");

-- CreateIndex
CREATE UNIQUE INDEX "permission_code_key" ON "permission"("code");

-- CreateIndex
CREATE UNIQUE INDEX "council_slug_key" ON "council"("slug");

-- CreateIndex
CREATE UNIQUE INDEX "school_normalized_official_code_key" ON "school"("normalized_official_code");

-- CreateIndex
CREATE INDEX "membership_app_user_id_status_idx" ON "membership"("app_user_id", "status");

-- CreateIndex
CREATE INDEX "membership_council_id_status_idx" ON "membership"("council_id", "status");

-- CreateIndex
CREATE INDEX "membership_school_id_status_idx" ON "membership"("school_id", "status");

-- CreateIndex
CREATE INDEX "capability_override_membership_id_permission_id_idx" ON "capability_override"("membership_id", "permission_id");

-- CreateIndex
CREATE UNIQUE INDEX "council_school_council_id_school_id_key" ON "council_school"("council_id", "school_id");

-- CreateIndex
CREATE UNIQUE INDEX "council_school_id_council_id_key" ON "council_school"("id", "council_id");

-- CreateIndex
CREATE INDEX "geography_node_parent_id_idx" ON "geography_node"("parent_id");

-- CreateIndex
CREATE UNIQUE INDEX "geography_node_level_code_source_version_key" ON "geography_node"("level", "code", "source_version");

-- CreateIndex
CREATE UNIQUE INDEX "geography_node_id_level_key" ON "geography_node"("id", "level");

-- CreateIndex
CREATE INDEX "school_geography_school_id_level_valid_from_valid_to_idx" ON "school_geography"("school_id", "level", "valid_from", "valid_to");

-- CreateIndex
CREATE UNIQUE INDEX "school_stream_school_id_code_key" ON "school_stream"("school_id", "code");

-- CreateIndex
CREATE UNIQUE INDEX "school_stream_id_school_id_key" ON "school_stream"("id", "school_id");

-- CreateIndex
CREATE UNIQUE INDEX "assessment_council_id_slug_key" ON "assessment"("council_id", "slug");

-- CreateIndex
CREATE UNIQUE INDEX "assessment_id_council_id_key" ON "assessment"("id", "council_id");

-- CreateIndex
CREATE UNIQUE INDEX "assessment_grade_assessment_id_grade_code_key" ON "assessment_grade"("assessment_id", "grade_code");

-- CreateIndex
CREATE UNIQUE INDEX "assessment_grade_id_assessment_id_key" ON "assessment_grade"("id", "assessment_id");

-- CreateIndex
CREATE UNIQUE INDEX "assessment_school_assessment_id_council_school_id_key" ON "assessment_school"("assessment_id", "council_school_id");

-- CreateIndex
CREATE UNIQUE INDEX "assessment_school_id_assessment_id_key" ON "assessment_school"("id", "assessment_id");

-- CreateIndex
CREATE UNIQUE INDEX "assessment_learning_area_assessment_grade_id_code_key" ON "assessment_learning_area"("assessment_grade_id", "code");

-- CreateIndex
CREATE UNIQUE INDEX "assessment_learning_area_id_assessment_grade_id_key" ON "assessment_learning_area"("id", "assessment_grade_id");

-- CreateIndex
CREATE UNIQUE INDEX "learner_normalized_identifier_key" ON "learner"("normalized_identifier");

-- CreateIndex
CREATE INDEX "school_enrolment_learner_id_starts_on_ends_on_idx" ON "school_enrolment"("learner_id", "starts_on", "ends_on");

-- CreateIndex
CREATE INDEX "school_enrolment_school_id_starts_on_ends_on_idx" ON "school_enrolment"("school_id", "starts_on", "ends_on");

-- CreateIndex
CREATE INDEX "assessment_candidate_assessment_id_assessment_school_id_ass_idx" ON "assessment_candidate"("assessment_id", "assessment_school_id", "assessment_grade_id");

-- CreateIndex
CREATE UNIQUE INDEX "assessment_candidate_assessment_school_id_assessment_grade__key" ON "assessment_candidate"("assessment_school_id", "assessment_grade_id", "learner_id");

-- CreateIndex
CREATE UNIQUE INDEX "assessment_candidate_id_assessment_id_assessment_grade_id_key" ON "assessment_candidate"("id", "assessment_id", "assessment_grade_id");

-- CreateIndex
CREATE UNIQUE INDEX "assessment_candidate_id_assessment_grade_id_key" ON "assessment_candidate"("id", "assessment_grade_id");

-- CreateIndex
CREATE UNIQUE INDEX "source_file_storage_key_key" ON "source_file"("storage_key");

-- CreateIndex
CREATE INDEX "source_file_sha256_idx" ON "source_file"("sha256");

-- CreateIndex
CREATE INDEX "import_batch_assessment_id_status_created_at_idx" ON "import_batch"("assessment_id", "status", "created_at");

-- CreateIndex
CREATE UNIQUE INDEX "import_batch_assessment_id_idempotency_key_key" ON "import_batch"("assessment_id", "idempotency_key");

-- CreateIndex
CREATE UNIQUE INDEX "import_sheet_import_batch_id_sheet_index_key" ON "import_sheet"("import_batch_id", "sheet_index");

-- CreateIndex
CREATE UNIQUE INDEX "import_row_import_sheet_id_row_number_key" ON "import_row"("import_sheet_id", "row_number");

-- CreateIndex
CREATE UNIQUE INDEX "import_cell_value_import_row_id_cell_reference_key" ON "import_cell_value"("import_row_id", "cell_reference");

-- CreateIndex
CREATE INDEX "staged_result_import_batch_id_idx" ON "staged_result"("import_batch_id");

-- CreateIndex
CREATE UNIQUE INDEX "staged_result_staged_candidate_id_assessment_learning_area__key" ON "staged_result"("staged_candidate_id", "assessment_learning_area_id");

-- CreateIndex
CREATE UNIQUE INDEX "assessment_submission_assessment_school_id_key" ON "assessment_submission"("assessment_school_id");

-- CreateIndex
CREATE UNIQUE INDEX "assessment_submission_current_revision_id_key" ON "assessment_submission"("current_revision_id");

-- CreateIndex
CREATE UNIQUE INDEX "assessment_submission_current_revision_id_id_key" ON "assessment_submission"("current_revision_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "submission_revision_assessment_submission_id_revision_numbe_key" ON "submission_revision"("assessment_submission_id", "revision_number");

-- CreateIndex
CREATE UNIQUE INDEX "submission_revision_id_assessment_submission_id_key" ON "submission_revision"("id", "assessment_submission_id");

-- CreateIndex
CREATE UNIQUE INDEX "candidate_result_submission_revision_id_assessment_candidat_key" ON "candidate_result"("submission_revision_id", "assessment_candidate_id");

-- CreateIndex
CREATE UNIQUE INDEX "candidate_result_id_assessment_grade_id_key" ON "candidate_result"("id", "assessment_grade_id");

-- CreateIndex
CREATE UNIQUE INDEX "learning_area_result_candidate_result_id_assessment_learnin_key" ON "learning_area_result"("candidate_result_id", "assessment_learning_area_id");

-- CreateIndex
CREATE UNIQUE INDEX "import_commit_import_batch_id_key" ON "import_commit"("import_batch_id");

-- CreateIndex
CREATE UNIQUE INDEX "import_commit_submission_revision_id_key" ON "import_commit"("submission_revision_id");

-- CreateIndex
CREATE INDEX "validation_issue_import_batch_id_status_severity_idx" ON "validation_issue"("import_batch_id", "status", "severity");

-- CreateIndex
CREATE INDEX "verification_review_submission_revision_id_reviewed_at_idx" ON "verification_review"("submission_revision_id", "reviewed_at");

-- CreateIndex
CREATE UNIQUE INDEX "ranking_definition_assessment_id_version_scope_key" ON "ranking_definition"("assessment_id", "version", "scope");

-- CreateIndex
CREATE UNIQUE INDEX "report_definition_assessment_id_report_type_version_key" ON "report_definition"("assessment_id", "report_type", "version");

-- CreateIndex
CREATE INDEX "report_run_assessment_id_status_idx" ON "report_run"("assessment_id", "status");

-- CreateIndex
CREATE UNIQUE INDEX "published_snapshot_report_run_id_key" ON "published_snapshot"("report_run_id");

-- CreateIndex
CREATE UNIQUE INDEX "snapshot_candidate_result_published_snapshot_id_assessment__key" ON "snapshot_candidate_result"("published_snapshot_id", "assessment_candidate_id");

-- CreateIndex
CREATE INDEX "snapshot_aggregate_published_snapshot_id_measure_code_idx" ON "snapshot_aggregate"("published_snapshot_id", "measure_code");

-- CreateIndex
CREATE UNIQUE INDEX "report_narrative_revision_report_run_id_version_key" ON "report_narrative_revision"("report_run_id", "version");

-- CreateIndex
CREATE UNIQUE INDEX "report_artifact_storage_key_key" ON "report_artifact"("storage_key");

-- CreateIndex
CREATE UNIQUE INDEX "publication_published_snapshot_id_version_key" ON "publication"("published_snapshot_id", "version");

-- CreateIndex
CREATE UNIQUE INDEX "import_profile_version_import_profile_id_version_key" ON "import_profile_version"("import_profile_id", "version");

-- CreateIndex
CREATE UNIQUE INDEX "staged_candidate_import_batch_id_import_row_id_key" ON "staged_candidate"("import_batch_id", "import_row_id");

-- CreateIndex
CREATE UNIQUE INDEX "staged_candidate_id_import_batch_id_key" ON "staged_candidate"("id", "import_batch_id");

-- CreateIndex
CREATE INDEX "candidate_identity_review_assessment_candidate_id_idx" ON "candidate_identity_review"("assessment_candidate_id");

-- CreateIndex
CREATE UNIQUE INDEX "rubric_version_assessment_grade_id_version_key" ON "rubric_version"("assessment_grade_id", "version");

-- CreateIndex
CREATE UNIQUE INDEX "rubric_band_rubric_version_id_code_key" ON "rubric_band"("rubric_version_id", "code");

-- CreateIndex
CREATE UNIQUE INDEX "rubric_band_rubric_version_id_display_order_key" ON "rubric_band"("rubric_version_id", "display_order");

-- CreateIndex
CREATE UNIQUE INDEX "calculation_version_assessment_grade_id_version_key" ON "calculation_version"("assessment_grade_id", "version");

-- CreateIndex
CREATE INDEX "publication_approval_assessment_id_approved_at_idx" ON "publication_approval"("assessment_id", "approved_at");

-- CreateIndex
CREATE INDEX "audit_event_scope_type_scope_id_occurred_at_idx" ON "audit_event"("scope_type", "scope_id", "occurred_at");

-- CreateIndex
CREATE INDEX "audit_event_resource_type_resource_id_occurred_at_idx" ON "audit_event"("resource_type", "resource_id", "occurred_at");

-- AddForeignKey
ALTER TABLE "role_permission" ADD CONSTRAINT "role_permission_role_id_fkey" FOREIGN KEY ("role_id") REFERENCES "role"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "role_permission" ADD CONSTRAINT "role_permission_permission_id_fkey" FOREIGN KEY ("permission_id") REFERENCES "permission"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "membership" ADD CONSTRAINT "membership_app_user_id_fkey" FOREIGN KEY ("app_user_id") REFERENCES "app_user"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "membership" ADD CONSTRAINT "membership_council_id_fkey" FOREIGN KEY ("council_id") REFERENCES "council"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "membership" ADD CONSTRAINT "membership_school_id_fkey" FOREIGN KEY ("school_id") REFERENCES "school"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "membership_role" ADD CONSTRAINT "membership_role_membership_id_fkey" FOREIGN KEY ("membership_id") REFERENCES "membership"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "membership_role" ADD CONSTRAINT "membership_role_role_id_fkey" FOREIGN KEY ("role_id") REFERENCES "role"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "capability_override" ADD CONSTRAINT "capability_override_membership_id_fkey" FOREIGN KEY ("membership_id") REFERENCES "membership"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "capability_override" ADD CONSTRAINT "capability_override_permission_id_fkey" FOREIGN KEY ("permission_id") REFERENCES "permission"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "council_school" ADD CONSTRAINT "council_school_council_id_fkey" FOREIGN KEY ("council_id") REFERENCES "council"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "council_school" ADD CONSTRAINT "council_school_school_id_fkey" FOREIGN KEY ("school_id") REFERENCES "school"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "geography_node" ADD CONSTRAINT "geography_node_parent_id_fkey" FOREIGN KEY ("parent_id") REFERENCES "geography_node"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "school_geography" ADD CONSTRAINT "school_geography_school_id_fkey" FOREIGN KEY ("school_id") REFERENCES "school"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "school_geography" ADD CONSTRAINT "school_geography_geography_node_id_level_fkey" FOREIGN KEY ("geography_node_id", "level") REFERENCES "geography_node"("id", "level") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "school_stream" ADD CONSTRAINT "school_stream_school_id_fkey" FOREIGN KEY ("school_id") REFERENCES "school"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "membership_assessment_scope" ADD CONSTRAINT "membership_assessment_scope_membership_id_fkey" FOREIGN KEY ("membership_id") REFERENCES "membership"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "membership_assessment_scope" ADD CONSTRAINT "membership_assessment_scope_assessment_id_fkey" FOREIGN KEY ("assessment_id") REFERENCES "assessment"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "membership_geography_scope" ADD CONSTRAINT "membership_geography_scope_membership_id_fkey" FOREIGN KEY ("membership_id") REFERENCES "membership"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "membership_geography_scope" ADD CONSTRAINT "membership_geography_scope_geography_node_id_fkey" FOREIGN KEY ("geography_node_id") REFERENCES "geography_node"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "assessment" ADD CONSTRAINT "assessment_council_id_fkey" FOREIGN KEY ("council_id") REFERENCES "council"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "assessment_grade" ADD CONSTRAINT "assessment_grade_assessment_id_fkey" FOREIGN KEY ("assessment_id") REFERENCES "assessment"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "assessment_school" ADD CONSTRAINT "assessment_school_assessment_id_council_id_fkey" FOREIGN KEY ("assessment_id", "council_id") REFERENCES "assessment"("id", "council_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "assessment_school" ADD CONSTRAINT "assessment_school_council_school_id_council_id_fkey" FOREIGN KEY ("council_school_id", "council_id") REFERENCES "council_school"("id", "council_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "assessment_school_grade" ADD CONSTRAINT "assessment_school_grade_assessment_school_id_assessment_id_fkey" FOREIGN KEY ("assessment_school_id", "assessment_id") REFERENCES "assessment_school"("id", "assessment_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "assessment_school_grade" ADD CONSTRAINT "assessment_school_grade_assessment_grade_id_assessment_id_fkey" FOREIGN KEY ("assessment_grade_id", "assessment_id") REFERENCES "assessment_grade"("id", "assessment_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "assessment_learning_area" ADD CONSTRAINT "assessment_learning_area_assessment_grade_id_fkey" FOREIGN KEY ("assessment_grade_id") REFERENCES "assessment_grade"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "school_enrolment" ADD CONSTRAINT "school_enrolment_learner_id_fkey" FOREIGN KEY ("learner_id") REFERENCES "learner"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "school_enrolment" ADD CONSTRAINT "school_enrolment_school_id_fkey" FOREIGN KEY ("school_id") REFERENCES "school"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "assessment_candidate" ADD CONSTRAINT "assessment_candidate_assessment_school_id_assessment_id_fkey" FOREIGN KEY ("assessment_school_id", "assessment_id") REFERENCES "assessment_school"("id", "assessment_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "assessment_candidate" ADD CONSTRAINT "assessment_candidate_assessment_school_id_assessment_grade_fkey" FOREIGN KEY ("assessment_school_id", "assessment_grade_id") REFERENCES "assessment_school_grade"("assessment_school_id", "assessment_grade_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "assessment_candidate" ADD CONSTRAINT "assessment_candidate_assessment_grade_id_assessment_id_fkey" FOREIGN KEY ("assessment_grade_id", "assessment_id") REFERENCES "assessment_grade"("id", "assessment_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "assessment_candidate" ADD CONSTRAINT "assessment_candidate_learner_id_fkey" FOREIGN KEY ("learner_id") REFERENCES "learner"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "assessment_candidate" ADD CONSTRAINT "assessment_candidate_school_stream_id_fkey" FOREIGN KEY ("school_stream_id") REFERENCES "school_stream"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "source_file" ADD CONSTRAINT "source_file_uploaded_by_fkey" FOREIGN KEY ("uploaded_by") REFERENCES "app_user"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "import_batch" ADD CONSTRAINT "import_batch_source_file_id_fkey" FOREIGN KEY ("source_file_id") REFERENCES "source_file"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "import_batch" ADD CONSTRAINT "import_batch_assessment_id_fkey" FOREIGN KEY ("assessment_id") REFERENCES "assessment"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "import_batch" ADD CONSTRAINT "import_batch_assessment_school_id_fkey" FOREIGN KEY ("assessment_school_id") REFERENCES "assessment_school"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "import_batch" ADD CONSTRAINT "import_batch_profile_version_id_fkey" FOREIGN KEY ("profile_version_id") REFERENCES "import_profile_version"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "import_sheet" ADD CONSTRAINT "import_sheet_import_batch_id_fkey" FOREIGN KEY ("import_batch_id") REFERENCES "import_batch"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "import_row" ADD CONSTRAINT "import_row_import_sheet_id_fkey" FOREIGN KEY ("import_sheet_id") REFERENCES "import_sheet"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "import_cell_value" ADD CONSTRAINT "import_cell_value_import_row_id_fkey" FOREIGN KEY ("import_row_id") REFERENCES "import_row"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "staged_result" ADD CONSTRAINT "staged_result_staged_candidate_id_import_batch_id_fkey" FOREIGN KEY ("staged_candidate_id", "import_batch_id") REFERENCES "staged_candidate"("id", "import_batch_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "staged_result" ADD CONSTRAINT "staged_result_import_batch_id_fkey" FOREIGN KEY ("import_batch_id") REFERENCES "import_batch"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "staged_result" ADD CONSTRAINT "staged_result_source_cell_value_id_fkey" FOREIGN KEY ("source_cell_value_id") REFERENCES "import_cell_value"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "staged_result" ADD CONSTRAINT "staged_result_assessment_learning_area_id_fkey" FOREIGN KEY ("assessment_learning_area_id") REFERENCES "assessment_learning_area"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "assessment_submission" ADD CONSTRAINT "assessment_submission_assessment_school_id_fkey" FOREIGN KEY ("assessment_school_id") REFERENCES "assessment_school"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "assessment_submission" ADD CONSTRAINT "assessment_submission_current_revision_id_id_fkey" FOREIGN KEY ("current_revision_id", "id") REFERENCES "submission_revision"("id", "assessment_submission_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "submission_revision" ADD CONSTRAINT "submission_revision_assessment_submission_id_fkey" FOREIGN KEY ("assessment_submission_id") REFERENCES "assessment_submission"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "candidate_result" ADD CONSTRAINT "candidate_result_submission_revision_id_fkey" FOREIGN KEY ("submission_revision_id") REFERENCES "submission_revision"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "candidate_result" ADD CONSTRAINT "candidate_result_assessment_candidate_id_assessment_grade__fkey" FOREIGN KEY ("assessment_candidate_id", "assessment_grade_id") REFERENCES "assessment_candidate"("id", "assessment_grade_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "learning_area_result" ADD CONSTRAINT "learning_area_result_candidate_result_id_assessment_grade__fkey" FOREIGN KEY ("candidate_result_id", "assessment_grade_id") REFERENCES "candidate_result"("id", "assessment_grade_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "learning_area_result" ADD CONSTRAINT "learning_area_result_assessment_learning_area_id_assessmen_fkey" FOREIGN KEY ("assessment_learning_area_id", "assessment_grade_id") REFERENCES "assessment_learning_area"("id", "assessment_grade_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "learning_area_result" ADD CONSTRAINT "learning_area_result_source_cell_value_id_fkey" FOREIGN KEY ("source_cell_value_id") REFERENCES "import_cell_value"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "learning_area_result" ADD CONSTRAINT "learning_area_result_corrected_from_id_fkey" FOREIGN KEY ("corrected_from_id") REFERENCES "learning_area_result"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "import_commit" ADD CONSTRAINT "import_commit_import_batch_id_fkey" FOREIGN KEY ("import_batch_id") REFERENCES "import_batch"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "import_commit" ADD CONSTRAINT "import_commit_submission_revision_id_fkey" FOREIGN KEY ("submission_revision_id") REFERENCES "submission_revision"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "validation_issue" ADD CONSTRAINT "validation_issue_import_batch_id_fkey" FOREIGN KEY ("import_batch_id") REFERENCES "import_batch"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "verification_review" ADD CONSTRAINT "verification_review_submission_revision_id_fkey" FOREIGN KEY ("submission_revision_id") REFERENCES "submission_revision"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ranking_definition" ADD CONSTRAINT "ranking_definition_assessment_id_fkey" FOREIGN KEY ("assessment_id") REFERENCES "assessment"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "report_definition" ADD CONSTRAINT "report_definition_assessment_id_fkey" FOREIGN KEY ("assessment_id") REFERENCES "assessment"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "report_run" ADD CONSTRAINT "report_run_assessment_id_fkey" FOREIGN KEY ("assessment_id") REFERENCES "assessment"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "report_run" ADD CONSTRAINT "report_run_report_definition_id_fkey" FOREIGN KEY ("report_definition_id") REFERENCES "report_definition"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "published_snapshot" ADD CONSTRAINT "published_snapshot_report_run_id_fkey" FOREIGN KEY ("report_run_id") REFERENCES "report_run"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "snapshot_candidate_result" ADD CONSTRAINT "snapshot_candidate_result_published_snapshot_id_fkey" FOREIGN KEY ("published_snapshot_id") REFERENCES "published_snapshot"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "snapshot_aggregate" ADD CONSTRAINT "snapshot_aggregate_published_snapshot_id_fkey" FOREIGN KEY ("published_snapshot_id") REFERENCES "published_snapshot"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "report_narrative_revision" ADD CONSTRAINT "report_narrative_revision_report_run_id_fkey" FOREIGN KEY ("report_run_id") REFERENCES "report_run"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "report_artifact" ADD CONSTRAINT "report_artifact_report_run_id_fkey" FOREIGN KEY ("report_run_id") REFERENCES "report_run"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "publication" ADD CONSTRAINT "publication_published_snapshot_id_fkey" FOREIGN KEY ("published_snapshot_id") REFERENCES "published_snapshot"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "publication" ADD CONSTRAINT "publication_supersedes_publication_id_fkey" FOREIGN KEY ("supersedes_publication_id") REFERENCES "publication"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "import_profile" ADD CONSTRAINT "import_profile_council_id_fkey" FOREIGN KEY ("council_id") REFERENCES "council"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "import_profile_version" ADD CONSTRAINT "import_profile_version_import_profile_id_fkey" FOREIGN KEY ("import_profile_id") REFERENCES "import_profile"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "staged_candidate" ADD CONSTRAINT "staged_candidate_import_batch_id_fkey" FOREIGN KEY ("import_batch_id") REFERENCES "import_batch"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "staged_candidate" ADD CONSTRAINT "staged_candidate_import_row_id_fkey" FOREIGN KEY ("import_row_id") REFERENCES "import_row"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "staged_candidate" ADD CONSTRAINT "staged_candidate_matched_learner_id_fkey" FOREIGN KEY ("matched_learner_id") REFERENCES "learner"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "candidate_identity_review" ADD CONSTRAINT "candidate_identity_review_assessment_candidate_id_fkey" FOREIGN KEY ("assessment_candidate_id") REFERENCES "assessment_candidate"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "candidate_identity_review" ADD CONSTRAINT "candidate_identity_review_proposed_learner_id_fkey" FOREIGN KEY ("proposed_learner_id") REFERENCES "learner"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "rubric_version" ADD CONSTRAINT "rubric_version_assessment_grade_id_fkey" FOREIGN KEY ("assessment_grade_id") REFERENCES "assessment_grade"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "rubric_band" ADD CONSTRAINT "rubric_band_rubric_version_id_fkey" FOREIGN KEY ("rubric_version_id") REFERENCES "rubric_version"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "calculation_version" ADD CONSTRAINT "calculation_version_assessment_grade_id_fkey" FOREIGN KEY ("assessment_grade_id") REFERENCES "assessment_grade"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "publication_approval" ADD CONSTRAINT "publication_approval_assessment_id_fkey" FOREIGN KEY ("assessment_id") REFERENCES "assessment"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "publication_approval" ADD CONSTRAINT "publication_approval_report_run_id_fkey" FOREIGN KEY ("report_run_id") REFERENCES "report_run"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "audit_event" ADD CONSTRAINT "audit_event_actor_user_id_fkey" FOREIGN KEY ("actor_user_id") REFERENCES "app_user"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

