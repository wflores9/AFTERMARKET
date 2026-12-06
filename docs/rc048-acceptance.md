# AFTERMARKET RC 04.8

The Market Dislocation Engine extends the RC 04.7 baseline at ab6f84c04fbe3832ac86b17a7a740f5bfbbd920a. RC 04.7 was committed December 1, 2026 in New York. RC 04.8 is the December 2 research terminal increment.

## Methodology

| Research view | Method and limits |
| --- | --- |
| Funding Intelligence | Signed raw funding divided by positive oracle TWAP, in fraction per record. Compare the last two eligible normalized records. Persistence measures the elapsed span of consecutive nonzero same-sign observations. An ambiguous timestamp, zero, reversal or gap over two hours breaks the span. No funding cadence, continuous persistence or annualized return is inferred. |
| Basis Monitor | Match an authorized same-asset USD spot observation at or before the perpetual mark, within 60 seconds. Calculate (mark − spot) / spot × 10,000. Compare a perpetual mark with an aligned peer mark only within the same underlying and matching normalized USD units. Ambiguous latest matches are unavailable. Funding TWAPs and CoinGecko pool prices are not substituted for qualified spot. |
| Liquidation Intelligence | Deduplicate finalized events and group positive USD notional by UTC hour. Report sampled total and largest bucket share. Empty or unverified data does not establish zero liquidations or complete venue coverage. |
| Probability Intelligence | Compare consecutive YES buy quotes for the same provider, event lineage and contract in cents per dollar of payout. A quote is a price, with no calibration claim. Reported outcome, time and account reference accompany an explicit independently verified settlement unavailable state. |
| Market Depth | Compare bid-plus-ask USD depth at the same declared basis-point band for consecutive samples. A negative percentage is deterioration. OI change subtracts consecutive samples in base units within the same source and market. |
| Stress Lab | Report the largest sampled absolute aligned basis, preserving its sign. Hold the latest aligned mark fixed and recompute basis under −5%, +5% and +10% spot shocks. The sensitivity grid is hypothetical, with no execution or forecasting model. |

The versioned report uses seven days of eligible observations and enforces both observation and knowledge cutoffs. Independent freshness states use the configured age threshold against the calculation anchor. Receipt hashes identify the exact inputs of every calculation. Amounts and ratios use integer arithmetic with decimal scales and deterministic rounding to eight decimal places. Charts use sampled points and present exact calculation values in a companion table. The report SHA-256 commits to canonical methods, result values, evidence receipts, filters and cutoffs. Repeating an identical request against the same evidence produces the same fingerprint.

## Competition scopes

| Track | Feature and development evidence | Data and activation dependencies |
| --- | --- | --- |
| Superteam / CoinGecko Long Tail Analytics, Data & Media | Scoped spot-pool Atlas, lifecycle and launchpad survival research under the December 1 RC 04.6 baseline. Document the work actually built during December 1–15, 2026 and what predated the event in any submission. | Meaningful CoinGecko and Solana use. Use Long Tail credentials and data only in the permitted scope. Confirm regional eligibility, provider display/retention rights, and whether the reused platform and proposed feature satisfy the existing-project rule. [Track rules](https://superteam.fun/earn/listing/long-tail-analytics-data-and-media-with-coingecko-data) |
| Solana Foundation Perps and Prediction Markets | December 1 derivatives infrastructure, December 2 Dislocation Engine and six-view terminal. The base repository is reused and the event increment can be disclosed separately. Main track analytics is the proposed fit. | Drift funding and Jupiter Prediction credentials/approved rights for live facts. Additional approved feeds for basis, OI, depth and liquidations. Current scope does not meet the PREDICT bounty’s core pm-AMM requirement. The event lists December 8 at 4 p.m. ET. [Event rules](https://hackathons.solana.com/hackathons/perps-and-prediction-markets) |

The organizer rules leave shared-repository eligibility unconfirmed. Both submissions remain conditional on founder approval and organizer confirmation. Complimentary CoinGecko data is isolated from the Solana derivatives dataset. [RC 04.7 provider and permissions matrix](rc047-engineering-report.md)

## Synthetic demonstration

Run npm run demo, open the terminal, and select Derivatives then Read derivatives. Funding opens with two same-sign samples. Basis shows a synthetic 500 to 200 bps compression, with aligned peer marks available for comparison. Open a receipt to see both time cutoffs and atomic units. Switch to Market Depth and inspect the synthetic deterioration despite increasing OI. Probability Intelligence shows a YES quote change and a separately labeled provider-reported outcome. Stress Lab separates the historical sample from a fixed-mark sensitivity experiment. Move the observation cutoff earlier to reproduce an unavailable state. All values in the demonstration are labeled synthetic.

## Security and qualification

The existing private-read gates, database scope marker, authorization, rate limiting, no-store headers and expiry clearing still apply. No schema or dependency change was needed. The engine validates fact and receipt digests, ignores synthetic evidence in observed mode, flags conflicting records, excludes ambiguous timestamps and limits metrics to the currently qualified source contract. Existing backup, restore, retention and authorization tests were extended with the dislocation report. The browser uses text nodes for evidence, captures local screenshots and blocks external page requests.

The current live adapters support unverified funding records and prediction quotes and reported outcomes. Aligned spot/mark, finalized liquidations, matched depth, qualified OI, independent settlement, and production environment verification remain activation blockers. Qualification evidence and screenshots are generated under data/qualification by the exact-commit pipeline.
