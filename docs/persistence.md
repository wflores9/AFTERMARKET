# BASH 01 persistence candidate
Node 22.16+ built-in SQLite is a local qualification adapter, not the final Cloudflare/Neon deployment. No new paid resources are provisioned. A single collector process should be used; cross-process request spacing is transactional but overlapping requests and system clock changes are not yet operationally qualified.

The normalized store retains pool identity, append-only timestamped observations and request attempt records, with transactional budget reservation before network access. Failed and interrupted requests count against the local UTC-day budget. Pending attempts remain distinguishable after a crash. Refreshes select least-recently attempted pools; discovery is capped and not exhaustive. A 429 persists a cooldown; other failures halt the current invocation. No fabricated zero observations. No automatic retry loop. The default 200 requests/day and 3-second spacing are provisional safety settings, not provider entitlements; use lower limits as needed. A database reset also resets local request accounting. A long-running scheduler, durable distributed quota, stale-gap reporting, response size limits, archival/backup and Postgres migration remain release gates.

Run fixture tests without keys: npm test. Only after permission for storage and API access is established, set AM_COLLECTION_AUTHORIZED=yes and CG_API_KEY via a secure shell, then npm run collect. Existing npm run ingest is a legacy development-only snapshot path; do not use for unattended collection. API key never belongs in repository or chat. No automatic collection configured.

Sources: https://docs.coingecko.com/reference/latest-pools-network ; https://docs.coingecko.com/reference/pool-address ; https://nodejs.org/download/release/v22.16.0/docs/api/sqlite.html

Provider-reported Solana addresses are not independently verified on-chain. Solana RPC account/mint qualification, API rights, production storage and historical coverage are pending.
