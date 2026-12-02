# RC 05-B staging and activation

This procedure is prepared for founder review. Use no real binding identifiers or credentials until the relevant activation is authorized.

## Local profiles

From a clean checkout, build using the lockfile and a locally selected profile:

| Profile | Local build input | Worker and limits |
| --- | --- | --- |
| Default | npm run via the qualification pipeline or node node_modules/vite/bin/vite.js build | aftermarket-research, disabled |
| Public | AM_BUILD_PROFILE=public-demo node node_modules/vite/bin/vite.js build | aftermarket-public-demo, synthetic-only, namespace 5101, 60 eligible API requests per 60 seconds per edge-supplied IP key |
| Solana staging | AM_BUILD_PROFILE=solana-staging node node_modules/vite/bin/vite.js build | aftermarket-solana-staging, disabled, private namespace 5102 |
| CoinGecko staging | AM_BUILD_PROFILE=coingecko-staging node node_modules/vite/bin/vite.js build | aftermarket-coingecko-staging, disabled, private namespace 5103 |

Local builds do not provision external resources. The staging builds declare placeholders for Worker research secrets. The optional AM_STAGE_HYPERDRIVE_ID is an approved per-scope resource ID, not a credential. Set it only after the corresponding resource is separately authorized and created. Preserve the compiled compatibility date and nodejs_compat flag used during qualification. Do not share or override bindings between profiles.

## Authorized provisioning sequence

1. Assign separate owners and record the approved evidence scope and retention deadlines. Provision two isolated Neon projects or separate isolated staging databases named aftermarket_sol_staging and aftermarket_cg_staging. For each database, revoke PUBLIC CONNECT and give CONNECT only to its unique operator and service roles. Apply the existing migrations and role setup in that database. Grant read, replay/write, attribution/RPC writer, backup and purge privileges only to the required roles. The Solana reader gets read-only derivative-table access via sql/rc04-derivative-roles.sql.
2. Run ops/neon-staging.sql with psql -X -v ON_ERROR_STOP=1 and expected_scope and read_role supplied for the new target. It is a read-only guard for scope, identity, PUBLIC CONNECT and privileges. Test ordinary reader writes, unrelated scope access and untrusted maintenance calls for denial. Verify backup SELECT covers derivative evidence after upgrades. Never use a production connection for this drill.
3. Create one Hyperdrive per staging database with hostname and CA verified via TLS verify-full and query caching disabled. Place Worker and database region based on authorized staging measurements. Route to distinct private staging hosts behind Access with deny-by-default membership. Supply AM_RETENTION_POLICY and AM_RESEARCH_TOKEN via protected secrets. Provider credentials reside in separately authorized operator environments. [Hyperdrive TLS](https://developers.cloudflare.com/hyperdrive/configuration/tls-ssl-certificates-for-hyperdrive/) · [Hyperdrive caching](https://developers.cloudflare.com/hyperdrive/concepts/query-caching/)
4. Rehearse immutable Worker, namespace, aligned origin and credential binding validation in disabled state. A disabled profile returns 503. The isolated public artifact needs a distinct hostname, Worker-first routing, a WAF request budget and no private bindings. Its home and fixture APIs return 200 with explicit synthetic labeling. Restricted paths return 404; mutations return 405. Rate limits are approximate and local to a Cloudflare location. [Workers rate limiting](https://developers.cloudflare.com/workers/runtime-apis/bindings/rate-limit/)
5. Run backup, isolated restore, purge and expiry drills for each staged database. Schedule daily scoped maintenance to satisfy data rights; alert and pause on failure. Check point-in-time recovery windows, replicas and all encrypted archive generations against deletion rights. Never restore into a source database. Timed drills establish RPO and RTO.
6. Keep staged observed reads disabled until explicitly authorized. Before opening any public traffic, enable redacted logs and alerts for 403/429/5xx, undue latency or scope mismatch. Preserve the previous artifact and config. Roll back by disabling the affected host/Worker, clearing routing and pausing collectors. Revoke credentials if exposure is suspected and keep the other competition profiles isolated.

## Independent RPC rehearsal

This is an operator-only, one-request-per-provider mainnet comparison. Set AM_RESEARCH_NETWORK_AUTHORIZED=yes, AM_SOLANA_RPC_NETWORK=solana-mainnet-beta and AM_DEDICATED_RPC_AUTHORIZED=yes only after authorization. Inject AM_HELIUS_RPC_KEY and AM_ORBITFLARE_LICENSE_KEY through protected environment variables. Set AM_ORBITFLARE_REGION to a documented and licensed region, such as ny. Supply only approved pool/base/quote/program public keys.

```sh
npm run advanced -- corroborate-dedicated POOL BASE_MINT QUOTE_MINT EXPECTED_PROGRAM
```

Helius uses the fixed mainnet RPC HTTPS host with its documented api-key query parameter; never log the full request URL. OrbitFlare uses its allowlisted regional TLS host and documented x-api-key header. The adapter issues one finalized getMultipleAccounts read to each provider, with timeout and no redirects or retries. Outputs redact secrets and report slot lag, disagreement and missing evidence as unverified. The command prints to the local operator and does not store or publish results. Agreement corroborates account metadata only. Operational independence, protocol-specific pool/mint binding and settlement remain unqualified. [Helius account reads](https://www.helius.dev/docs/rpc/guides/getmultipleaccounts) · [OrbitFlare regions](https://orbitflare.com/help/getting-started/orbitflare-endpoints-region-codes) · [OrbitFlare authentication](https://orbitflare.com/help/keys-access/which-orbitflare-api-key) · [Solana RPC contract](https://solana.com/developers/docs/rpc/http/getmultipleaccounts)

[Provider activation and incident runbook](rc05a-activation.md)
