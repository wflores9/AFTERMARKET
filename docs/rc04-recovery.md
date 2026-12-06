# RC 04.6 recovery and qualification

## Backup and expiration

Inject `AM_BACKUP_DIR` for a private, encrypted mount owned by the operator, `AM_PROTECTED_BACKUP_STORAGE=yes` after verifying it, and a 32-byte random `AM_BACKUP_HMAC_KEY` encoded as 64 lowercase hex characters. Use a distinct key per competition. Use protected scratch storage for restore workers. Store the HMAC key separately from archives and keep its access restricted to backup and verification operators. Use a separate direct PostgreSQL backup login with SELECT over the archived schema and an explicit `AM_POSTGRES_SSLROOTCERT` CA path. PostgreSQL tooling uses hostname verification and does not put the password in arguments or logs.

- `npm run data:ops -- backup sqlite` uses SQLite's online backup API and verifies the snapshot.
- `npm run data:ops -- backup postgres` creates a custom archive from an exported consistent snapshot and records its schema and row facts inside the same transaction.
- `npm run data:ops -- verify-restore BUNDLE` checks manifest authentication, archive SHA-256 and current rights before restoring. SQLite restores to a temporary copy with integrity and foreign-key checks. PostgreSQL restores to a freshly initialized private Unix-socket cluster with no TCP listener, checks row counts, evidence keys, schema facts and migration digests, and discards the fixture on success. Keep production credentials out of the qualification environment.
- `npm run data:ops -- expire backups` removes verified bundles that have aged out or lost policy approval. A broken manifest stops automated removal and requires operator investigation. Inspect and remove abandoned private `.pending-*` or `am-restore-*` directories after confirming no backup or isolated cluster is active. If the isolated server cannot be stopped, its private directory is retained for operator recovery.

Data near the age boundary may expire before a snapshot completes. Purge and retry instead of relaxing the policy. Interrupted SQLite collection keeps the request budget consumed and marks overdue reservations failed on restart. For PostgreSQL imports, resume with the same scoped SQLite source and rerun the replay. Earlier committed batches replay without adding duplicate observations. Investigate conflicts before continuing. Validate database privileges separately from archive contents because qualification restores intentionally omit source ACLs.

## Recovery objectives

Recover through the last verified eligible snapshot plus idempotent replay of retained committed SQLite records. Measure actual data loss, recovery time, archive verification and replay time in the authorized restore drill. Numeric production RPO and RTO are pending measured evidence and founder approval.

## Deferred qualification

After founder authorization, on a clean exact checkout with Node 22.16 through 22.x, install locked dependencies using `npm ci --ignore-scripts`. Provide PostgreSQL client and server binaries, `pg_config`, and a local Chromium binary with working sandbox support. Select its path with `AM_QUALIFY_CHROMIUM` if necessary. Run as an unprivileged user.

```bash
AM_QUALIFICATION_AUTHORIZED=yes npm run qualify -- <full-commit-sha>
```

The command checks source syntax, runs the fixture suite and private local PostgreSQL migration and restore, checks desktop, tablet and mobile in Chromium, and attempts the Cloudflare bundle. It writes a commit-keyed report under `data/qualification`. The command does not invoke hosted CI, deploy, or call market-data providers.
