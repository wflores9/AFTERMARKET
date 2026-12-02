BEGIN;
ALTER TABLE aftermarket.dataset_scope ADD UNIQUE(scope);
CREATE TABLE aftermarket.derivative_evidence (
 scope text NOT NULL REFERENCES aftermarket.dataset_scope(scope) CHECK (scope='solana-competition'),
 source text NOT NULL CHECK (source IN ('drift','jupiter-prediction')),
 market text NOT NULL,
 record text NOT NULL,
 observed_at timestamptz NOT NULL,
 known_at timestamptz NOT NULL CHECK (known_at>=observed_at),
 digest text NOT NULL CHECK (digest ~ '^[0-9a-f]{64}$'),
 payload jsonb NOT NULL CHECK (octet_length(payload::text)<=8192),
 PRIMARY KEY(source,market,record),
 CHECK (payload->>'version' IS NOT DISTINCT FROM 'derivatives-evidence-v1'
   AND payload->>'scope' IS NOT DISTINCT FROM scope AND payload->>'source' IS NOT DISTINCT FROM source
   AND payload->>'market' IS NOT DISTINCT FROM market AND payload->>'record' IS NOT DISTINCT FROM record
   AND payload->>'digest' IS NOT DISTINCT FROM digest
   AND (payload->>'observedAt')::timestamptz IS NOT DISTINCT FROM observed_at
   AND (payload->>'knownAt')::timestamptz IS NOT DISTINCT FROM known_at)
);
CREATE INDEX derivative_cutoff ON aftermarket.derivative_evidence(observed_at, known_at);
REVOKE ALL ON aftermarket.derivative_evidence FROM PUBLIC;
ALTER FUNCTION aftermarket.purge_dataset(text,timestamptz) RENAME TO purge_spot_dataset;
REVOKE ALL ON FUNCTION aftermarket.purge_spot_dataset(text,timestamptz) FROM PUBLIC;
CREATE FUNCTION aftermarket.purge_dataset(expected_scope text, before_at timestamptz)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN
 PERFORM aftermarket.purge_spot_dataset(expected_scope,before_at);
 DELETE FROM aftermarket.derivative_evidence WHERE scope=expected_scope AND observed_at<before_at;
END $$;
REVOKE ALL ON FUNCTION aftermarket.purge_dataset(text,timestamptz) FROM PUBLIC;
-- Preserve the existing maintenance role's access to the replacement entrypoint.
DO $$
DECLARE grant_row record;
BEGIN
 FOR grant_row IN SELECT DISTINCT r.rolname FROM pg_proc p
  CROSS JOIN LATERAL aclexplode(p.proacl) a JOIN pg_roles r ON r.oid=a.grantee
  WHERE p.oid='aftermarket.purge_spot_dataset(text,timestamptz)'::regprocedure
    AND a.privilege_type='EXECUTE' AND r.rolname<>current_user
 LOOP
  EXECUTE format('GRANT EXECUTE ON FUNCTION aftermarket.purge_dataset(text,timestamptz) TO %I',grant_row.rolname);
  EXECUTE format('REVOKE EXECUTE ON FUNCTION aftermarket.purge_spot_dataset(text,timestamptz) FROM %I',grant_row.rolname);
 END LOOP;
END $$;
COMMIT;
