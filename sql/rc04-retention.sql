-- Execute only under separately authorized maintenance identity.
CREATE OR REPLACE FUNCTION aftermarket.purge_historical_before(cutoff_epoch bigint)
RETURNS bigint LANGUAGE plpgsql SECURITY INVOKER SET search_path=pg_catalog AS $$
DECLARE n bigint;
BEGIN
 IF cutoff_epoch IS NULL OR cutoff_epoch < 0 OR cutoff_epoch > extract(epoch from clock_timestamp()) THEN RAISE EXCEPTION 'invalid cutoff'; END IF;
 DELETE FROM aftermarket.historical_bars WHERE bar_epoch < cutoff_epoch;
 GET DIAGNOSTICS n = ROW_COUNT;
 RETURN n;
END;
$$;
REVOKE ALL ON FUNCTION aftermarket.purge_historical_before(bigint) FROM PUBLIC;
