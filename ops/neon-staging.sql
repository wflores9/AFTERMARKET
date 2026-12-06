-- Read-only. Target a newly provisioned, disposable staging database.
-- Supply psql -X -v ON_ERROR_STOP=1 -v expected_scope=... -v read_role=....
BEGIN READ ONLY;

SELECT 1 / (
  EXISTS (
    SELECT FROM aftermarket.dataset_scope
    WHERE singleton AND scope=:'expected_scope'
  )
  AND current_database()=CASE :'expected_scope'
    WHEN 'solana-competition' THEN 'aftermarket_sol_staging'
    WHEN 'coingecko-hackathon' THEN 'aftermarket_cg_staging'
  END
  AND EXISTS (
    SELECT FROM pg_roles r
    WHERE r.rolname=:'read_role'
      AND r.rolcanlogin AND NOT (
        r.rolinherit OR r.rolsuper OR r.rolcreatedb OR r.rolcreaterole
        OR r.rolreplication OR r.rolbypassrls
      )
      AND NOT EXISTS (SELECT FROM pg_auth_members m WHERE m.member=r.oid)
  )
)::int AS staging_scope_and_role_verified;

SELECT 1 / (
  has_database_privilege(:'read_role',current_database(),'CONNECT')
  AND has_schema_privilege(:'read_role','aftermarket','USAGE')
  AND has_table_privilege(:'read_role','aftermarket.dataset_scope','SELECT')
  AND has_table_privilege(:'read_role','aftermarket.observations','SELECT')
  AND NOT has_schema_privilege(:'read_role','aftermarket','CREATE')
  AND NOT has_table_privilege(:'read_role','aftermarket.observations','INSERT, UPDATE, DELETE, TRUNCATE')
  AND NOT has_table_privilege(:'read_role','aftermarket.derivative_evidence','INSERT, UPDATE, DELETE, TRUNCATE')
  AND NOT has_function_privilege(:'read_role','aftermarket.purge_dataset(text,timestamptz)','EXECUTE')
  AND has_table_privilege(:'read_role','aftermarket.derivative_evidence','SELECT')=(:'expected_scope'='solana-competition')
  AND NOT EXISTS (
    SELECT FROM pg_database d
    CROSS JOIN LATERAL aclexplode(COALESCE(d.datacl,acldefault('d',d.datdba))) a
    WHERE d.datname=current_database() AND a.grantee=0 AND a.privilege_type='CONNECT'
  )
)::int AS staging_acl_verified;

COMMIT;
