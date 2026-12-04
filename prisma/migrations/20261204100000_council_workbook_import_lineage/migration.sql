-- Council workbook intake lineage foundation.
CREATE TYPE "import_batch_kind" AS ENUM ('SCHOOL_WORKBOOK', 'COUNCIL_WORKBOOK', 'COUNCIL_CHILD');

ALTER TABLE "import_batch"
  ADD COLUMN "batch_kind" "import_batch_kind" NOT NULL DEFAULT 'SCHOOL_WORKBOOK',
  ADD COLUMN "parent_batch_id" UUID;

ALTER TABLE "import_batch"
  ADD CONSTRAINT "import_batch_id_assessment_source_key"
    UNIQUE ("id", "assessment_id", "source_file_id"),
  ADD CONSTRAINT "import_batch_parent_assessment_source_fkey"
    FOREIGN KEY ("parent_batch_id", "assessment_id", "source_file_id")
    REFERENCES "import_batch" ("id", "assessment_id", "source_file_id")
    ON DELETE RESTRICT ON UPDATE CASCADE,
  ADD CONSTRAINT "import_batch_kind_scope_check"
    CHECK (
      ("batch_kind" = 'SCHOOL_WORKBOOK' AND "parent_batch_id" IS NULL AND "assessment_school_id" IS NOT NULL)
      OR ("batch_kind" = 'COUNCIL_WORKBOOK' AND "parent_batch_id" IS NULL AND "assessment_school_id" IS NULL)
      OR ("batch_kind" = 'COUNCIL_CHILD' AND "parent_batch_id" IS NOT NULL AND "assessment_school_id" IS NOT NULL)
    );

CREATE INDEX "import_batch_parent_batch_id_idx" ON "import_batch"("parent_batch_id");

CREATE FUNCTION "enforce_import_batch_lineage"() RETURNS trigger AS $$
DECLARE
  parent_kind "import_batch_kind";
  participation_assessment_id UUID;
BEGIN
  IF NEW."assessment_school_id" IS NOT NULL THEN
    SELECT "assessment_id" INTO participation_assessment_id
    FROM "assessment_school" WHERE "id" = NEW."assessment_school_id";
    IF participation_assessment_id IS DISTINCT FROM NEW."assessment_id" THEN
      RAISE EXCEPTION 'Import batch school participation must belong to the same assessment'
        USING ERRCODE = '23514';
    END IF;
  END IF;

  IF NEW."batch_kind" = 'COUNCIL_CHILD' THEN
    SELECT "batch_kind" INTO parent_kind
    FROM "import_batch"
    WHERE "id" = NEW."parent_batch_id"
      AND "assessment_id" = NEW."assessment_id"
      AND "source_file_id" = NEW."source_file_id";
    IF parent_kind IS DISTINCT FROM 'COUNCIL_WORKBOOK' THEN
      RAISE EXCEPTION 'Council child import batches must reference a council workbook parent for the same assessment and source file'
        USING ERRCODE = '23514';
    END IF;
  ELSIF NEW."batch_kind" IN ('SCHOOL_WORKBOOK', 'COUNCIL_WORKBOOK') AND NEW."parent_batch_id" IS NOT NULL THEN
    RAISE EXCEPTION 'Only council child import batches may have a parent'
      USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER "import_batch_lineage_guard"
  BEFORE INSERT OR UPDATE OF "batch_kind", "parent_batch_id", "assessment_id", "assessment_school_id", "source_file_id"
  ON "import_batch"
  FOR EACH ROW EXECUTE FUNCTION "enforce_import_batch_lineage"();
