BEGIN;
CREATE SCHEMA IF NOT EXISTS aftermarket;
CREATE TABLE aftermarket.pools (
 pool text PRIMARY KEY, base_mint text NOT NULL, quote_mint text NOT NULL,
 created_at timestamptz NOT NULL, first_seen_at timestamptz NOT NULL,
 CHECK (first_seen_at>=created_at)
);
CREATE TABLE aftermarket.observations (
 pool text NOT NULL REFERENCES aftermarket.pools(pool),
 observed_at timestamptz NOT NULL, payload jsonb NOT NULL,
 PRIMARY KEY(pool,observed_at),
 CHECK(jsonb_typeof(payload)='object'),
 CHECK(payload->>'network' IS NOT DISTINCT FROM 'solana'),
 CHECK(payload->>'pool' IS NOT DISTINCT FROM pool)
);
CREATE INDEX observations_cutoff ON aftermarket.observations(observed_at,pool);
CREATE TABLE aftermarket.attempts (
 id uuid PRIMARY KEY, started_at timestamptz NOT NULL,
 kind text NOT NULL CHECK(kind IN ('discover','refresh')),
 subject text NOT NULL, outcome text NOT NULL CHECK(outcome IN ('pending','ok','error','rate_limited')),
 finished_at timestamptz, received integer CHECK(received>=0), rejected integer CHECK(rejected>=0),
 CHECK(finished_at IS NULL OR finished_at>=started_at),
 CHECK(rejected IS NULL OR received IS NOT NULL AND rejected<=received)
);
CREATE INDEX attempts_time ON aftermarket.attempts(started_at);
CREATE TABLE aftermarket.collector_state (key text PRIMARY KEY,value text NOT NULL);
CREATE FUNCTION aftermarket.no_observation_mutation() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN RAISE EXCEPTION 'immutable observation'; END $$;
CREATE TRIGGER immutable_observations BEFORE UPDATE OR DELETE OR TRUNCATE ON aftermarket.observations FOR EACH STATEMENT EXECUTE FUNCTION aftermarket.no_observation_mutation();
REVOKE ALL ON SCHEMA aftermarket FROM PUBLIC;
REVOKE ALL ON ALL TABLES IN SCHEMA aftermarket FROM PUBLIC;
COMMIT;
