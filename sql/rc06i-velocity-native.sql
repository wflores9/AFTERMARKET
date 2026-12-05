BEGIN;
ALTER TABLE aftermarket.derivative_evidence DROP CONSTRAINT derivative_evidence_source_check;
ALTER TABLE aftermarket.derivative_evidence ADD CONSTRAINT derivative_evidence_source_check
  CHECK (source IN ('drift','jupiter-prediction','jupiter-spot','velocity-onchain'));
COMMIT;
