# Architecture and product boundaries
Solana mainnet first. CoinGecko provides market observations; finalized Solana RPC will independently verify token/pool identities where supported. No signing, trading, custody or token issuance. No shared WARD code, services or secrets.

## Target
- Cloudflare Workers and a TypeScript web terminal; PostgreSQL/Neon for normalized observations, R2 for authorized archives.
- Append-only collection with source, observation time, dataset coverage and methodology version. Unique key network/pool/observation time; persist rejection and ingestion failures.
- New-pools endpoint is discovery only, not a complete universe. Implement pagination, persistent tracked-pool refresh, request budget, rate limit/backoff and gap detection before production.
- Cohorts match observed pool age, quote asset, DEX and initial liquidity. A pool creation date is not a token launch date. Distinguish pools from mints and never count multiple pools as independent projects.
- Wallet retention requires owner-level historical indexing, not top token accounts. Jupiter quote-based exit capacity must disclose route, size, slippage, time and quote expiry.
- Free public beta; later server-side entitlements and commercial billing. No paywall or payments activated in the initial candidate.

## Sources
- https://docs.coingecko.com/reference/latest-pools-network
- https://docs.coingecko.com/reference/pool-ohlcv-contract-address
- https://solana.com/developers/docs/rpc/http/gettokenlargestaccounts

Current implementation uses dependency-free Node.js to qualify data parsing and metrics before adopting application framework dependencies.
