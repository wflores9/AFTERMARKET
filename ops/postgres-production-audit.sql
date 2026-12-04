-- Run separately against each intended database, using a reviewed admin read session.
-- psql -X -v ON_ERROR_STOP=1 -v expected_scope=... -v reader=... -v writer=... -f this-file
BEGIN READ ONLY;
SET LOCAL statement_timeout='8s';
SET LOCAL lock_timeout='2s';

SELECT 1 / (
  :'reader' <> :'writer'
  AND EXISTS (SELECT FROM aftermarket.dataset_scope WHERE singleton AND scope=:'expected_scope')
  AND NOT EXISTS (
    SELECT FROM pg_database d
    CROSS JOIN LATERAL aclexplode(COALESCE(d.datacl,acldefault('d',d.datdba))) a
    WHERE d.datname=current_database() AND a.grantee=0 AND a.privilege_type IN ('CONNECT','TEMPORARY')
  )
  AND 2=(SELECT count(*) FROM pg_roles r WHERE r.rolname IN (:'reader',:'writer')
    AND r.rolcanlogin AND NOT (r.rolinherit OR r.rolsuper OR r.rolcreatedb OR r.rolcreaterole OR r.rolreplication OR r.rolbypassrls)
    AND NOT EXISTS (SELECT FROM pg_auth_members m WHERE m.member=r.oid)
    AND has_database_privilege(r.rolname,current_database(),'CONNECT')
    AND NOT has_database_privilege(r.rolname,current_database(),'CREATE,TEMPORARY')
    AND has_schema_privilege(r.rolname,'aftermarket','USAGE')
    AND NOT has_schema_privilege(r.rolname,'aftermarket','CREATE')
    AND NOT has_function_privilege(r.rolname,'aftermarket.purge_dataset(text,timestamptz)','EXECUTE')
  )
  AND NOT EXISTS (
    SELECT FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
    WHERE n.nspname='aftermarket' AND c.relkind IN ('r','p','v','m','f')
      AND (has_table_privilege(:'reader',c.oid,'INSERT,UPDATE,DELETE,TRUNCATE,TRIGGER')
        OR has_table_privilege(:'writer',c.oid,'UPDATE,DELETE,TRUNCATE,TRIGGER'))
  )
)::int AS production_role_boundary_verified;
COMMIT;
