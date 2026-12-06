# AFTERMARKET product design specification

Status: founder-approved permanent design direction, adopted in RC 06-M on December 5, 2026. Governs every AFTERMARKET surface. Governance summary: [AGENTS.md §13](../AGENTS.md#13-product-design-direction). Identity standard: [brand.md](brand.md) (RC 02, locked).

## 1. Direction

AFTERMARKET is a research instrument. The interface should feel like a professional analytical workspace, read like an editorial research publication and present itself like a premium product.

| Discipline | Permanent reference | Principles adopted | AFTERMARKET expression |
| --- | --- | --- | --- |
| Workspace architecture and interaction | Linear | Persistent grouped navigation; command palette; keyboard-first operation; list plus detail inspector; quiet surfaces; instant feedback; one primary action per area | Sidebar of research sections, `⌘K`/`Ctrl K`/`/` palette, Evidence Desk inspector beside the lifecycle matrix, breadcrumb and scroll-spy |
| Financial visualization and analysis | TradingView | Right-hand value scale; time axis; crosshair with synchronized readout; last-value tag; candle and volume conventions; dense tabular numerals | Shared SVG chart engine for reserves, age profiles, fingerprints, OHLCV and derivatives series, held to the data integrity rules in §6 |
| Product presentation and website | Vercel | Typographic hero; clear primary and secondary calls to action; hairline-bordered grids; generous whitespace; schematic product window; structured footer | `/about` product page in AFTERMARKET's palette and editorial type, with no market values |
| Interactive product storytelling | Stripe | Pair concise messaging with an interactive preview and purposeful transitions | Explore market, replay and evidence workflows on the product page without exposing private values |

These are references for principles only. Do not copy third-party branding, proprietary assets or source code. That includes names, logos, marks, fonts, icon sets, illustrations, screenshots, colour systems presented as another company's, and code or markup from the references. Served assets must not name the references (enforced by `test/design-system.test.mjs`).

## 2. Identity preservation

The RC 02 identity is unchanged and authoritative:

- Segmented-A mark and typeset wordmark (`brand-mark.svg`, `brand-mark-reversed.svg`, `favicon.svg`). No gradients, shadows or glow on the mark.
- Palette: Paper `#F3F0E7`, Ink `#202921`, Forest `#345C45`, Deep Forest `#21382B`, Oxide `#A04B34`, Rule `#C9CEC0`, Slate `#5B6259`, Reversed oxide `#DF9A79`.
- Georgia for editorial display, system sans for interface, system monospace for evidence, labels and numbers in context. No remote fonts.
- Tone: precise, restrained, investigative. "Observed", "measured", "unavailable" and "not mature" are preferred vocabulary.

## 3. Tokens

All tokens live in `terminal/terminal.css` §1. Components use tokens rather than literal values.

- **Surfaces.** `--surface` (Paper) is the canvas. `--raised` `#F8F6F0` is panels and inputs. `--sunken` `#EBE8DD` is the sidebar, table headers and segmented controls. `--hover` and `--selected` are interaction states. `--deep` is the inspector and emphasis bands.
- **Rules.** `--rule` is the structural hairline, `--rule-soft` is internal dividers and `--rule-strong` is hover and emphasis.
- **Sequential evidence scale.** `--seq-0`…`--seq-4` (Forest tints), light enough for Ink labels at every step.
- **Type scale.** 11 / 12 / 13 / 15 / 18 / 24 / 32 px plus fluid display headings. Numbers use `font-variant-numeric: tabular-nums`.
- **Space.** 4 px grid (`--s1` 4 px through `--s9` 64 px).
- **Shape.** Radii of 3 / 6 / 10 px. Hairline borders. Elevation only for the command palette and the product window.
- **Motion.** 120 ms and 180 ms with one easing curve. All motion is disabled under `prefers-reduced-motion`.
- **Layout.** Sidebar 248 px, inspector 320 px, top bar 52 px, content up to 1320 px.

## 4. Workspace architecture

- **Shell.** The sidebar holds the brand, the palette trigger and grouped sections (long-tail research, perps and prediction markets, standard). The main column holds a sticky top bar (breadcrumb, dataset stamp, product link), the content and the footer.
- **Sections.** Each section is a `panel` with a header made of a mono index eyebrow, a display title and a one-line scope note. The order is Market Atlas, Asset Dossier, Market Autopsy, Research Studio, Liquidity Lab, Intelligence, Derivatives, Methodology. Navigation anchors are stable and unique.
- **Atlas.** Controls toolbar, KPI strip and status line, then the lifecycle matrix with the Evidence Desk inspector (Deep Forest) beside it. The inspector moves below the matrix under 1240 px.
- **Command palette.** `⌘K`/`Ctrl K` toggles it and `/` opens it outside text fields. It offers fuzzy search over sections and safe research actions (run Atlas, find a cohort, run intelligence, read derivatives, open the example pool in demo mode, open the product page). Arrow keys move, `Enter` runs and `Esc` closes and returns focus. The palette never changes access, tokens or wallet state.
- **Scroll-spy.** The section in view is marked `aria-current` in the sidebar and mirrored in the breadcrumb.
- **Dataset stamp.** `RESEARCH PREVIEW` (circle marker) or `SYNTHETIC DEMO` (Oxide diamond marker). Shape and label, not colour alone.

## 5. Components

- **Buttons.** Primary is Deep Forest. Ghost is a hairline border for secondary and destructive-adjacent actions (lock, sign out, disconnect, downloads). Height is 36 px.
- **Inputs.** 36 px with a raised surface and a Forest focus ring. A visible focus outline is always present.
- **KPI strip.** Divided cells with mono uppercase labels and tabular values.
- **Tables.** Sticky uppercase mono headers, row hover and horizontal scroll inside a focusable region with an accessible name. The table, not the page, scrolls on narrow screens.
- **Lifecycle matrix.** The printed value and coverage are the primary encoding. The sequential band (`data-band` 0 to 4: under 25, 25 to 50, 50 to 75, 75 to 100 and 100 % or more) is secondary. Missing evidence is hatched with an em dash. Not mature is shown as ○. The selected cell is outlined with `aria-pressed`.
- **Segmented tabs.** Derivatives views use buttons with `aria-pressed`.
- **Disclosures.** The synthetic notice uses an Oxide border and tint with a mono label. Provider attribution stays adjacent to observed data.

## 6. Data visualization

One shared SVG engine (`chart()` in `terminal/terminal.js`) renders every chart, sized to its container through `ResizeObserver`.

- **Anatomy.** Plot area, horizontal value gridlines, a right-hand value scale with nice ticks, a UTC time axis (adaptive from seconds to months) or a pool-age axis (D1…D30), and a legend row with title and live readout.
- **Inspection.** Pointer crosshair snaps to the nearest observation and shows tags on both axes. Arrow keys, `Home` and `End` step through observations when the chart has focus. The readout is `aria-live`. The last observed value is tagged on the scale.
- **Integrity rules (non-negotiable).** Markers only: observations are never joined by lines, areas or splines, and nothing is interpolated across gaps or unobserved ages. Missing or immature samples are marked on the axis with an Oxide cross and a tooltip. Reference lines are labelled (for example "100% = initial reserves"). Raw source values appear in the readout. Synthetic outputs remain labelled. Every chart has a role `img` name and a data table or caption with the same values.
- **State by shape.** Stale samples are hollow. The selected age is a larger Oxide marker. For candles, a hollow body means close ≥ open and a filled Oxide body means close < open, with volume in the bottom fifth.
- **Uses.** Autopsy reserves (time), Atlas age profile (age, with a 100 % reference for retention), Market Fingerprint (age), historical OHLCV (candles) and derivatives series (time).

## 7. Product presentation (`/about`)

Sticky translucent header with in-page navigation and status stamp. A centred Georgia hero with a primary action (Explore research preview) and a secondary action (research standard). A schematic product window built from CSS blocks: it is labelled illustrative and contains no market values. A hairline-bordered workflow grid, research principles, the "Evidence before conclusions" band, proposed membership plans clearly marked as proposed, a closing call to action and a structured footer. The development-preview disclosure, proposed-pricing language and activation gates stay intact.

## 8. Responsive behaviour

| Width | Behaviour |
| --- | --- |
| ≥ 1241 px | Sidebar, sticky top bar, matrix with side inspector |
| 1025–1240 px | Inspector stacks below the matrix |
| ≤ 1024 px | Sidebar becomes a top bar. The brand row scrolls away while the section row stays pinned and scrolls horizontally. The breadcrumb row is static. The palette trigger reads "Jump to" |
| ≤ 850 px | Product grids go to two columns and site navigation collapses |
| ≤ 700 px | KPI strip goes to two columns and a table scroll hint appears |
| ≤ 650 px | Single column, full-width actions, the matrix first column is not sticky |
| ≤ 480 px | Single-column product grids and compact brand lockup |

The document must never scroll horizontally. Wide content scrolls inside its own focusable region.

## 9. Accessibility

Skip link. Landmarks (`aside`, `nav`, `main`, `footer`, `dialog`). Labelled forms. Visible focus. Keyboard access to every interaction, including charts and the palette. `aria-live` status and readouts. Contrast of Ink, Slate, Forest and Oxide text on Paper and raised surfaces meets 4.5:1 for body text. State is never conveyed by colour alone. Reduced motion is respected. No claim of WCAG conformance until an audit is recorded.

## 10. Security and boundary constraints

- One stylesheet (`/terminal.css`) and one script (`/terminal.js`). The asset allowlists in `edge/worker.mjs` and `src/terminal.mjs` are unchanged.
- The CSP stays `style-src 'self'; script-src 'self'`: no inline `style` or `script`, no event-handler attributes, no `innerHTML`, no remote fonts or assets. Charts use SVG attributes and CSS classes only.
- The design never alters authentication, research token handling, wallet read-only behaviour, retention expiry, synthetic and observed separation or provider attribution.

## 11. Qualification

Every interface candidate runs:

- `npm test`, including `test/design-system.test.mjs` (identity tokens, CSP compatibility, no third-party branding, navigation integrity, chart integrity, documentation).
- `qualification/browser.mjs` at 1440×900, 820×1180 and 390×844: existing research flows plus palette, scroll-spy, inspector, keyboard chart cursor, product page, no horizontal overflow, no page errors and no external requests. Screenshots and SHA-256 fingerprints are written to `data/qualification/<sha>-screenshots` under the full acceptance run.
- `qualification/engines.mjs` on Chromium, Firefox and WebKit at the same three widths: core flows, the deterministic synthetic OHLCV fixture (23 candles, one excluded hour, labelled synthetic) and an automated audit (control names, landmarks, unique ids, one `h1`, heading order, alternative text, chart names and computed text contrast of at least 4.5:1, or 3:1 for large text).
- `npm run build` and the workerd smoke check.

## 12. Change control

Token values, components and layouts may evolve within this specification through normal engineering packages with visual qualification. Changes to the identity (mark, palette, typefaces), the three references or the integrity rules in §6 require founder authorization.

## 13. Unified workspace preferences and observed replay

The approved Paper palette is the reference presentation. An optional dark workspace uses derived Forest surfaces, with browser-local theme and desktop sidebar preferences. Both modes retain the original identity, engine and disclosure rules. The command palette can select reviewed SOL-PERP, BTC-PERP and ETH-PERP identifiers. Observed overview cards use exact result strings and explicit stale or unavailable labels. The shared SVG chart engine renders observations without interpolation. The public synthetic skin and the protected, Workers-based D1 replay use the same seven asset paths.
