# AFTERMARKET RC 04.6 engineering report

## Repository state

The initial workspace was clean on `feat/baseline` at `b67ae4615c832d9ffe8e5027abba529f2bde70e1`. A read-only Git remote check confirmed the same branch head, so the workspace was already synchronized. GitHub reported PR #1 as open and draft, with that commit at its head and `main` as the base. The workspace runs Ubuntu WSL 2 with Node v22.23.5. The SQLite APIs used by the recovery and collector paths are available from Node 22.16. [GitHub PR #1](https://github.com/wflores9/AFTERMARKET/pull/1) · [Node 22.16 SQLite API](https://nodejs.org/download/release/v22.16.0/docs/api/sqlite.html)

The working-tree package was transferred into one local consolidation commit during authorized qualification. The commit-keyed evidence under `data/qualification` records the final SHA and execution results. GitHub operations remain outside the local qualification.

## Integrated implementation

| Area | Result |
| --- | --- |
| Data plane | Scope-labelled PostgreSQL and SQLite. Checksum-tracked migrations and role grants. Verified TLS on direct connections, pooled Node and Hyperdrive runtime reads, bounded queries and cleanup on failed checkouts. PostgreSQL replay uses a consistent SQLite read and independent atomic batches. |
| Market Fingerprint | Uses retained pool snapshots for checkpoint and coverage measures. Attaches OHLCV separately and keeps reserve observations independent of price bars. |
| Lifecycle Observatory | Computes age-aligned market cohorts from snapshots available by the knowledge cutoff. |
| Liquidity Resilience | Reports observed reserve recovery and gap or missing-sample censoring. |
| Comparable Markets | Applies the existing venue, quote, band, launch window, unique peer and minimum-sample rules. Surfaces insufficient evidence. |
| Launchpad Intelligence | Reads only scoped, reviewed PostgreSQL attribution with an observed time and database-recorded review time. Conflicting labels remain unattributed. |
| Research Ledger | Hashes the scoped report, cutoffs and evidence, then produces a content-addressed record in the shared API and browser. Persistent local records and browser downloads are synthetic-only. |
| Recovery | SQLite online backup and PostgreSQL custom archive under an exported snapshot. Private authenticated manifests, SHA-256 verification, schema and record checks, isolated restore targets and replay guidance. |
| Retention | Explicit purpose-scoped rights, rolling age cutoffs, provider expiry gates, maintenance for both databases and managed archives, no-store responses, private browser access and view expiry. |
| Solana | Fixed mainnet destinations, finalized account queries, bounded responses and timeouts, account disagreement and slot divergence states, separately authorized PostgreSQL evidence recording. |

The report marks observed, calculated, unavailable, stale and unverified conditions independently. Historical price and volume bars supply no data for historical liquidity, holder retention, launchpad identity or protocol binding. RPC corroboration covers account metadata. Provider independence and pool-to-mint verification remain unqualified.

## Source security review

| Area | Decision and residual risk |
| --- | --- |
| Credentials | Service URLs and keys come from protected environment or Worker bindings. Database subprocesses receive scoped credentials without embedding them in arguments. Failure responses omit database and provider details. Browser operator credentials remain in memory. Production secret loading and rotation require an authorized drill. |
| Authorization and competition separation | Private access token or authorized loopback account, explicit provider and retention approvals, rate limits, separate role grants and a database scope marker. Gate Cloudflare access on the exact token, redistribution approval, request limiter and verified, cache-disabled Hyperdrive configuration. Cloud platform binding and cross-database CONNECT grants require qualification. |
| SQL injection and evidence manipulation | Parameterized values, WAF-independent input validation, scoped schemas, immutable observations for runtime roles, transactional conflict handling, cutoff checks, separate attribution review times and HMAC-authenticated backup manifests. The application trusts the migration owner, reviewer and backup operator within their documented roles. |
| SSRF and redirects | Provider destinations are fixed, redirects are rejected, historical paths are formed from validated scoped input and network requests have byte caps and timeouts. Research routes do not fetch live evidence. |
| Resource use | Request and query timeouts, rate and connection caps, byte and row limits. Broad observed requests can exceed the reporting cap and fail closed. Production-scale resource ceilings require profiling. |
| Dependencies | Exact package versions and a lockfile are present. The Cloudflare tooling includes prereleases. The npm advisory check found GHSA-37g9-w4hg-h9qr in the original WebSocket dependency. The lockfile now pins ws 8.23.0 across the affected tooling, and the repeated audit reported zero known vulnerabilities. |
| Expiration | Expired application reads and restores fail closed. Backup and database cleanup require active maintenance execution. Provider PITR, replica and storage lifecycle settings require external validation. Authorized external operators are responsible for copies outside managed storage. |

## Regression coverage prepared

- Expanded fixture cases for duplicate observations, required retention rights, private authorization, conflicting launchpad evidence and post-knowledge evidence.
- Added tests for verified connection options, abandoned SQLite attempts, cross-scope rejection, authenticated backup and corrupted restore rejection, and dual-RPC divergence, disagreement and missing evidence.
- Added a PostgreSQL fixture that creates a private Unix-socket server and covers migration replay, rollback, role denial, historical and knowledge cutoffs, all six product states through the API, backup and isolated restoration.
- Added a local Chromium browser fixture for desktop, tablet and mobile, no external page requests, rendering all six products, cutoff validation and export availability.

## Qualification commands

After founder authorization and once there is a clean consolidated commit, install the locked dependencies and run the exact-commit qualification command. The machine needs Node 22.16–22.x, an unprivileged PostgreSQL toolchain and a sandbox-capable Chromium executable.

```bash
npm ci --ignore-scripts
AM_QUALIFICATION_AUTHORIZED=yes npm run qualify -- <full-commit-sha>
```

Read the exact-commit qualification artifact for the executed test and build results. Hosted CI, provider calls and production operations are outside this scope. Production recovery objectives have no measured values.

## Remaining activation dependencies

- Separate founder approval for any push, hosted Actions, live provider access or deployment.
- CoinGecko terms and credentials for the exact endpoint, competition, access deadline, retention, permitted research, export and redistribution rights. Confirm the terms separately for the second competition. Public commercial activation needs its own approval and service design.
- One Neon database and minimum-privilege role set per competition, verified-TLS Hyperdrive origins with disabled caching, Cloudflare Worker and rate-limit bindings, encrypted backup and restore storage, maintenance schedules and secure secrets.
- Reviewed launchpad attribution source and IDs, provider-independence evidence, protocol-specific pool decoder evidence, and a governed holder index before claiming those observations.
- Measured local and production recovery drills and a provider-managed snapshot expiration review.

## Remaining engineering gaps

- Existing manually migrated PostgreSQL schemas and populated unlabelled SQLite stores require a reviewed adoption procedure before activation. The new migration runner and scope markers fail closed on these cases.
- Broad requests can hit the 5,000-observation research cap. Large-universe pagination or pre-aggregation with the same cutoff semantics remains open.
- Worker binding provisioning and deployed verification and execution at the minimum Node 22.16 remain unverified.
- Observed ledger records are generated on demand. Persistent observed ledger ancestry and external observed export are disabled.

The source paths for the private six-product candidate are connected. The release remains operationally unqualified. Derivatives intelligence was outside this change.

## Proposed consolidated commit message

`feat(rc04.6): consolidate scoped data plane and intelligence engine`

## File inventory

### Modified (40)

- `.env.example`
- `README.md`
- `cloudflare.config.ts`
- `docs/persistence.md`
- `docs/rc04-operations.md`
- `docs/rc04-production-data.md`
- `docs/rc04-recovery.md`
- `edge/worker.mjs`
- `package.json`
- `scripts/qualify.mjs`
- `src/account-http.mjs`
- `src/advanced-cli.mjs`
- `src/collect-cli.mjs`
- `src/collector.mjs`
- `src/demo.mjs`
- `src/hackathon-live.mjs`
- `src/historical-bars.mjs`
- `src/historical-collect-cli.mjs`
- `src/historical-import-cli.mjs`
- `src/intelligence.mjs`
- `src/ledger-cli.mjs`
- `src/market.mjs`
- `src/postgres-history.mjs`
- `src/postgres-import-cli.mjs`
- `src/postgres-read.mjs`
- `src/postgres-research.mjs`
- `src/postgres-write.mjs`
- `src/report-cli.mjs`
- `src/research-api.mjs`
- `src/rpc-corroboration.mjs`
- `src/solana-verify.mjs`
- `src/store.mjs`
- `src/terminal.mjs`
- `terminal/index.html`
- `terminal/terminal.js`
- `test/advanced.test.mjs`
- `test/baseline.test.mjs`
- `test/hackathon-live.test.mjs`
- `test/intelligence.test.mjs`
- `test/release.test.mjs`

### Created (21)

- `docs/rc04-engineering-report.md`
- `package-lock.json`
- `qualification/browser.mjs`
- `qualification/postgres.mjs`
- `scripts/verify-lock.mjs`
- `sql/rc04-consolidation.sql`
- `sql/rc04-roles.sql`
- `src/attribution-cli.mjs`
- `src/data-ops-cli.mjs`
- `src/migrate-postgres.mjs`
- `src/postgres-replay.mjs`
- `src/postgres-runtime.mjs`
- `src/recovery.mjs`
- `src/research-auth.mjs`
- `src/retention.mjs`
- `src/rpc-store.mjs`
- `src/sqlite-research.mjs`
- `src/sqlite-retention.mjs`
- `test/consolidation.test.mjs`
- `test/export-boundary.test.mjs`
- `test/rights-fixture.mjs`
