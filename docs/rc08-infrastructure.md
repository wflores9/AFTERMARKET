# RC 08 infrastructure and recovery

## Deployment boundaries

| Environment | Isolation and release posture |
| --- | --- |
| Development | Use disposable local PostgreSQL and deterministic fixtures. No credentials, provider traffic or remote builds. |
| Competition | Separate the Solana and CoinGecko databases, identities, private data directories, backup roots, credentials and provider grants. Leave collectors disabled until the exact source and entitlement are authorized. Preserve the protected RC 06 synthetic Worker separately. |
| Commercial | Reserve a separate project, identities, data root and backups. No commercial dataset scope or live enrollment is enabled by this tree. Approve licensing and an isolated schema/scope before using commercial credentials. Never use competition data or recovery sets for commercial operations. |

Use direct verified-TLS endpoints for migrations, backup and recovery. Readers and writers use distinct non-inheriting roles with no memberships. Keep maintenance and backup identities separate. Before activation, revoke database CONNECT and TEMPORARY from PUBLIC, disable schema creation by runtime roles, validate role grants with the read-only production audit, and test wrong-database rejection. That audit is a deny-oriented check. Verify required reader/writer grants separately with the existing scoped role scripts. Apply checksummed migrations with the dedicated migration identity. Reader, history import and derivative writes have transaction-local lock limits. Migrations cap lock and statement time. Cloudflare Hyperdrive requires separate upstream certificate, restricted route and identity verification before use.

## Runtime operations and cost limits

Precreate one private data directory per collector identity/scope and keep provider credentials in protected service configuration. The service definitions apply a per-directory flock, execution timeout, 512 MiB memory limit, one CPU quota, 64 tasks and 128 file descriptors. The capacity preflight rejects unsafe file types, a database plus local journals at or above 256 MiB, or filesystem headroom below 512 MiB by default. These thresholds are admission controls, not an on-disk quota. Use a host filesystem quota for a hard bound after approval. Existing daily/monthly budgets and shared provider cooldown still apply. Timers skip missed runs and are installed only after explicit activation.

Health collection is read-only and has no external network. Configure a scope-only environment file and use the same working directory as the corresponding collector. A nonzero service result alerts on provider cooldown, missing/stale receipts, or 80% of the configured CoinGecko monthly budget. Route service failures through the existing approved monitor when one is available. The template does not send external alerts. Neither health scheduling nor timers are active in this package.

No paid resources were provisioned. Actual future costs depend on plan, successful collection volume, storage, backup retention and egress. Before paid activation, document the provider plan and spend cap, storage/egress headroom, PostgreSQL compute cap, suspend behavior, and authorized alert recipients. Keep the collectors disabled if a cap or provider quota cannot be enforced. No dollar estimate is presented as a quote.

## Backup, continuity and recovery

Use the existing signed backup and isolated restore workflows and attach the validated database scope. Preserve the retained SQLite evidence and credit ledger plus PostgreSQL backups in private storage bound to that scope. Protect signing keys separately from archives. Set retention and expiry to the shortest approved provider rights. Do not extend deleted data by copying it into another scope. Restore first to a disposable isolated database and verify the manifest, schema checksums, scope, evidence counts, cutoffs and role access before promoting any recovery. Run replay in bounded batches from the last verified high-water mark and inspect provider credit usage before resuming. Leave collection stopped if scope, checksum, budget or rights disagree. On database failure, pause collection when the local durable queue reaches its capacity threshold. The separately deployed synthetic terminal remains available independently of commercial data infrastructure. Production RPO/RTO require a timed environment-specific drill and acceptance.

## Remaining market evidence

SOL is the sole mapped asset for comparable spot, using the official SPL Token Program native mint. BTC and ETH wrappers need approved identities and liquidity review. The Jupiter spot receipt persists under the existing Solana derivative scope with cutoffs and recovery. Basis uses the provider-reported Drift DLOB mark only when within the resting spread and an eligible USD SOL spot within the alignment window. Both inputs remain provider-reported. Drift liquidation decoding pins event layout revision `13e8e9b8d614f3b62e3a65a8c372c819e6529aeb`; run `node src/drift-liquidation-cli.mjs` with one base64 event on stdin. Decoded protocol-quote notional is unverified. Finalized transaction attribution, IDL-to-deployed-program verification, quote conversion, coverage and observed liquidation ingestion remain release gates.

[Solana native mint](https://solana.com/developers/docs/tokens/basics/sync-native) · [Pinned protocol event layout](https://github.com/velocity-exchange/protocol-v2/blob/13e8e9b8d614f3b62e3a65a8c372c819e6529aeb/programs/drift/src/state/events.rs) · [Recovery procedures](rc04-recovery.md)
