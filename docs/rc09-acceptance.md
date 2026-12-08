# RC 09 engineering acceptance record

Branch `feat/rc09-funding-ci`. Qualified funding candidate `76119a85bd6ffac3185de50134b38109b8d65c90`. Parent of this package: `bf0c7e725878b322668279a4dddb22ed543a7e50`.

Previously qualified in RC 09 and not repeated here: Node, PostgreSQL and workerd runtimes; restricted network enforcement; genuine SOL, BTC and ETH perpetuals collection; exact funding calculations; 12 genuine hosted receipt digests; receipt persistence, deduplication and recovery; a limited single-transaction liquidation audit.

## 1. Sandbox-capable browser environment — locally qualified

- Cause of the earlier failure: Chromium refuses its sandbox as root, and the container wrapper `/usr/bin/google-chrome` adds `--no-sandbox` for root. That route is a sandbox bypass and is not used.
- Method: run the acceptance as the unprivileged `claude` account (uid 999), with a private `mktemp` home and TMPDIR, against Playwright 1.56.1 browser builds installed container-locally in `/opt/am-pw` (chromium 1194, chromium-headless-shell 1194, firefox 1495, webkit 2215).
- Verification: with `DEBUG=pw:browser`, the Chromium launch line contains no `--no-sandbox` or `--disable-setuid-sandbox` flag. `chromiumSandbox: true` remains in the script.

Reproduce from a clean checkout:

```sh
PLAYWRIGHT_BROWSERS_PATH=/opt/am-pw node node_modules/playwright-core/cli.js install chromium chromium-headless-shell firefox webkit
chmod -R a+rX /opt/am-pw
S=$(runuser -u claude -- mktemp -d)
runuser -u claude -- env HOME=$S TMPDIR=$S PLAYWRIGHT_BROWSERS_PATH=/opt/am-pw node qualification/rc09-protected-browser.mjs
```

## 2. GitHub Actions registration and permission failures — diagnosed; needs founder action

Evidence, read through the GitHub REST API on December 8, 2026:

- All 65 workflow runs ever recorded ended in `startup_failure` with zero jobs. They are all on `feat/baseline` and all fall between December 1 17:15 and 19:30 UTC.
- No run has been created since December 1 on any branch. That includes pushes to `main`, whose `ci.yml` has a matching push trigger.
- Commit `bf0c7e7` has check suites from four other GitHub Apps and none from `github-actions`.
- `rc09-funding-browser.yml` was never registered as a workflow. Only `ci.yml` (id 443470555) is registered.
- The repository Actions-permissions endpoint is not readable from this environment.

Conclusion: the workflow file is not at fault. GitHub never starts a job for this account. `startup_failure` with zero jobs, followed by no runs at all, matches an account-level block: an Actions billing or spending-limit failure (reported by the founder in earlier records), followed by Actions being disabled or locked for the repository.

Founder actions:

1. Resolve billing or the spending limit under GitHub Settings → Billing.
2. Confirm that Actions is enabled under the repository's Settings → Actions → General.
3. Push `feat/rc09-funding-ci` again so the push trigger registers the workflow. `workflow_dispatch` works only once the file exists on the default branch.

## 3. Authenticated desktop and mobile acceptance — locally qualified

`qualification/rc09-protected-browser.mjs` now runs the mandatory engines (Chromium, Firefox and WebKit) at 1440×900 and 390×844. Firefox has no `isMobile` emulation, so its mobile pass uses the mobile viewport with touch only.

Each pass checks:

- Access-JWT rejection before authentication.
- Owner unlock with the private token.
- `/api/derivatives` returns 200 in observed mode.
- The owner-unlocked state is shown.
- No horizontal overflow.

Result: 6 of 6 passed, with no skips. `npm test` passed 203 of 203. The CI workflow now installs all three engines with their system dependencies.

## Hosted collection verification (read-only, December 8, 2026 04:01 UTC)

Access was through the Cloudflare MCP connector on account AFTERMARKET. The connector can list Workers, read Worker source and query D1. It has no tool to upload versions, deploy, roll back or read secret names.

**Workers present:**
- `research`, `research-data` and `terminal`: preserved.
- `aftermarket-jupiter-qualification`, created 2026-12-07: predates this package.
- `aftermarket-access-probe`, created 2026-12-03: predates this package.

**D1 `aftermarket-competition-replay` (`f86abc6c-aaf2-42e6-b99a-16f8ea2b1c62`):**
- 122 `native_receipt` rows: SOL 44, BTC 39, ETH 39.
- Observed from 2026-12-05T04:08:43Z to 2026-12-08T04:00:37Z, across 45 slots up to 478849075.
- All 122 are `velocity-onchain` and finalized. Each stored digest equals its payload digest, and no row has a digest conflict.
- None carries a liquidation metric.

**Independent check of the latest batch (slot 478849075):**
- Recomputing with `src/derivatives.mjs` `evidence()` reproduces both digests for all three markets:
  - SOL `5a02b13c…bf74`
  - BTC `dd0718f9…281f`
  - ETH `699877b2…731a`
- Public Solana RPC `getBlockTime(478849075)` returns 1796702437, which is 2026-12-08T04:00:37Z and equals `observedAt`.
- Finalized `getMultipleAccounts` shows all three market accounts owned by `vELoC1audYbSYVRXn1vPaV8Axoa9oU6BYmNGZZBDZ1P`, each 1560 bytes.

**Deployed `research-data` source** already contains the protocol-funding receipt fields (`protocolFunding`, `fundingAt`). It contains no Jupiter collection and no liquidation collection.

## 5. Hosted Jupiter SOL spot collection — implemented and locally qualified; not deployed

**Design.**
- `research-data` reuses the existing `JUP_API_KEY` secret through the reviewed `collectComparableSpot` path:
  - one Jupiter Price v3 request;
  - block time confirmed by two public RPC endpoints, which must agree;
  - recorded as `finality: unverified`.
- Spot runs only after a native batch has been admitted, persisted and read back in the same scheduled invocation. It shares that run's D1 reservation, so the provider budget is unchanged.
- A spot failure is logged as `spot-collection` and never discards native receipts.
- It is gated by:
  - `AM_JUP_SPOT_NETWORK_AUTHORIZED`
  - `AM_RESEARCH_NETWORK_AUTHORIZED`
  - `AM_SOLANA_RPC_NETWORK=solana-mainnet-beta`
  - `AM_JUP_SPOT_DATA_APPROVAL`
  - `JUP_API_KEY`

**Storage.**
- Receipts go into a new `spot_receipt` table in the existing D1 database (`sql/rc09-spot-d1.sql`, SHA-256 `bb25f153…0393`).
- The finalized-only `native_receipt` constraint is untouched.
- The migration is additive. The current production version never reads the new table, so rolling back to `da09590d` needs no schema change.
- Reads keep their own per-source cap of 16, so spot samples never displace native samples.
- Spot never enters basis without an aligned mark.

**Deployment order (mandatory).**
1. Apply `sql/rc09-spot-d1.sql`.
2. Deploy the new version.

The new read path fails closed with a 503 until the table exists (scenario 5 below).

**Qualification.**

`node scripts/qualify-spot-collection.mjs` exercises the built bundle under workerd/Miniflare with a real D1 SQLite. It passed 5 of 5 scenarios:

1. Healthy run: 3 native receipts plus 1 spot receipt persisted and read back. The spot is exact (`131123456789`, scale 9) and served as unverified.
2. Jupiter returns HTTP 500: native receipts are kept and the spot failure is logged.
3. The two RPC block times disagree: spot is marked unavailable and nothing is stored.
4. Spot disabled: no Jupiter or public RPC contact.
5. Migration not applied: reads fail closed.

Across all scenarios:
- The Jupiter key is sent only to `api.jup.ag`.
- Neither credential appears in any log or response.
- Exactly three Helius requests are made per run.

The fixtures are deterministic local values that prove runtime behaviour. They are not market observations.

**Browser.** `qualification/rc09-protected-browser.mjs` adds a second phase:
- the three genuine hosted receipts from slot 478849075 (`qualification/rc09-hosted-receipts.json`);
- one labelled spot fixture that exercises the new provider-reported spot card.

Result: 12 of 12 passed (Chromium, Firefox and WebKit × desktop and mobile × empty and hosted).

**Candidate build fingerprints** (`scripts/build-observed-worker.mjs`):
- `data.mjs` `2f4a1539…d23c`
- `worker.mjs` `e549d10e…0910`
- `assets/terminal.js` `f955f222…27da`

## 6. Hosted liquidation collection — implemented and locally qualified; not deployed

**Discovery.**
- Source: the credential-free Velocity Data API `GET /stats/liquidations` (newest first, last 31 days).
- On December 8 it returned 266 records in total: 142 perp liquidations across markets 0–3, 112 spot liquidations and 12 spot bankruptcies.
- Provider records are candidates only. Records outside markets 0–2, non-perp records and malformed records are filtered or rejected before any RPC request.

**Verification.**
- Each candidate's finalized transaction is read from `api.mainnet-beta.solana.com` and from `solana-rpc.publicnode.com`.
- The two destinations must yield identical decoded event sets.
- The decoded event must match the provider claim exactly: market, liquidation ID, timestamp and absolute quote amount.
- The shorter-retention destination kept transactions back to slot 478299501, about 32 hours. Discovery therefore only considers candidates under 24 hours old.
- At most 4 candidates are verified per run.
- Each run makes 1 discovery request plus at most 8 `getTransaction` requests. There are no Helius requests, and the run is admitted by the existing 30-minute D1 reservation.

**Decoder compatibility.** The pinned layout (`velocity-sdk@0.27.0/idl-2.169.0`) decoded live finalized transactions for SOL, BTC and ETH, matching the provider on market, liquidation ID, timestamp, quote amount, base amount and oracle price. This was checked on 5 transactions and is recorded in unit tests for 3.

**Amount normalization.**
- Across all 142 provider perp records, |quote| = floor(|base| × oracle / 10⁹) exactly, with base and quote of opposite sign.
- The decoder now enforces that identity on chain data and fails closed (`quote-oracle-mismatch`) otherwise.
- The persisted metric is therefore the USD notional at the on-chain oracle price, scale 6, unit `USD`.

**Provenance and deduplication.**
- New evidence source `velocity-liquidation`, always `finalized`.
- Record: `<signature>:<event SHA-256>`. Reference: the record followed by `:<protocol liquidation id>`.
- Rows are stored in the additive `liquidation_receipt` table (`sql/rc09-liquidation-d1.sql`, SHA-256 `4a2ced18…b89a`), with a signature index.
- Signatures that are already stored are skipped before any RPC request.
- A re-decoded event with a different digest triggers the existing NULL-digest conflict rule.
- The CHECK constraint uses an exact prefix comparison, because D1 rejected the equivalent GLOB pattern as too complex. Local SQLite accepts it, so only workerd testing exposed the problem.

**Qualification.**

`node scripts/qualify-liquidation-collection.mjs` exercises the built bundle under workerd with D1, replaying genuine recorded responses (`qualification/rc09-liquidation-recorded`, captured 2026-12-08T04:32Z). It passed 8 of 8 scenarios:

1. Incremental run 1: BTC and ETH verified and stored.
2. Incremental run 2: SOL verified and stored.
3. Deduplicated run: nothing re-requested. The read path reports the SOL sample notional as `104.479279` USD, verification `observed`.
4. Altered provider claim: rejected.
5. Destinations disagree on transaction logs: rejected.
6. Second destination missing the transaction: marked unavailable.
7. Discovery outage: native receipts kept.
8. Disabled: no requests.

In every run the native batch kept exactly three Helius requests.

**Unit tests.** `test/velocity-liquidations.test.mjs` adds 3 tests: decoder against the recorded claims, tampered quote leg, and evidence validator. `npm test` passed 206 of 206.

**Browser.** The hosted phase now also serves the three verified liquidation receipts. It passed 12 of 12 on sandboxed Chromium, Firefox and WebKit, desktop and mobile. The browser clock is pinned to the data clock, because an earlier pass had depended on what time it ran.

**Limitations.**
- In this replay the second destination returns the same recorded bytes. Live agreement between the two destinations is a hosted acceptance check.
- No perp liquidation occurred in the 24 hours before measurement (provider 24-hour count: 0).
- Coverage is bounded by the provider feed. Liquidations the provider omits are not discovered.

**Usage rights.** Founder decision required. See [rc09-deployment.md](rc09-deployment.md#usage-rights-decision-required-before-enabling-liquidation-discovery).

**Updated candidate build fingerprints:**
- `data.mjs` `aca6aa7a…ffbc`
- `worker.mjs` `e549d10e…0910`
- `assets/terminal.js` `f264938e…a16c`

## 4 and 7. Hosted deployment, verification and rollback — prepared; blocked on deployment access

Runbook: [rc09-deployment.md](rc09-deployment.md). Authenticated hosted acceptance: `qualification/rc09-hosted-acceptance.mjs`. It reuses the owner's existing Access session and research token, and creates no credential.

These items need authenticated Cloudflare API access to:

- read the deployed `research`, `research-data` and `terminal` versions and the secret names (values are never read);
- upload a candidate version;
- run the hosted checks;
- keep `research-data` version `da09590d-46cd-480a-8650-52f2c01a48ca` as the rollback target.

The connector above cannot upload, deploy or read secret names, and this environment has no Cloudflare API token. Following the restriction on new credentials, the founder's existing Cloudflare API token must be supplied through the environment's network-secret form for `api.cloudflare.com`. It is never pasted into chat or committed.

Jupiter has not been wired into the hosted collector (`edge/observed/data.mjs`). That integration depends on the exact secret name bound on `research-data`, which can be confirmed only through that API access. Nothing was deployed, and no hosted result is claimed.

## Final execution — December 8, 2026, 11:30 UTC

- `feat/rc09-funding-ci` was fast-forwarded to `4e386f4`. The remote tree `256b9cd3…423a` matches the local tree.
- **Production D1 migrations applied** to `aftermarket-competition-replay`: `spot_receipt` and `liquidation_receipt`, with their indexes. Afterwards:
  - `native_receipt` is intact: 161 rows, 0 conflicts;
  - both new tables are empty;
  - the live `research-data` version is unaffected and still collecting (newest batch 11:00:37Z).
- **Hosted data verification, read-only:** the newest batch (slot 478967142) reproduces all three digests locally. Public RPC block time is 2026-12-08T11:00:37Z, equal to `observedAt`.
- **Access enforcement:** unauthenticated `/` and `/api/derivatives` on the research origin return 302 to Cloudflare Access.
- **Not deployed.** The connected Cloudflare MCP cannot upload or deploy versions, and the request for the existing API token was declined. `research-data` stays at the production version (expected `da09590d-46cd-480a-8650-52f2c01a48ca`), and `research` is unchanged. No rollback was needed.

## Production deployment — December 8, 2026, ~12:55 UTC

This used the Cloudflare API connection (`search` and `execute` tools). The account's Workers Scripts write permission covered version upload and deployment, so no new credential was requested.

**Deployed.** `research-data`:

| | Version | Deployment |
| --- | --- | --- |
| New | `80eb517d-c078-4419-8e73-12a97dfabf26` (#11) | `99854357-49a3-4938-992a-5be3fb4590fc`, 100 % |
| Rollback target | `da09590d-46cd-480a-8650-52f2c01a48ca` | |

The new version is built from a clean checkout at `4e386f4d3108cd7087eb3acd237673229483cea4`.

- Module `data.mjs`: 48,155 bytes, sha256 `aca6aa7a117618ce9964bd511d5c2e5be1b6f429fd3fdbbc8b5a77bdd407ffbc`. The hash was re-verified inside the upload call.
- Bindings: every plain-text and D1 binding was copied from the live settings, and the secrets were inherited (`keep_bindings: secret_text`).
- Added only the Jupiter spot gates: `AM_RESEARCH_NETWORK_AUTHORIZED`, `AM_SOLANA_RPC_NETWORK=solana-mainnet-beta`, `AM_JUP_SPOT_NETWORK_AUTHORIZED` and `AM_JUP_SPOT_DATA_APPROVAL` (private technical qualification only, subject to Jupiter API terms).
- **Liquidation collection remains disabled.** `AM_VELOCITY_LIQUIDATION_AUTHORIZED` and `AM_VELOCITY_LIQUIDATION_DATA_APPROVAL` are not bound.
- Unchanged:
  - cron `*/30 * * * *`;
  - compatibility `2026-11-26` + `nodejs_compat`;
  - persisted observability logs;
  - no workers.dev route (404).

**Not redeployed.**
- `research` stays at `dbcecac7-2463-413b-a4ec-f8b64594e60b`. Its live lineage, with Access-JWT auth and `/api/coverage`, differs from the repository worker. Its service-binding calls (`/api/derivatives`, `/api/derivatives/history`) match the new data worker.
- `terminal` is unchanged. No Worker was created or deleted.

**D1 migrations.** Verified, not repeated. `spot_receipt` and `liquidation_receipt` are present with the reviewed constraints.

**Hosted verification, version `80eb517d`:**

| Tick (UTC) | Native collection | Spot collection | Liquidation |
| --- | --- | --- | --- |
| 13:00 | verified, slot 479000866, inserted 3, replayed 0 | `unavailable` at `jupiter-request` | not run (gated off) |
| 13:30 | verified, slot 479009336, inserted 3, replayed 0 | `unavailable` at `jupiter-request` | not run (gated off) |

- **Digests.** All six receipts recompute locally with `evidence()`; digest and receipt digest are both reproduced.
- **Row counts.** `native_receipt` holds 176 rows; `spot_receipt` and `liquidation_receipt` hold 0.
- **Access.** Unauthenticated `/`, `/api/derivatives` and `/api/coverage` on the research origin return 302 to Cloudflare Access.
- **Spot, fail-closed.** The collector logs `unavailable` without its reason.
  - A sandbox probe at 13:34Z showed Jupiter Price v3 (`blockId` 479010333) agreeing with both public RPC destinations on block time. The price was 6 s old.
  - The hosted failure is therefore environment-specific. The suspected cause, unconfirmed, is either public-RPC throttling of Worker egress or the keyed `api.jup.ag` response.
  - No spot receipt was written, and none is claimed.
- **Rollback.** Not required, because native collection, the mandatory path, passed on every tick. The rollback is one deployment call with `da09590d` at 100 %.

**Authenticated desktop and mobile acceptance.** Not executed.
- The research origin accepts only a Cloudflare Access JWT for the owner identity. No owner Access session is available in this environment, and creating an Access service token would be a new credential.
- **Founder action:** run `qualification/rc09-hosted-acceptance.mjs` with the owner's Access session. The live UI has no research-token field, so leave `AM_RESEARCH_TOKEN_VALUE` empty or skip that step.
- The local qualification of the same candidate stands: 12/12 on Chromium, Firefox and WebKit, desktop and mobile, against genuine hosted receipts.

**Remaining limitations:**
- The retention approval expires 2026-12-08T21:00Z. After that, collection stops by design. Extending it is a founder decision.
- Spot collection is unavailable on hosted Workers. Diagnosis needs the reason added to the spot log line, which is a small change outside this package.
- Liquidation collection is disabled pending the data usage rights decision.
- The live `research` lineage diverges from the repository. The spot card and liquidation UI from `terminal.js` are not in the live assets.
- Pre-existing Workers `aftermarket-jupiter-qualification` and `aftermarket-access-probe` were left in place.
