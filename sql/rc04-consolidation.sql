BEGIN;
CREATE TABLE aftermarket.dataset_scope (
  singleton boolean PRIMARY KEY DEFAULT true CHECK (singleton),
  scope text NOT NULL CHECK (scope IN ('coingecko-hackathon','solana-competition'))
);
CREATE TABLE aftermarket.launchpad_evidence (
  pool text NOT NULL,
  evidence_id text NOT NULL CHECK (length(evidence_id) BETWEEN 1 AND 256),
  launchpad text NOT NULL CHECK (length(launchpad) BETWEEN 1 AND 80),
  observed_at timestamptz NOT NULL,
  reviewed_at timestamptz NOT NULL DEFAULT statement_timestamp(),
  PRIMARY KEY (pool, evidence_id),
  CHECK (reviewed_at >= observed_at)
);
CREATE TABLE aftermarket.rpc_evidence (
  pool text NOT NULL,
  observed_at timestamptz NOT NULL,
  payload jsonb NOT NULL CHECK (octet_length(payload::text) <= 16384),
  PRIMARY KEY(pool, observed_at)
);
CREATE INDEX rpc_retention ON aftermarket.rpc_evidence(observed_at);
CREATE INDEX attribution_retention ON aftermarket.launchpad_evidence(observed_at);
ALTER TABLE aftermarket.observations ADD CONSTRAINT observation_payload_bounds
  CHECK (octet_length(payload::text)<=4096 AND (payload->>'observedAt')::timestamptz IS NOT DISTINCT FROM observed_at);
CREATE INDEX historical_retention ON aftermarket.historical_bars(bar_epoch);
ALTER TABLE aftermarket.historical_bars ADD CONSTRAINT historical_payload_identity CHECK (
  octet_length(payload::text)<=2048 AND payload->>'pool' IS NOT DISTINCT FROM pool AND
  payload->>'digest' IS NOT DISTINCT FROM digest AND
  (payload->>'timestamp')::bigint IS NOT DISTINCT FROM bar_epoch AND
  jsonb_typeof(payload->'receivedAt') IS NOT DISTINCT FROM 'number' AND
  (payload->>'receivedAt')::bigint >= bar_epoch * 1000 + 3600000
);
REVOKE ALL ON aftermarket.dataset_scope FROM PUBLIC;
-- Provision login roles separately using the secret manager. A separate database
-- and role pair are required for each competition.
-- Only the owner can delete via the existing immutable-table trigger.
CREATE OR REPLACE FUNCTION aftermarket.no_observation_mutation()
RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog AS $$
BEGIN
  IF TG_OP='DELETE' AND current_user=pg_get_userbyid(
    (SELECT relowner FROM pg_class WHERE oid=TG_RELID)) THEN RETURN NULL; END IF;
  RAISE EXCEPTION 'immutable observation';
END $$;
CREATE FUNCTION aftermarket.purge_dataset(expected_scope text, before_at timestamptz)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN
  IF expected_scope IS NULL OR before_at IS NULL OR before_at > clock_timestamp()
     OR NOT EXISTS (SELECT FROM aftermarket.dataset_scope WHERE scope=expected_scope)
  THEN RAISE EXCEPTION 'invalid retention scope or cutoff'; END IF;
  DELETE FROM aftermarket.rpc_evidence WHERE observed_at < before_at;
  DELETE FROM aftermarket.launchpad_evidence WHERE observed_at < before_at;
  DELETE FROM aftermarket.historical_bars WHERE bar_epoch < ceil(extract(epoch FROM before_at));
  DELETE FROM aftermarket.observations WHERE observed_at < before_at;
  DELETE FROM aftermarket.pools p WHERE NOT EXISTS
    (SELECT FROM aftermarket.observations o WHERE o.pool=p.pool);
END $$;
REVOKE ALL ON FUNCTION aftermarket.purge_dataset(text,timestamptz) FROM PUBLIC;
COMMIT;
