# AFTERMARKET architecture

The terminal uses the same evidence and analysis interfaces across isolated release profiles. Synthetic demonstrations derive from deterministic checked-in fixtures. Market measurements from approved providers require separate collection, storage, review and publication rights.

| Profile | Routes and evidence | Boundaries |
| --- | --- | --- |
| Default disabled | HTTP 503 | Default build. No database, provider or operator credential bindings. |
| Public competition demo | Assets plus fixture-only API for 12 research products | Managed rate limiting, no-store, Worker-first access, no PostgreSQL or research credential bindings. The handler denies a public profile containing private data bindings or contradictory configuration. |
| Private Solana staging | Disabled until authorized, then scoped derivative research | Dedicated Worker, Hyperdrive, Neon database, credentials, access policies and limit namespace. No CoinGecko feeds or complimentary keys. |
| Private CoinGecko staging | Disabled until authorized, then scoped on-chain lifecycle | Separate Worker, Hyperdrive, Neon database, credentials, access policies and limit namespace. |

Local collectors normalize approved responses into typed, scoped evidence, with distinct observed and knowledge timestamps. They store bounded attempts and replay eligible rows to PostgreSQL using the authorized writer identity. PostgreSQL readers enforce the physical dataset marker and query both historical cutoffs. The dislocation engine produces deterministic fixed-point results and references to evidence receipts. No scoring, custody, wallet signing or transaction execution is part of the terminal.

Backup roles read eligible records into authenticated, mode-restricted archives. Restores use a disposable database. Retention maintenance expires PostgreSQL, SQLite and archives independently. Production staging must verify restricted identities and upstream cache isolation. [Existing data plane](rc04-production-data.md) · [Recovery](rc04-recovery.md) · [Staging procedure](rc05b-staging.md)
