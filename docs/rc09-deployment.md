# RC 09 deployment and rollback runbook

Scope:
- Existing Workers `research-data` and `research`, and existing D1 `aftermarket-competition-replay` (`f86abc6c-aaf2-42e6-b99a-16f8ea2b1c62`), all on account AFTERMARKET.
- No new Worker, database, credential, webhook or Helius spend.
- `terminal` (the public synthetic demonstration) is not changed.

## 0. Preflight (read-only)

1. Record the live deployment and version ID of `research-data` (expected `da09590d-46cd-480a-8650-52f2c01a48ca`) and of `research`. These are the rollback targets.
2. Record the binding names on `research-data`. Expected:
   - `EVIDENCE` (D1)
   - Cron
   - secrets `AM_HELIUS_RPC_KEY`, `AM_RETENTION_POLICY`, `JUP_API_KEY` and `AM_JUP_PREDICTION_KEY`

   Record names only, never values.
3. Read D1 counts. Baseline on 2026-12-08T04:01Z: 122 native receipts, 0 conflicts.
4. Build the candidate from the exact commit in a clean checkout:
   ```sh
   node scripts/build-observed-worker.mjs "$(mktemp -d)/candidate"
   ```
   Confirm `data.mjs`, `worker.mjs` and `assets/terminal.js` against the fingerprints in [rc09-acceptance.md](rc09-acceptance.md).

## 1. Additive D1 migrations (before any code change)

Apply `sql/rc09-spot-d1.sql`, then `sql/rc09-liquidation-d1.sql`. Both use only `CREATE TABLE IF NOT EXISTS` and `CREATE INDEX IF NOT EXISTS`. The live version never reads either table.

Verify:
- `native_receipt` row count and CHECK constraints are unchanged;
- both new tables are empty.

The new read path fails closed (503) until both tables exist.

## 2. `research-data` version

Upload `data.mjs` as a new version.

Keep:
- every existing binding, including the secrets (inherit them; never re-enter their values);
- `compatibility_date` `2026-11-26` and the `nodejs_compat` flag;
- the Cron schedule.

Add plain-text variables. Each one also acts as a fail-closed gate:

| Variable | Value |
| --- | --- |
| `AM_RESEARCH_NETWORK_AUTHORIZED` | `yes` |
| `AM_SOLANA_RPC_NETWORK` | `solana-mainnet-beta` |
| `AM_JUP_SPOT_NETWORK_AUTHORIZED` | `yes` |
| `AM_JUP_SPOT_DATA_APPROVAL` | founder approval statement for Jupiter Price v3 storage and private display |
| `AM_VELOCITY_LIQUIDATION_AUTHORIZED` | `yes`, only after the usage-rights decision below |
| `AM_VELOCITY_LIQUIDATION_DATA_APPROVAL` | founder approval statement for using the Velocity Data API feed as discovery |

Deploy the version at 100 %.

## 3. `research` version

Upload the same commit's `worker.mjs` and the eight allowlisted assets. Only `assets/terminal.js` changed: it adds the provider-reported spot card and liquidation labels.

Keep:
- the Access variables, `AM_RESEARCH_TOKEN`, the `RESEARCH_DATA` service binding and `RESEARCH_LIMIT`;
- the setting that disables preview URLs.

Deploy at 100 %.

## 4. Hosted acceptance

1. After the next Cron tick (at most 30 minutes):
   - Confirm a new native batch with three receipts.
   - Confirm logs show `native-collection: verified`, `spot-collection: verified` (or `unavailable`) and `liquidation-collection: verified`.
2. Recompute digests locally:
   - the newest native and spot receipts, with `src/derivatives.mjs` `evidence()`;
   - any liquidation receipt, against `getTransaction` from two destinations.
3. Run `qualification/rc09-hosted-acceptance.mjs` as an unprivileged account, with the owner's existing Access session cookie and research token. It covers Chromium, Firefox and WebKit at desktop and mobile sizes, and writes an evidence file with a SHA-256 hash.
4. Confirm unauthenticated `/` and `/api/derivatives` still return 403.

## 5. Rollback (any failed check)

1. Deploy `research-data` version `da09590d-46cd-480a-8650-52f2c01a48ca` at 100 %.
2. Deploy the recorded prior `research` version at 100 %.
3. Leave `spot_receipt` and `liquidation_receipt` in place. They are ignored by the old version and hold only verified rows.
4. Confirm the next Cron tick logs `native-collection: verified` and that `native_receipt` keeps growing.

No schema change is needed to roll back.

## Usage-rights decision required before enabling liquidation discovery

The Velocity Data API is documented for dashboards, charting and backtests. Velocity's Terms of Use restrict US and other restricted persons from its perpetual contracts "and any related services".

AFTERMARKET uses the feed only to find candidate transaction signatures. Persisted values are decoded from finalized Solana transactions, not taken from the provider record.

Whether that use is permitted is a founder/legal decision. Until it is made, leave `AM_VELOCITY_LIQUIDATION_AUTHORIZED` unset. Collection is then fully disabled and makes no request (qualification scenario H).
