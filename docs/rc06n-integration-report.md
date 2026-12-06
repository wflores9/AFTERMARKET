# RC 06-N — consolidated integration and competition readiness

Historical branch report. For the combined checkout and release profile, see [RC 06-N.1](rc06n1-unified.md).

Authorization: founder, December 5, 2026. No production merge, provisioning, deployment, paid subscription, public source disclosure or competition submission is authorized or performed.

Candidate: `610c3cdcc6fb2ae4b5f94bacbf102080a91a49c2`, on branch `claude/cool-thompson-owrdgg`.
Lineage: `610c3cd` ← `749b0ff` (RC 06-M record) ← `250dcb7` (RC 06-M design system) ← `4f35623` (RC 06-F head, `feat/rc06f-live-qualification`).
Level: **implemented and locally qualified.** Not staging-qualified, production-qualified or released.

## 1. Commit identities and ancestry

- `250dcb78231902fb0befed378dd69463b422d4b8` and `749b0ff3ec6b4a8d849467573592714c17ded374` are on the remote branch `claude/cool-thompson-owrdgg`. Both descend linearly from `4f356237d9e6574c65600a9a998db952c5cb1440`.
- `250dcb7` changes the interface, documentation and tests only (`terminal/*`, `AGENTS.md`, `docs/*`, `qualification/browser.mjs`, `test/design-system.test.mjs`). `749b0ff` is documentation only.
- **RC 06-K and RC 06-L were not found.** The reachable remote has only these refs: `main`, `feat/baseline`, `feat/rc06f-live-qualification`, `feat/rc07-commercial-data`, `feat/rc08-infrastructure`, `claude/cool-thompson-owrdgg` and PR #1. There are no tags. A code search found no D1 binding, migration or indexed-read implementation. No other repository or connected computer folder is available to this session. Items 1, 2, 4 and the RC 06-K/L part of item 9 are blocked until those commits are pushed or shared (see §8).

## 2. Changes in RC 06-N

| Area | Change |
| --- | --- |
| PostgreSQL qualification (item 5) | When `qualify` runs as root, the PostgreSQL step runs as an unprivileged account (`AM_QUALIFY_PG_USER`, default `postgres`, uid and gid not 0) with a private TMPDIR that is removed afterwards. It fails closed with no fallback to root. |
| OHLCV (item 6) | `qualification/engines.mjs` injects a deterministic synthetic fixture (24 hours, 1 excluded conflicting hour, so 23 bars) into the **synthetic** report only. It asserts candle, direction and volume counts, the absence of connecting lines, keyboard OHLC readouts, the label "Historical OHLCV (synthetic fixture)" and that no CoinGecko attribution appears. |
| Cross-engine and accessibility (item 7) | Chromium 158, Firefox 142 and WebKit 26 at 1440×900, 820×1180 and 390×844. Each run covers core flows, the palette, the inspector, chart keyboard input, all six derivatives views, no horizontal overflow, no page errors and no external requests. An automated audit checks control and button names, alternative text, chart names, unique ids, one `h1`, heading order, the `main` landmark and computed text contrast (about 600 text nodes per page). |
| Defects fixed (found by qualification, no redesign) | Breadcrumb separator contrast 1.96:1 → slate. A Firefox `ResizeObserver` loop error from synchronous chart redraws → deferred to the next frame. The skip link is now `position:fixed` so it is visible on scrolled pages. The OHLCV heading and chart label were attributed to CoinGecko for non-observed data → attribution only when `datasetMode=observed`. |
| IP exposure (item 8) | A new test pins `terminal/` to the seven allowlisted public assets that both servers serve, and checks there are no source maps, key names or private-key material in served assets. The build output contains exactly those seven static assets. Worker source maps stay server-side bundle artefacts and are not served routes. |
| Recording (item 10) | `scripts/record-competition.mjs`, at 1920×1080 and about 3 minutes, covers Solana competition scope only (AGENTS §9). `observed` mode accepts only the loopback or approved HTTPS origin, types the research token into the masked field and **refuses to record** unless `/api/derivatives` returns `datasetMode=observed`, `competition=solana-competition` and finalized `velocity-onchain` receipts. `rehearsal` mode records the synthetic demo under a `rehearsal-synthetic` filename. |

## 3. Qualification (candidate `610c3cd`, `npm run qualify`, overall PASS)

| Step | Result |
| --- | --- |
| Syntax check, 105 files | Pass |
| Dependency lock metadata | Pass |
| Repository history secret scan | Pass, no findings |
| Fixture regression (offline fetch) | 198 pass / 0 fail / 0 skip |
| Isolated PostgreSQL and restore (unprivileged `postgres`) | 3 pass / 0 fail |
| Chromium desktop, tablet and mobile | 12 pass / 0 fail |
| Chromium, Firefox and WebKit cross-engine and accessibility | 12 pass / 0 fail / 0 skip |
| Cloudflare candidate bundle | Pass |
| Local workerd smoke | 1 pass |
| Isolated staging and public Worker profiles | 1 pass |
| `npm audit` (lock-only) | 0 vulnerabilities |

Evidence: `data/qualification/610c3cdcc6fb2ae4b5f94bacbf102080a91a49c2.json`, SHA-256 `d1dd9ed6213fd110b9e24e022487ec799ebca565c00345a6e47071a6eb52fc5a`. The 48 screenshots are in the matching `-screenshots` directory. Firefox and WebKit binaries were installed into a private session directory with their OS libraries for this run. They are not repository dependencies.

## 4. Calculations, cutoffs and evidence integrity (item 8)

Suites, pass/fail: lifecycle 15/0, intelligence 16/0, dislocation 11/0, derivatives 8/0, velocity-native 3/0, research-history-adversarial 3/0 (both cutoffs, look-ahead and conflicts), historical-store 3/0, market-evidence 5/0, consolidation 6/0, report 4/0, atlas 8/0, baseline 14/0, release-assurance 4/0, export-boundary 2/0, public-demo 4/0, solana-dedicated 2/0. Independent spot checks: Autopsy maximum drawdown (12,000 − 500) / 12,000 = 95.8 %; funding change 0.0018 − 0.0012 = 0.0006; the Market Fingerprint D7 retention of 50 % and the comparables percentile of 50 match the browser assertions.

## 5. Recording

- **Rehearsal (synthetic, not for submission):** `aftermarket-solana-rehearsal-synthetic-2026-12-05T06-23-43-375Z.webm`, 171.6 s, 1920×1080 WebM, SHA-256 `d5af42bd825400e1faab0e49cebfeb31e82ab0a4a14925b0fd21605dfc4d3b06`. Storyboard: product hero and research standard → workspace → palette jump to Derivatives → Funding Intelligence with crosshair sweep and finalized-receipt inspection → Basis, Liquidation, Probability, Depth and Stress views → research fingerprint and cutoffs → methodology → closing call to action. Synthetic labels are visible throughout.
- **Final observed recording: not produced.** It requires the authorized Helius key bound to the collector process, a time-bounded retention policy, finalized `velocity-onchain` collection (one slot every 30 minutes, with no backfill), and owner approval to display that provider evidence (`docs/rc06e-solana-live.md`). None of these are available in this session. Command, once they are in place: `AM_RECORDING_ORIGIN=http://127.0.0.1:4173 AM_RECORDING_RESEARCH_TOKEN=… node scripts/record-competition.mjs observed`.

## 6. Security

No changes to the Worker, the local server, allowlists, CSP, authentication, tokens, wallet read-only behaviour, retention, synthetic and observed separation or provider hosts. The recording script makes no provider calls and blocks every non-origin request.

## 7. Limitations

- WebKit on Linux excludes links from sequential Tab focus by platform default, so the skip-link Tab assertion runs on Chromium and Firefox only.
- The accessibility audit is automated. No assistive-technology session and no WCAG conformance claim.
- Observed (non-synthetic) interface rendering is covered by fixtures only.

## 8. Release blockers

1. RC 06-K and RC 06-L (D1 architecture, indexed reads, on-chain receipts) are unavailable to this session. The founder needs to push them, or name their location, so they can be integrated and qualified with this candidate.
2. The final recording needs genuine finalized Solana observations: the Helius key in the collector environment, a retention policy approval, a collection window and display approval.
3. Production merge, deployment, licensing review and submission remain founder decisions.

## Appendix — cross-engine screenshot fingerprints

| Capture | SHA-256 |
| --- | --- |
| chromium-desktop-about | `329fffeca244610264e5d6f74705cbb1d7e5e9fd56b00f11a5dc576d44c6b6db` |
| chromium-desktop-ohlcv | `f16d8c013d2b7ba238e42ae1d8a3a13f40f82f7601ee85cd1e3541fb6d8f6523` |
| chromium-desktop-workspace | `a5abcf8973306b914445807dd8f4ee02caaaf1aef79860637dc8a32a507fda04` |
| chromium-mobile-about | `d2286c747e0150d8ca5176950e709d62f701e6aef38fd178b559dd7c5cf8eb42` |
| chromium-mobile-ohlcv | `e0b20281d66e2e58b9e02f97315c653a341fa8508ad84e25a4c1bf1a33acb354` |
| chromium-mobile-workspace | `7c1c4ffcfb75753b138659855742a7c39496dd94983f5c6486885aa79ff04e2a` |
| chromium-tablet-about | `47ac7c482ab86b62ac80b193d97c039a2b2b2c3d0df78df98424b7373d88827c` |
| chromium-tablet-ohlcv | `868d832d83a7673236b86057e6ffa6e4c8db92d9588074546a403041da343f31` |
| chromium-tablet-workspace | `bb91f63c86aed93139a6d1b9628ee5d24e11913a11e1d94c4749ea0ca677ed17` |
| firefox-desktop-about | `04fc17edc86f288384c7574c80a9d21b445373dbaf1ccffe57fd130a60e79114` |
| firefox-desktop-ohlcv | `8fc45bc848e3bb590908794d362fb7289ed163c742b897c2a4b3bcc4629fa5c4` |
| firefox-desktop-workspace | `4d519dae1d80556b9a338a959c7240faaf945f02f61f567810868ab36ac445a7` |
| firefox-mobile-about | `45feb61661c25c1481f8559114a14d96a732a96ca21e6d36bafce057a46474ac` |
| firefox-mobile-ohlcv | `04cdd8aea58f1b744251c0f4d18d1b82234e997d6ae3dae66badfbd690f8219f` |
| firefox-mobile-workspace | `95948b4021425edd1100c76be6130be025975335751b42ab300ee462d7493b54` |
| firefox-tablet-about | `fcbcfbe1d1a1a5abd5629c1bdae155daf0d75d109d8efa6924b8e96cd2d133c9` |
| firefox-tablet-ohlcv | `c8a72e6eede06b17db7130a75b36c6ec55cd36f8504bcd8458df7c4dc71cd288` |
| firefox-tablet-workspace | `8c3966a14666c882a39074ba096f9bec2e6c45053f9aaa379aa553a34dcd394f` |
| webkit-desktop-about | `a41b9c27679660c6dd00afd35608ba5c87709a3f2f3dc23a42c36dfc05d532ad` |
| webkit-desktop-ohlcv | `aaea29142d93853764d09cf07b9aa3641026d63a25288a5ab225383cc1295f64` |
| webkit-desktop-workspace | `8c220b08e4d1eac91b68f9c3d5409d8dc8a3c7f17d059a59b84c9b8615b58768` |
| webkit-mobile-about | `3f894e20869a367d5d1e53aa8d103b5ad840e09bd3470c86bd239d4f0218925f` |
| webkit-mobile-ohlcv | `3c0d901a17c87ef5b62b5ffe6b2b192922297b3c0f0e193953423e2c0af2aee2` |
| webkit-mobile-workspace | `8f0249fd8601427055dc18c0747911dc1d0724c0c7e4afc1d4f56e5318b576df` |
| webkit-tablet-about | `9d32c7ae8f15552f423b3f026ef5c22c5f144f49f9250347e8fa6f4c3aaf3d1b` |
| webkit-tablet-ohlcv | `99eab78b873c31ab409562344d6f0f24fd85c989604cb3349eb91397b6453a25` |
| webkit-tablet-workspace | `0fb06033e6a6bf13293d0fc9502a122fa05aa1d99ce3048c1e2ee27a32bf6740` |
