# AFTERMARKET

**Beyond the launch.**

A Solana-native research platform for market lifecycle, liquidity resilience, cohort comparisons and evidence provenance.

## RC 04.6

Node.js 22.16 or later in the 22.x series is required. The terminal supports isolated synthetic demonstrations and private observed research. CoinGecko collection, PostgreSQL and Cloudflare activation follow separate authorization and retention gates.

Run the synthetic terminal with `npm run demo` and open http://127.0.0.1:4173. The fixture values represent fictional pools. The product overview is at `/about`.

See the [data plane](docs/rc04-production-data.md), [data rights and operations](docs/rc04-operations.md), [recovery and qualification](docs/rc04-recovery.md), and [release gates](docs/release-gates.md). Consolidated qualification requires founder authorization and a clean exact commit.

## RC 04.7 derivatives infrastructure

The Derivatives evidence section shows synthetic perpetual and prediction-market fixtures in the local demo. See the [RC 04.7 engineering report](docs/rc047-engineering-report.md) for data contracts, provider scope and qualification.

## Competition rehearsal and release assurance

Run `npm ci --ignore-scripts` and `npm run demo` with Node 22.16–22.x. The local demo runs at http://127.0.0.1:4173 and uses synthetic fixtures. [.env.example](.env.example) documents the protected settings for separately approved operations.

- [Solana derivatives submission draft](docs/submissions/solana-derivatives.md)
- [CoinGecko lifecycle submission draft](docs/submissions/coingecko-lifecycle.md)
- [RC 05-A security and acceptance report](docs/rc05a-release-assurance.md)
- [Provider activation and production runbook](docs/rc05a-activation.md)
