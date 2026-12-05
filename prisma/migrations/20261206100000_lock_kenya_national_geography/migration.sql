-- Pin County Government administrative geography to one controlled reference edition.
-- Regions, counties and sub-counties are reference data; councils only manage
-- their operational zones/clusters and school assignments.
CREATE OR REPLACE FUNCTION guard_national_geography_reference()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NEW.level IN ('REGION'::geography_level, 'COUNTY'::geography_level, 'SUBCOUNTY'::geography_level)
       AND NEW.source_version <> 'KE-CGA-290-2026' THEN
      RAISE EXCEPTION 'County Government geography must use the pinned Kenya reference edition'
        USING ERRCODE = 'check_violation';
    END IF;
    RETURN NEW;
  END IF;

  IF TG_OP = 'DELETE' THEN
    IF OLD.level IN ('REGION'::geography_level, 'COUNTY'::geography_level, 'SUBCOUNTY'::geography_level) THEN
      RAISE EXCEPTION 'County Government administrative geography is immutable'
        USING ERRCODE = 'insufficient_privilege';
    END IF;
    RETURN OLD;
  END IF;

  IF OLD.level IN ('REGION'::geography_level, 'COUNTY'::geography_level, 'SUBCOUNTY'::geography_level)
     OR NEW.level IN ('REGION'::geography_level, 'COUNTY'::geography_level, 'SUBCOUNTY'::geography_level) THEN
    RAISE EXCEPTION 'County Government administrative geography is immutable'
      USING ERRCODE = 'insufficient_privilege';
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER geography_node_national_reference_guard_trg
BEFORE INSERT OR UPDATE OR DELETE ON geography_node
FOR EACH ROW EXECUTE FUNCTION guard_national_geography_reference();
