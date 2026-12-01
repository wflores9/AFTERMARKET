BEGIN;
CREATE TABLE IF NOT EXISTS aftermarket.historical_bars (
 pool text NOT NULL, bar_epoch bigint NOT NULL CHECK(bar_epoch>=0 AND bar_epoch%3600=0),
 digest text NOT NULL CHECK(digest ~ '^[a-f0-9]{64}$'),
 payload jsonb NOT NULL CHECK(jsonb_typeof(payload)='object' AND NOT (payload ? 'liquidityUsd')),
 PRIMARY KEY(pool,bar_epoch,digest)
);
COMMIT;
