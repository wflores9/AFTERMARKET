# RC 06-K Cloudflare-native observed research

This profile is isolated from the terminal Worker and the qualified Node/SQLite runtime. No checked-in deployment configuration can provision it. The local build uses the currently locked Rolldown and Miniflare tools. Use Node 22 from a clean candidate checkout:

```sh
node scripts/build-observed-worker.mjs /private/new-artifact-directory
node scripts/qualify-observed-worker.mjs /private/qualified-receipts-report.json /private/new-qualification-directory
```

The first command produces two source-map-free Worker modules, eight allowlisted static files, a D1 schema, and a SHA-256 manifest. Local D1 state, receipts, report backups and qualification screenshots stay outside the upload inventory and Git. The rehearsal uses a signed fixture Access assertion, a private workerd instance, and local D1 storage. The receipt bundle retains both digests, existing timestamps and UTC slots. A production import requires a founder-approved private import from the verified logical backup into the new schema, followed by exact digest and record-count readback. Keep the replay application disabled if evidence differs.

## Bindings and routing

| Role | Candidate profile |
| --- | --- |
| Owner-facing Worker | Name `research`. Sole permitted origin `https://research.blockchain-d7e.workers.dev`. Node compatibility, Worker-first static assets, `RESEARCH_DATA` service binding to `research-data`, and `RESEARCH_LIMIT` at 60 per 60 seconds. Set `AM_RESEARCH_ENABLED` only after the route and Access are qualified. Bind the approved `ACCESS_TEAM_HOST`, `ACCESS_AUD`, and encrypted `ACCESS_OWNER_EMAIL`. Disable preview URLs. |
| Private data Worker | Name `research-data`. Disable workers.dev and preview URLs and configure no external routes. Node compatibility with a dedicated Solana-competition `EVIDENCE` D1 binding. Set only the approved scope, research enablement and retention policy for replay. Only internal GET research calls are accepted. |
| Collector | Keep Cron disabled for replay. A later authorized collection profile adds `AM_VELOCITY_MARKET`, derivative network and storage flags, `AM_VELOCITY_ONCHAIN_AUTHORIZED` and `AM_HELIUS_RPC_KEY` as a secret on the data Worker only. Authorize the storage policy explicitly. The central D1 reservation allows one three-request fixed-host Helius attempt per 30 minutes, including failures, and applies provider cooldowns. |

Both Workers must be separate from the existing protected terminal script. Use an owner-only Access application for the exact hostname and verify the configured team, audience and owner without exposing the assertion or email in evidence. Preserve account-wide Access. The Worker checks origin, JWT signature, issuer, audience, user, timestamp and type before it reads assets or dispatches API calls. Each derivatives read uses this verified owner identity. The replay UI loads SOL as soon as the account endpoint confirms owner research access. Disable worker preview URLs on both Workers. Review binding and asset routing ahead of any upload and verify signed-out, owner and authorized non-owner sessions before competition use. Test both the Cloudflare Access policy and the Worker’s owner assertion check without changing membership. Refuse requests on alternate hosts, unauthorized paths or methods, and retain the application asset allowlist.

D1 import, read and history windows use the approved retention policy and both cutoffs. The replay API never hydrates synthetic inputs or requests external provider data. Plan D1 cleanup and the provider's recovery window together. Rows are filtered at read time, expired rights fail closed, and scheduled collection deletes rows outside the approved lookback. Replay without Cron requires a separately managed expiry and deletion procedure. A physical restore must preserve the digest checks and retention policy.

## Approval, rollback and recording

Founder authorization is required for D1 provisioning, the deployment of both candidates, changing workers.dev routing, configuring the hostname Access application, and any external recording use. Confirm the actual Workers plan, make a small hosted CPU and memory canary on the approved profile, and verify D1 backup and restore. Keep collection off during the first replay acceptance. If a gate fails, disable candidate workers.dev and preview URLs, stop that candidate's schedule, disable research on both workers and retain Access. Preserve the original terminal and its deployment. Keep private backups only under approved retention and restore from the exact logical receipt backup.

Record after owner verification. Open SOL-PERP Funding Intelligence, show the funding timestamp and finalized receipt, then open Market Depth and the two SOL observations. Switch to BTC-PERP and ETH-PERP and show their qualified fields. Reopen SOL and move the observation cutoff and then the knowledge cutoff. Finish in Basis Monitor with unavailable evidence visible. Explain that this is point-in-time observed replay, with collector, wallet and unsupported views gated separately. Keep login, service configuration, keys and raw file paths off-screen. The earlier private rehearsal can be reviewed separately while hosted release approval is pending.

## Capacity and provider boundary

One opportunity every 30 minutes yields up to 48 collection attempts and 144 Helius requests per day. The inclusive seven-day scan hard-caps returned receipts at 337. This is about 2.64 MiB at the schema's maximum payload length before storage overhead. Cloudflare publishes 100,000 daily Free Worker requests, 10 ms CPU per Free invocation, 128 MiB isolate memory, 5 million D1 rows read and 100,000 rows written per day, and 500 MB per Free D1 database. These limits describe the plan. Local workerd process CPU, wall time and RSS are engineering measurements, not Cloudflare isolate billing or limit enforcement. Confirm actual account capacity and canary CPU before authorizing Cron. [Workers limits](https://developers.cloudflare.com/workers/platform/limits/) · [D1 pricing](https://developers.cloudflare.com/d1/platform/pricing/) · [D1 limits](https://developers.cloudflare.com/d1/platform/limits/)

Keep the collector runtime isolated. Workerd uses manual redirects for Access keys and RPC fetches. A redirect, failed provider response or unexpected origin is rejected, and no credential is forwarded.
