-- Run using psql -X -v ON_ERROR_STOP=1 -v reader=... -v derivatives_writer=...
BEGIN;
SELECT 1 / (:'reader' <> :'derivatives_writer' AND EXISTS (
  SELECT FROM aftermarket.dataset_scope WHERE scope='solana-competition'
) AND 2=(SELECT count(*) FROM pg_catalog.pg_roles r
  WHERE r.rolname IN (:'reader', :'derivatives_writer') AND r.rolname<>current_user
    AND r.rolcanlogin AND NOT (r.rolsuper OR r.rolinherit OR r.rolcreaterole OR r.rolcreatedb OR r.rolreplication OR r.rolbypassrls)
    AND NOT EXISTS (SELECT FROM pg_catalog.pg_auth_members m WHERE m.member=r.oid)
))::int AS valid_derivative_roles;
GRANT USAGE ON SCHEMA aftermarket TO :"derivatives_writer";
GRANT SELECT ON aftermarket.dataset_scope, aftermarket.derivative_evidence TO :"derivatives_writer";
GRANT INSERT ON aftermarket.derivative_evidence TO :"derivatives_writer";
GRANT SELECT ON aftermarket.derivative_evidence TO :"reader";
COMMIT;
