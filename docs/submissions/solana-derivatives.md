# Draft A · Solana Perps and Prediction Markets

**AFTERMARKET Derivatives Intelligence and Market Dislocation Engine**

A research terminal for comparing how derivatives markets respond to the same event or underlying asset. The terminal explains the evidence and missing inputs behind each comparison. The proposed entry is the main analytics/infrastructure track.

## Development and scope

| New York time | Commit | Feature evidence |
| --- | --- | --- |
| December 1, 2026 21:45:10 | ab6f84c04fbe3832ac86b17a7a740f5bfbbd920a | Governed Drift funding and Jupiter Prediction adapters, fixed-point evidence contract, scoped persistence and derivative research. |
| December 2, 2026 02:23:58 | d3cf1f97dc7ea0508b181bba67b9f2f3901b8411 | Funding, Basis, Liquidations, Probability, Depth and Stress Lab with receipt inspection and deterministic fingerprints. |
| RC 05-A candidate | See local qualification record | Security corrections, cross-device evidence and reproducible submission materials. |

Drift and Jupiter Prediction are the only supported live derivatives adapters in scope. Basis, OI, depth, liquidations and hypothetical stress surfaces run on labeled synthetic inputs until approved feeds are validated. Provider-reported outcomes stay unverified. Keep the Solana competition dataset in its own database/SQLite profile and exclude Long Tail CoinGecko data and credentials. The pm-AMM sponsor requirement is outside this feature. [Official event rules](https://hackathons.solana.com/hackathons/perps-and-prediction-markets)

## Reproduce and show

Use Node 22.16–22.x, run npm ci --ignore-scripts and npm run demo, open http://127.0.0.1:4173, select Derivatives and choose Read derivatives. The synthetic demo requires no keys. The qualification directory contains desktop Funding, Basis, Liquidation, Probability, Depth, Stress and responsive screenshots. Use Funding Intelligence and Basis Monitor on desktop and Stress Lab on mobile as the compact submission set.

## Three-minute demonstration

- **0:00–0:25** · A price can look clear while the evidence behind it is thin. Open the synthetic terminal and show the cutoff and fixture label.
- **0:25–0:55** · In Funding Intelligence, show direction, change and same-sign sample span. Inspect both source receipts and the report fingerprint.
- **0:55–1:25** · In Basis Monitor, compare time-aligned synthetic marks and spot. Change the cutoff to show a missing-data state.
- **1:25–1:50** · Open Liquidation Intelligence and Market Depth. Explain the finalized sample and the difference between depth and open interest.
- **1:50–2:20** · In Probability Intelligence, show the YES buy quote move and the separate reported outcome. Explain the lack of independent settlement verification and probability calibration.
- **2:20–2:50** · In Stress Lab, separate historical basis from a hypothetical fixed-mark spot shock.
- **2:50–3:00** · Close with the reproducible fingerprint and the provider scope. State exactly which evidence is available in the demonstration.

Pending founder-authorized organizer questions are whether shared repository reuse is eligible across the two events, whether a labeled offline rehearsal can accompany private real-evidence verification, and what evidence is required from an existing project. The event lists December 8, 2026 at 4 p.m. ET. [Official timeline and eligibility](https://hackathons.solana.com/hackathons/perps-and-prediction-markets)

## Submission description

AFTERMARKET connects perpetual funding, spot–perp basis, open interest, depth, liquidation evidence and prediction-market implied prices in one research terminal. The Market Dislocation Engine exposes time alignment, cutoffs and methodology alongside reproducible research fingerprints. The public rehearsal uses labeled synthetic fixtures.

Use the isolated public-demo profile for rehearsal. The candidate browser evidence includes desktop, tablet and mobile captures. Obtain approval for eligibility, publication and any demonstration with provider data before submission.

The main track asks for at least one GitHub, demo or video link and requires teams extending an existing product to identify what was added during the event. Submit only the Derivatives scope and the reviewed evidence. [Main track rules](https://hackathons.solana.com/hackathons/perps-and-prediction-markets)
