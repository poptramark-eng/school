-- Verify the pinned County Government geography is complete and immutable.
DO $$
DECLARE
  region_count integer;
  county_count integer;
  subcounty_count integer;
BEGIN
  SELECT count(*) INTO region_count
  FROM public.geography_node
  WHERE level = 'REGION' AND source_version = 'KE-CGA-290-2026';
  SELECT count(*) INTO county_count
  FROM public.geography_node
  WHERE level = 'COUNTY' AND source_version = 'KE-CGA-290-2026';
  SELECT count(*) INTO subcounty_count
  FROM public.geography_node
  WHERE level = 'SUBCOUNTY' AND source_version = 'KE-CGA-290-2026';

  IF region_count <> 8 OR county_count <> 47 OR subcounty_count <> 290 THEN
    RAISE EXCEPTION 'Unexpected Kenya reference counts: regions %, counties %, County Government sub-counties %',
      region_count, county_count, subcounty_count;
  END IF;

  BEGIN
    INSERT INTO public.geography_node (level, code, name, parent_id, source_version)
    VALUES ('COUNTY', '999', 'Not a real county', NULL, 'CUSTOM-2026');
    RAISE EXCEPTION 'Custom county insert unexpectedly succeeded';
  EXCEPTION WHEN check_violation THEN
    NULL;
  END;

  BEGIN
    UPDATE public.geography_node
    SET name = name || ' changed'
    WHERE level = 'COUNTY' AND code = '037' AND source_version = 'KE-CGA-290-2026';
    RAISE EXCEPTION 'County Government county update unexpectedly succeeded';
  EXCEPTION WHEN insufficient_privilege THEN
    NULL;
  END;

  BEGIN
    DELETE FROM public.geography_node
    WHERE level = 'SUBCOUNTY' AND code = 'KE037203' AND source_version = 'KE-CGA-290-2026';
    RAISE EXCEPTION 'County Government sub-county deletion unexpectedly succeeded';
  EXCEPTION WHEN insufficient_privilege THEN
    NULL;
  END;
END;
$$;
