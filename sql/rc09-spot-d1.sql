-- RC 09 additive migration: provider-reported Jupiter SOL spot receipts.
-- Separate from native_receipt so the finalized-only constraint there stays intact.
CREATE TABLE IF NOT EXISTS spot_receipt (
  market TEXT NOT NULL CHECK (market = '0'),
  record TEXT NOT NULL CHECK (record GLOB 'spot:[1-9]*'),
  observed TEXT NOT NULL,
  known TEXT NOT NULL CHECK (known >= observed),
  digest TEXT NOT NULL CHECK (length(digest) = 64),
  payload TEXT NOT NULL CHECK (length(payload) <= 4096 AND json_valid(payload)
    AND json_extract(payload,'$.scope') IS 'solana-competition'
    AND json_extract(payload,'$.source') IS 'jupiter-spot'
    AND json_extract(payload,'$.version') IS 'derivatives-evidence-v1'
    AND json_extract(payload,'$.finality') IS 'unverified'
    AND json_extract(payload,'$.market') IS market
    AND json_extract(payload,'$.record') IS record
    AND json_extract(payload,'$.observedAt') IS observed
    AND json_extract(payload,'$.knownAt') IS known
    AND json_extract(payload,'$.digest') IS digest),
  PRIMARY KEY (market,record)
) STRICT;
CREATE INDEX IF NOT EXISTS spot_receipt_cutoff ON spot_receipt(observed,known);
