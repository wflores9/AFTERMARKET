# RC 06-M — product design system acceptance

Package: founder-approved AFTERMARKET product design direction, consolidated engineering package.
Candidate: `250dcb78231902fb0befed378dd69463b422d4b8`. Parent: `4f356237d9e6574c65600a9a998db952c5cb1440` (RC 06-F live qualification head).
Specification: [design-system.md](design-system.md). Governance: [AGENTS.md §13](../AGENTS.md#13-product-design-direction).
Level: **implemented and locally qualified.** Not staging-qualified, production-qualified or released.

## Implemented

- **Design tokens.** Identity palette (RC 02, unchanged), derived surfaces and rules, sequential evidence scale, type, space, radii, motion, layout. Responsive, reduced-motion and print rules. Single stylesheet.
- **Workspace architecture.** Grouped sidebar navigation, sticky breadcrumb and dataset stamp (shape-coded), command palette (`⌘K`/`Ctrl K`/`/`) with fuzzy search over sections and research actions, scroll-spy (`aria-current`), Evidence Desk inspector beside the lifecycle matrix with a facts list, and a sequential band on matrix cells as a secondary encoding.
- **Financial visualization.** One shared SVG chart engine: right-hand nice-tick scale, adaptive UTC or pool-age axis, crosshair with axis tags, live `aria-live` readout, last-value tag, keyboard cursor (arrows, Home, End, Esc) and container-sized rendering. Applied to Autopsy reserves, the Atlas age profile (with a 100 % reference), a new Market Fingerprint retention chart, historical OHLCV candles with volume, and all derivatives series (replacing the canvas). Markers only. Missing and immature samples are marked on the axis. Hollow markers mean stale samples, and hollow bodies mean close ≥ open.
- **Product presentation.** `/about` rebuilt: typographic hero, primary and secondary actions, a CSS schematic window labelled illustrative with no market values, hairline workflow grid, research principles, position band, plans marked proposed, closing call to action and structured footer. All prior disclosures kept.
- **Documentation.** AGENTS.md §13, `docs/design-system.md`, and updates to `docs/brand.md` and `docs/terminal.md`.

## Qualification (candidate `250dcb7`)

| Step | Result |
| --- | --- |
| Syntax check, 103 source files | Pass |
| Dependency lock metadata | Pass |
| Repository history secret scan | Pass (no findings) |
| Fixture regression (offline fetch) | 197 pass / 0 fail / 0 skip (`npm test`: 198, which also counts `test/rights-fixture.mjs`; 8 new design-system tests) |
| Desktop, tablet and mobile browser | 12 pass / 0 fail, including the new design-interaction suite at 1440×900, 820×1180 and 390×844 |
| Cloudflare candidate bundle | Pass |
| Local workerd smoke | 1 pass |
| Isolated staging and public Worker profiles | 1 pass |
| Isolated PostgreSQL and restore | **Environment exclusion within `npm run qualify`**: this container runs as root and `initdb` refuses root. Re-run separately at the exact candidate tree (`git archive`) as the unprivileged `postgres` user: 3 pass / 0 fail. Log SHA-256 `d3d1c84d1ad02d6245bdf1ce9d7b5348e7139ef797349ba69a4e0ec14c8757b2` |

`npm run qualify` therefore reports overall failure solely because of the PostgreSQL root restriction. The interface package does not change database code.

Evidence: `data/qualification/250dcb78231902fb0befed378dd69463b422d4b8.json`, SHA-256 `ce8f84743ae3c6d3bff97a19576ca86e47844f8f6eaf21744c653f9719d5ae43` (Git-ignored, kept locally).

Design screenshots (`data/qualification/<sha>-screenshots`, SHA-256):

| Capture | SHA-256 |
| --- | --- |
| desktop-design-atlas | `6db9e5ee837a0806b623516fcc87e95b4f56597095036fd281c0aecdef8c0dc1` |
| desktop-design-derivatives | `943b4ac3683d91b16426218c20be9236fa955a241f45fe504e5c0db7828d80bb` |
| desktop-design-about | `329fffeca244610264e5d6f74705cbb1d7e5e9fd56b00f11a5dc576d44c6b6db` |
| tablet-design-atlas | `02128d919dbcf753e05b3e0ec7140ff94a322f01965001df0da9702188d84c9e` |
| tablet-design-derivatives | `48e2fd27f85fd044321681034233baa684caee96ca7b145ef4ca3fcb7c659dfc` |
| tablet-design-about | `47ac7c482ab86b62ac80b193d97c039a2b2b2c3d0df78df98424b7373d88827c` |
| mobile-design-atlas | `eec1363c385a56a574929e25f158dce2f65387207e253c67f5e66051bbf9af9a` |
| mobile-design-derivatives | `a3875a84219188cbb48dc02c7dbef666e0b6844912a2d5f6dc6d186c1d63af07` |
| mobile-design-about | `d2286c747e0150d8ca5176950e709d62f701e6aef38fd178b559dd7c5cf8eb42` |

Visual review: desktop, tablet and mobile captures were inspected. The document has no horizontal overflow at any width. Text contrast was computed for every token pairing used for text: body and label pairs are 5.0:1 or higher, and matrix metadata on the darkest bands was darkened to 6.0:1 or higher.

## Security and boundaries

No changes to `edge/worker.mjs`, `src/terminal.mjs`, the asset allowlists, CSP, authentication, research token handling, wallet read-only behaviour, retention expiry, synthetic and observed separation, provider attribution or build profiles. New static checks enforce: no inline styles, scripts or event handlers; no remote assets or fonts; no `innerHTML`, `eval` or style attribute writes; and no third-party reference names in served assets. The palette runs navigation and existing research form submissions only.

## Limitations

- No WCAG conformance audit. Screen-reader testing was by accessibility-tree assertions only, with no assistive-technology session.
- Chromium only. Safari and Firefox rendering are not qualified.
- The OHLCV candle view is exercised in code review only, because the synthetic fixture has no historical bars.
- No dark theme. Identity extension would require founder decision.

## Founder decisions

- Authorization to push and merge this branch, and to use it as the base for the final competition recording.
- Optional: commission a WCAG audit and cross-browser qualification before public release.

## Recommended next package

Competition recording preparation on this candidate: scripted demo path (palette → Atlas inspector → Fingerprint chart → Derivatives views), recording-resolution captures, and a Safari/Firefox visual pass.
