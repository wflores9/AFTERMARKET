# AFTERMARKET

**Beyond the launch.**

AFTERMARKET is a Solana research terminal for examining how pools age and how markets diverge. Every research view makes its evidence, time cutoffs, and missing inputs visible.

## Run the competition demonstration

Requires Node.js 22.16 or later within 22.x and npm. From the repository root:

```sh
npm ci --ignore-scripts --no-audit --no-fund --fetch-retries=0 --cache /tmp/aftermarket-npm
npm run demo
```

Open [the local terminal](http://127.0.0.1:4173). The demonstration is synthetic and requires no provider keys, databases, wallets, or external services. All fixture values are fictional.

- **Lifecycle and launchpad research.** Select **Explore example pool**, then run Intelligence Observatory. The six products are Market Fingerprint, Lifecycle Observatory, Liquidity Resilience, Comparable Markets, Launchpad Intelligence, and Research Ledger.
- **Derivatives and market dislocation.** Select **Derivatives**, then **Read derivatives**. The six products are Funding Intelligence, Basis Monitor, Liquidation Intelligence, Probability Intelligence, Market Depth, and Stress Lab.

## How the data is used

- **CoinGecko and Solana.** In the separately authorized Long Tail scope, CoinGecko on-chain data supplies Solana pool discovery, reserve liquidity and sampled trade activity. Historical OHLCV has a separate evidence contract. Solana network, pool and mint identity anchor the research. Launchpad attribution requires its own reviewed evidence. Observed CoinGecko views carry linked attribution. [CoinGecko API](https://www.coingecko.com/en/api)
- **Solana derivatives.** Approved Drift funding records and Jupiter Prediction quotes can be replayed in a separate scope. Live aligned basis, open interest, liquidation coverage, depth and independent settlement remain gated by qualified inputs. Complimentary Long Tail observations and credentials never enter this scope. [Derivatives methodology](docs/rc048-acceptance.md)

## Architecture, qualification, and submission packages

- [Competition release preparation](docs/competition-release.md)
- [Architecture and public-demo boundaries](docs/rc05b-architecture.md)
- [Staging and activation runbook](docs/rc05b-staging.md)
- [Publication and licensing review](docs/rc05b-publication.md)
- [Solana Derivatives Intelligence](docs/submissions/solana-derivatives.md)
- [CoinGecko Lifecycle Intelligence](docs/submissions/coingecko-lifecycle.md)
- [Security review](docs/rc05a-release-assurance.md)

For authorized local qualification, install Linux PostgreSQL tools and sandbox-capable Chromium, use a clean checkout, then run `AM_QUALIFICATION_AUTHORIZED=yes npm run qualify -- FULL_COMMIT_SHA`. Screenshots and evidence are written under `data/qualification`. The pipeline uses local fixtures. The checked-in [.env.example](.env.example) identifies settings used only by separately approved operations.
