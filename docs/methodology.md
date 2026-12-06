# Methodology v0.1 (candidate)
Pool-level liquidity retention = latest observed USD reserves / positive baseline observed USD reserves × 100. Greater than 100% is valid. USD reserves reflect market prices as well as deposits/withdrawals; do not equate changes to capital flows.

Observed activity = reserves >= $1,000 and >= 1 reported trade over 24 hours. These provisional thresholds are descriptive, not a safety score. Missing measurements are unknown. Cohort observed active percentage uses known observations only and must be accompanied by coverage. A disappeared pool is unknown until independently resolved. Report denominator and discovery selection bias.

Metrics are approximate USD floating-point descriptive statistics, not financial settlement calculations. Reject non-finite/negative values. No fabricated zeroes, synthetic market observations, investment recommendations or labels declaring a project dead. Fixtures are not live data.

Future metrics: matched-age retention cohorts; survival with right censoring and tracked-pool sampling; owner-level retention; executable quote-based exit capacity; benchmark distributions and uncertainty.
