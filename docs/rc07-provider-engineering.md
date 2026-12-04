# RC 07 provider engineering

## Adapter and evidence status

| Source | Existing supported scope | RC 07 change or open gap |
| --- | --- | --- |
| Drift funding | SOL-PERP, provider-reported funding and mark/oracle TWAP, fixed-point units and receipt identity | Add BTC-PERP and ETH-PERP with explicit market mapping and response identity validation. Oracle TWAP remains distinct from a comparable spot observation. Current finalized liquidation, matched depth and observed OI inputs require documented feeds and approved evidence. |
| Jupiter | Governed Prediction market quotes and provider-reported outcomes. Existing liquidity quote path is read-only. | Market-wide time-series semantics and independently verified settlement are open. Perps custody data requires a pinned account decoder and reviewed units before use as evidence. |
| CoinGecko | Scoped Solana pool discovery/refresh and hourly OHLCV. | Add a bounded historical page walk, a scoped freshness cache, and transactional monthly credit accounting across discovery, refresh and history. |
| Solana RPC | Finalized account checks, slot-bounded corroboration and scoped endpoint adapters. | Account agreement conveys neither provider operational independence nor protocol-specific pool-to-mint binding. A reviewed decoder and authorized comparison endpoints are required for those claims. |

[Drift market indices](https://docs.drift.trade/protocol/trading/margin) · [Existing adapter and provider-rights audit](rc047-engineering-report.md)

## Operations and boundaries

The shared SQLite request ledger charges a credit at reservation, including failed requests. It maintains UTC-month totals independently of subject and receipt pruning. Set `AM_CG_MONTHLY_CREDITS` to an approved ceiling from 1 through 500,000. Its default is 500,000. The existing daily and minimum interval gates still apply. Use one ledger per entitlement. The local month and credit costs must be reconciled with the provider billing cycle and actual charges before commercial use. An existing database may have pruned earlier attempts. During the first month of adoption, lower the ceiling by any credits already used outside the retained ledger before collection.

Set `AM_HISTORICAL_PAGES` from 1 through 10 and `AM_HISTORICAL_CACHE_MS` from 0 through 3,600,000. The CLI defaults to one page and a five-minute cache. Cached results reuse scoped, retained evidence for the exact historical query and preserve its original receiver timestamp. A fresh response stops on rejection and records a bounded cooldown. Resume from the last returned cursor; it advances to the oldest completed retained bar. A short or empty response does not establish provider-wide completeness.

Existing PostgreSQL import remains a separate scoped writer operation with bounded batches and replay checks. Existing recovery and purge entry points remain in effect. The observed workflow preserves provider, endpoint, market identity, fixed-point units where supported, observation and receiver knowledge timestamps, and evidence fingerprints. Reports must identify stale inputs, missing coverage, synthetic fixtures, and provider-reported outcomes. Source agreement requires separate independence evidence before a result can be described as independently verified.

Competition grants cannot authorize commercial processing. Commercial ingestion requires a separate entitlement, dataset scope, reviewed retention and redistribution rights, and founder approval. Keep display attribution and upstream pass-through terms explicit. No provider keys, account configuration or scope activation are required for deterministic fixtures.
