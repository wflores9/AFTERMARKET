-- Run with psql -X -v ON_ERROR_STOP=1 -v reader=... -v importer=... -v scope=... .
-- Externally provision role credentials and restrict CONNECT per database first.
BEGIN;
CREATE TEMP TABLE rc04_service_roles (name text PRIMARY KEY) ON COMMIT DROP;
INSERT INTO rc04_service_roles VALUES (:'reader'), (:'importer');
\if :{?backup}
INSERT INTO rc04_service_roles VALUES (:'backup');
\endif
\if :{?maintenance}
INSERT INTO rc04_service_roles VALUES (:'maintenance');
\endif
\if :{?attribution}
INSERT INTO rc04_service_roles VALUES (:'attribution');
\endif
\if :{?rpc}
INSERT INTO rc04_service_roles VALUES (:'rpc');
\endif
SELECT 1 / (NOT EXISTS (
  SELECT FROM rc04_service_roles AS s
  LEFT JOIN pg_catalog.pg_roles AS r ON r.rolname=s.name
  WHERE r.oid IS NULL OR r.rolname=current_user OR NOT r.rolcanlogin OR
    r.rolsuper OR r.rolinherit OR r.rolcreatedb OR r.rolcreaterole OR
    r.rolreplication OR r.rolbypassrls OR
    EXISTS (SELECT FROM pg_catalog.pg_auth_members AS m WHERE m.member=r.oid)
))::integer AS restricted_service_roles;
INSERT INTO aftermarket.dataset_scope(scope) VALUES (:'scope');
GRANT USAGE ON SCHEMA aftermarket TO :"reader", :"importer";
GRANT SELECT ON aftermarket.dataset_scope, aftermarket.observations, aftermarket.historical_bars,
  aftermarket.launchpad_evidence, aftermarket.rpc_evidence TO :"reader";
GRANT SELECT ON aftermarket.dataset_scope, aftermarket.pools, aftermarket.observations, aftermarket.historical_bars TO :"importer";
GRANT INSERT ON aftermarket.pools, aftermarket.observations, aftermarket.historical_bars TO :"importer";
\if :{?backup}
GRANT USAGE ON SCHEMA aftermarket TO :"backup";
GRANT SELECT ON ALL TABLES IN SCHEMA aftermarket TO :"backup";
\endif
\if :{?maintenance}
GRANT USAGE ON SCHEMA aftermarket TO :"maintenance";
GRANT EXECUTE ON FUNCTION aftermarket.purge_dataset(text,timestamptz) TO :"maintenance";
\endif
\if :{?attribution}
GRANT USAGE ON SCHEMA aftermarket TO :"attribution";
GRANT SELECT ON aftermarket.dataset_scope, aftermarket.launchpad_evidence TO :"attribution";
GRANT INSERT (pool,evidence_id,launchpad,observed_at) ON aftermarket.launchpad_evidence TO :"attribution";
\endif
\if :{?rpc}
GRANT USAGE ON SCHEMA aftermarket TO :"rpc";
GRANT SELECT ON aftermarket.dataset_scope TO :"rpc";
GRANT INSERT ON aftermarket.rpc_evidence TO :"rpc";
\endif
COMMIT;
