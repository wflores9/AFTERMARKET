CREATE TABLE IF NOT EXISTS native_receipt (
  market TEXT NOT NULL CHECK (market IN ('0','1','2')),
  record TEXT NOT NULL,
  observed TEXT NOT NULL,
  known TEXT NOT NULL CHECK (known >= observed),
  digest TEXT NOT NULL CHECK (length(digest) = 64),
  payload TEXT NOT NULL CHECK (length(payload) <= 8192 AND json_valid(payload)
    AND json_extract(payload,'$.scope') IS 'solana-competition'
    AND json_extract(payload,'$.source') IS 'velocity-onchain'
    AND json_extract(payload,'$.version') IS 'derivatives-evidence-v1'
    AND json_extract(payload,'$.finality') IS 'finalized'
    AND json_extract(payload,'$.market') IS market
    AND json_extract(payload,'$.record') IS record
    AND json_extract(payload,'$.observedAt') IS observed
    AND json_extract(payload,'$.knownAt') IS known
    AND json_extract(payload,'$.digest') IS digest),
  PRIMARY KEY (market,record)
) STRICT;
CREATE INDEX IF NOT EXISTS native_receipt_cutoff ON native_receipt(observed,known);
CREATE INDEX IF NOT EXISTS native_receipt_market_cutoff ON native_receipt(market,observed,known);
CREATE INDEX IF NOT EXISTS native_receipt_market_history ON native_receipt(market,observed,record,known);
CREATE TABLE IF NOT EXISTS native_budget (
  id INTEGER PRIMARY KEY CHECK (id=1),
  reserved INTEGER NOT NULL,
  cooldown INTEGER NOT NULL
) STRICT;
