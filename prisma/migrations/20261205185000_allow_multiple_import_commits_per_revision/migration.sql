-- A single draft revision can be enriched by several independently uploaded workbooks.
-- Keep each import batch uniquely attributable while allowing many batches per revision.
DROP INDEX IF EXISTS "import_commit_submission_revision_id_key";
CREATE INDEX "import_commit_submission_revision_id_idx"
  ON "import_commit"("submission_revision_id");
