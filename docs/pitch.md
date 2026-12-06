# AFTERMARKET — hackathon pitch candidate
Proposed track: Analytics, based on supplied Long Tail announcement. Confirm the organizer-specific rules, registration, cutoff timezone, repository visibility, demo format, data access and eligibility before submitting. No official entry or award claim.

## One-line pitch
AFTERMARKET is a Solana-first market lifecycle research terminal that compares liquidity and activity at equivalent pool ages and shows the evidence behind each result.

## Proposed submission description
Most discovery experiences focus on what is moving now. AFTERMARKET asks what happens after launch-day attention. Its Market Atlas aligns discovered Solana pools by age, creation date, venue, quote asset and initial observed liquidity. Evidence Desk exposes the denominator, coverage and missingness behind each result; Time Machine limits historical research to observations available at a selected cutoff. Market Autopsy and Research Studio add observed deterioration analysis and reproducible cohort studies. A local Liquidity Lab reads operator-generated quote reports. The intended data stack combines CoinGecko market observations, Solana finalized account reads and Jupiter quote-only research. The current development candidate has a deterministic synthetic demo; live provider access, independent pair validation, licensing and release qualification are pending.

## Suggested 90-second narration
0–15 seconds: Launch day is noisy. What happens to a market afterward? AFTERMARKET is designed to compare the life of a pool instead of just its latest price.
15–35: Open Market Atlas. Compare day one, three, seven, fourteen and thirty. Click a cell: the result includes coverage and sample size. The age profile uses observed points without interpolating missing values.
35–50: Move the historical cutoff. Later observations disappear. A missing measurement is not zero and an immature cohort is not a failed market.
50–70: Open the fictional example pool in Market Autopsy. Inspect reserve drawdown, activity and data gaps. Run a filtered study in Research Studio and show its dataset and report fingerprints.
70–90: Our development adapters use CoinGecko for market observations, Solana for finalized account evidence and Jupiter for quote-only research. The shown dataset is synthetic, not live market data. Our commercial direction is paid depth of research, not paid rankings or trading commissions. AFTERMARKET. Beyond the launch.

## Demo runbook
1. Start npm run demo from clean checked-out RC; open http://127.0.0.1:4173/about.
2. Open research preview; retain persistent synthetic notice in recording.
3. Select a measured matrix cell; inspect age profile and coverage. Filter by DEMO-VENUE-A, then clear.
4. Set cutoff to 2026-11-07; rerun, inspect missing/immature ages; restore via example button.
5. Click example pool and navigate to Autopsy. Inspect observed points and event table.
6. Run Studio with 7-day age and venue filter. Show fingerprints and cutoff.
7. Explain Liquidity Lab local-file viewer (no live quote or wallet required). Do not represent a file import as verified provider evidence.
8. End on /about with membership roadmap. No active checkout.

## Submission gates
The narrative is drafted, not recorded or submitted. Browser qualification must precede filming. Replace or supplement synthetic demonstration with licensed verified live data if organizer rules require it. Explicitly distinguish source adapters from live operation; no claims of market uniqueness, real user adoption, revenue, verified deployment or prize allocation.
