# AFTERMARKET
**Beyond the launch.**

Solana-native digital asset intelligence platform for token lifecycle analytics, liquidity durability, holder retention, market benchmarking, and on-chain research. Powered by CoinGecko.

## BASH 00 — foundation
This initial candidate implements read-only Solana pool discovery, validated snapshot capture and deterministic pool-level analytics. It is not a deployed product, investment recommendation, or complete token lifecycle index.

Requires Node.js 22+. No runtime dependencies.

```sh
npm test
# Export CG_API_KEY securely in your shell; optionally CG_API_PLAN=pro.
npm run ingest
```

Ingestion writes a timestamped local JSON snapshot under data/. Never commit keys or raw provider datasets. Verify provider storage/redistribution rights before running collection beyond development or publishing derived data.

See [architecture](docs/architecture.md), [methodology](docs/methodology.md) and [release gates](docs/release-gates.md).

## BASH 01 — persistent collection candidate
See [persistence and operational limitations](docs/persistence.md). Node 22.16+ required. No live collector has been activated.

## BASH 02 — lifecycle research
See [methodology v0.2](docs/lifecycle.md). Run `npm test` locally while hosted CI is unavailable. No live data or public reports authorized.

## Release candidate
Synthetic demo: `npm run demo` then open http://127.0.0.1:4173. Offline qualification: `npm run qualify -- FULL_COMMIT_SHA` (clean checkout, Node 22.16+). See docs/release.md for activation gates and submission narrative. No live production deployment authorized.

## RC 02 — editorial identity and research experience
Product overview: http://127.0.0.1:4173/about. Terminal remains at /. Brand assets and navigation are included; see docs/brand.md and docs/pitch.md. All public deployment gates remain closed.
