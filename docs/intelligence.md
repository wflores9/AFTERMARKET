# RC 03 — Intelligence differentiation
Founder approved RC 02 identity on December 1, 2026. Preserve the logo, palette, typography and editorial direction. Legal name clearance remains pending.

## Market Fingerprint
A pool-level profile of measured retention and activity at days 1, 3, 7, 14 and 30, observation coverage, last sample and recovery episodes. No composite score, project survival assertion or trading recommendation.

## Liquidity Resilience
Within consecutive valid reserve samples separated by at most 24 hours, detect an observed decline of at least 50% from the preceding sampled peak. Recovery requires a subsequent sample at or above that peak. Missing values or larger gaps censor an open episode and reset the peak; an open episode at cutoff is right-censored. Report detection-to-recovery time, not actual time of market recovery. USD reserves depend on price as well as capital movement. Thresholds are descriptive and provisional.

## Comparable Markets
Exact venue, quote mint, known initial liquidity band, creation timestamps within seven days either side of target. Exclude target pool and peer base mints shared with target base or quote; deduplicate peers by base mint by choosing earliest creation then pool address. Report candidate count, eligible count, measured retention count, maturity, coverage and median. Percentile is a descriptive midrank on measured peers only; suppressed unless at least five measured peers and target retention exists. Small sample median may be reported with count, not a robust ranking. No inference of causal superiority.

## Lifecycle Observatory and Launchpad Intelligence
Group discovered pools by venue or separately by evidenced launchpad, creation UTC day, quote mint and initial liquidity band, at a common selected age. Distinguish maturity and missingness. DEX identity does not prove launchpad origin. Explicit attribution records have evidence IDs, observation timestamps and mode. No production attribution registry or protocol-specific verified origin adapter exists yet; observed API returns unattributed pools rather than invented launchpad names. Synthetic mode attaches fictional attributions with synthetic evidence IDs. No aggregate ranking across unmatched cohorts or claims of launch success.

## Research Ledger
Versioned content-addressed local records wrap the exact intelligence report (dataset and attribution hashes, methodology, cutoff, parameters and report digest). Parent references identify prior report versions; verify ancestry locally. This is not an on-chain ledger, signature, trusted timestamp, immutable external archive or proof that input claims are true. Retain original authorized observations for reproducibility. The API wraps the hashed report separately from transport metadata. Synthetic report download is enabled only in synthetic mode; observed downloads remain disabled pending rights. To record a downloaded synthetic report: npm run ledger -- record PATH [PARENT_SHA256]; verify npm run ledger -- verify RECORD_SHA256. Never publish observed provider data without authorization. Files live under ignored data/research-ledger.

## Integration and gates
GET /api/intelligence?days=7&pool=OPTIONAL_POOL&asOf=OPTIONAL_UTC_TIMESTAMP shares the existing read-only research API gates and rate controls. Terminal Intelligence section renders cohort tables, fingerprint checkpoints, resilience episodes, comparable sample metrics and hash identifiers. No payment, cloud resource, live provider calls or deployment activated. Tests are written but execution remains deferred at founder direction. No claim of market uniqueness; differentiation hypothesis requires user and competitor validation. The small synthetic dataset demonstrates missingness but does not support a valid peer percentile.

Sixteen new fixture cases written. Attribution fingerprints cover only applicable evidence available at cutoff. All tests remain unexecuted in RC 03.
