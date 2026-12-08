-- RC 09 additive migration: finalized Velocity perp liquidation events.
-- Discovered from the provider feed and decoded from finalized transactions.
CREATE TABLE IF NOT EXISTS liquidation_receipt (
  market TEXT NOT NULL CHECK (market IN ('0','1','2')),
  record TEXT NOT NULL,
  signature TEXT NOT NULL CHECK (substr(record,1,length(signature)+1) = signature || ':'),
  observed TEXT NOT NULL,
  known TEXT NOT NULL CHECK (known >= observed),
  digest TEXT NOT NULL CHECK (length(digest) = 64),
  payload TEXT NOT NULL CHECK (length(payload) <= 4096 AND json_valid(payload)
    AND json_extract(payload,'$.scope') IS 'solana-competition'
    AND json_extract(payload,'$.source') IS 'velocity-liquidation'
    AND json_extract(payload,'$.version') IS 'derivatives-evidence-v1'
    AND json_extract(payload,'$.finality') IS 'finalized'
    AND json_extract(payload,'$.market') IS market
    AND json_extract(payload,'$.record') IS record
    AND json_extract(payload,'$.observedAt') IS observed
    AND json_extract(payload,'$.knownAt') IS known
    AND json_extract(payload,'$.digest') IS digest),
  PRIMARY KEY (market,record)
) STRICT;
CREATE INDEX IF NOT EXISTS liquidation_receipt_signature ON liquidation_receipt(signature);
CREATE INDEX IF NOT EXISTS liquidation_receipt_cutoff ON liquidation_receipt(observed,known);
