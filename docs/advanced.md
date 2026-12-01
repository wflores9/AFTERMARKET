# BASH 05 — advanced research and security candidate

## Research
Market Autopsy reports observed peak liquidity, drawdown, gaps, stale samples and consecutive changes, using a descriptive 50% reserve-decline event threshold. No attribution of intent, rug-pull classification, death or actual capital flows. Research Studio filters discovered pools by venue, initial liquidity band, quote mint and age, returning coverage plus deterministic SHA-256 dataset/report identifiers. These hashes are not signatures or third-party attestations. Reproduction requires retained input data and matching methodology/source version. The initial browser interface exposes JSON results, not a polished advanced research experience.

Day 1 correction: permit baseline and endpoint windows to overlap, but require endpoint timestamp strictly later than baseline to compute retention; activity may be reported independently. The prior default window validator rejected Day 1 outright. Tests written; not executed.

Liquidity Lab uses the current Jupiter Swap v2 order endpoint with no taker, wallet, receiver, signing or execution. Amounts are raw atomic units. At most five quotes per invocation, 1.5s request spacing, stop on first failure. Results are point-in-time estimates, not guaranteed fill, actual maximum capacity, or simultaneous depth. Do not convert provider impact fields to percentages without contract qualification. Operator CLI only; no browser endpoint or automated collection. Requires explicit AM_RESEARCH_NETWORK_AUTHORIZED=yes and JUP_API_KEY provided securely. Run npm run advanced -- quote INPUT_MINT OUTPUT_MINT AMOUNT [AMOUNT...]. Actual provider access, quotas, quote expiry semantics and fees require live verification.

Solana verification calls fixed public mainnet RPC getMultipleAccounts with finalized commitment and validates mint accounts and expected pool owner. Run npm run advanced -- verify POOL BASE_MINT QUOTE_MINT EXPECTED_PROGRAM after explicit authorization. Pool-mint binding stays unverified: protocol-specific decoders and independent RPC agreement are mandatory before claiming verified pair identity. No on-chain signing.

## Security
Loopback HTTP server now checks supplied Host against the expected address, adds process-local API and sign-in rate limits, and bounds response size in new external adapters. Existing collectors need independent response-limit and budget testing. Limiter is not distributed and resets on restart. Production WAF, TLS, identity, secret bindings, durable quotas and abuse qualification still pending. No secrets included.

## Production preparation
db/001_market.sql is a proposed PostgreSQL migration; src/postgres-read.mjs provides an injected parameterized query adapter. No database provisioned, migration applied, driver selected or write adapter integrated. Use separate read-only and ingestion database roles; qualify privileges, schema migration, idempotency, transaction semantics, backups and retention policy. The trigger is not an immutable guarantee against privileged administrators.
edge/worker.mjs is an unconfigured, fail-closed Workers static-assets candidate. Use Cloudflare cf CLI for this new project; configure ASSETS with worker-first routing and private preview only after approval. No configuration, binding, custom domain, cloud resource, live API, account or billing activated. Production integration requires a verified database driver/binding and full security/accuracy qualification.

Sources:
- https://developers.jup.ag/docs/api-reference/swap/order
- https://solana.com/developers/docs/rpc/http/getmultipleaccounts
- https://developers.cloudflare.com/workers/static-assets/binding/

16 new tests written, none executed; consolidated regression and browser qualification deferred at founder direction. No manual CI reruns or paid provisioning.
