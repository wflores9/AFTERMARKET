# Collector persistence

The SQLite collector reserves request budget before every provider request, records failed and interrupted requests, and commits pool identity and observations atomically with each successful response. WAL and foreign keys are enabled. Pool snapshots are immutable outside the dedicated retention operation. Discovery pagination and refreshes describe only discovered pools.

For current collector authorization, PostgreSQL replay, maintenance and recovery, see [RC 04.6 data rights and operations](rc04-operations.md), [data plane](rc04-production-data.md) and [recovery and qualification](rc04-recovery.md). Both `npm run ingest` and `npm run collect` invoke the governed SQLite collector.
