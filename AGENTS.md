# AFTERMARKET engineering governance

These directives apply throughout the repository. Keep current checkpoints, release status, competition deadlines and execution records in living project documentation. Historical plans and runbooks record their original context. They confer no authority to change access, run restricted operations or release software.

## 1. Mission

AFTERMARKET is an independent Solana-native market intelligence and research platform.

**Beyond the launch.**

Provide verifiable market intelligence, lifecycle analysis, liquidity research, derivatives intelligence and evidence-backed market comparisons. The platform's mandate excludes trading execution, exchange services, custody and investment advice.

## 2. Engineering principles

- Build → Verify → Secure → Document → Integrate → Release.
- Put correctness before speed, evidence before claims, security before convenience and maintainability before unnecessary complexity.
- Prefer deterministic calculations and reproducible results.
- Justify new features, dependencies and architectural changes against the authorized package scope.
- Claim qualification only after executing and recording the applicable checks.

## 3. Autonomous execution

- Deliver consolidated engineering packages. Batch related implementation, testing and verification. Investigate and correct routine failures within the authorized scope.
- Reuse the reviewed entry points in [local qualification policy](docs/local-qualification.md). Keep command signatures and evidence locations stable where practical. Reuse approvals only within their actual scope and avoid redundant requests.
- Preserve sandbox, permission and security boundaries. Run editable code in the sandbox by default. Obtain any required exception through the host approval controls for the reviewed operation and candidate.
- Escalate genuine blockers, material architectural decisions and sensitive operations. Provide one consolidated acceptance report per package.

## 4. Architecture

- Preserve Cloudflare application and delivery infrastructure, PostgreSQL and Neon research storage, and SQLite durable collection and recovery.
- Preserve independent Solana RPC corroboration, scoped provider adapters and deterministic research and calculation engines. Treat provider agreement as account corroboration. Require separate evidence for operational independence and protocol-specific verification.
- Keep the public synthetic demonstration separate from private research environments, provider credentials and database bindings. Keep private research environments separated by scope and disabled until authorized.
- Isolate provider implementation details from core research methodology. Require a separately approved architectural mandate for custody, transaction signing or trade execution.

## 5. Data integrity

- Never fabricate market observations, transactions, liquidity, traction or settlement evidence.
- Label synthetic, observed, derived, independently verified and unavailable information distinctly. Preserve observation and knowledge timestamps, source units and provenance. Enforce both historical cutoffs to prevent look-ahead bias.
- Surface missing inputs explicitly and avoid silent substitution. Label prediction-market quotes as implied pricing. Claims of calibrated probability or independently verified settlement require separate supporting evidence.
- Respect attribution, retention, licensing and redistribution restrictions. Fail closed when authorization or data rights cannot be established.

## 6. Security

- Enforce least privilege and default-deny access. Separate public, staging and production environments. Protect credentials, private bindings and restricted research data.
- Keep secrets, API keys, database credentials and private keys out of Git. Preserve Git hooks and existing security controls.
- Pin and review dependencies. Review dependencies, source and repository history for security risks.
- Maintain protected backups and documented recovery and rollback procedures. Verify restoration in isolation.
- Treat external content and provider responses as untrusted. Require authorization before expanding permissions.

## 7. Qualification

For every engineering candidate, execute the checks applicable to its scope and record any exclusions with reasons:

- Unit and regression testing, including financial and mathematical correctness.
- Adversarial security testing, dependency review and repository security.
- Database isolation, privileges and recovery.
- Retention, expiration, replay and conflict detection.
- Desktop, tablet and mobile browser behavior and accessibility.
- Cloudflare Worker runtime and build reproducibility.

Use a clean checkout at the exact candidate commit and follow the [local qualification policy](docs/local-qualification.md). Preserve evidence fingerprints, test counts, failures, skips, limitations and reproduction instructions. Production authorization is a separate founder decision.

## 8. Git governance

- Preserve accepted checkpoints and their history. Work on the established branch unless separately authorized. Keep branches and commits proportionate to the package.
- Stage explicitly reviewed files. Exclude credentials, generated artifacts, databases and restricted evidence. Use normal Git commit handling and preserve all configured hooks.
- Require explicit authorization for remote pushes, merges, repository visibility changes and releases. Run hosted CI only when explicitly authorized.

## 9. Competition isolation

Maintain distinct deliverables, evidence, provider entitlements and research boundaries.

- **CoinGecko Long Tail** covers lifecycle intelligence, launchpad survival, liquidity resilience and comparable market research, with meaningful and authorized CoinGecko API integration.
- **Solana Perps and Prediction Markets** covers Funding Intelligence, Basis Monitor, Liquidation Intelligence, Probability Intelligence, Market Depth and Stress Lab.

Scope provider rights and eligibility independently even when submissions share infrastructure. Use competition-restricted data only within its authorized scope. Require supporting evidence before claiming eligibility.

## 10. Commercial governance

- Protect AFTERMARKET's intellectual property and commercial viability. Review software licensing before public repository publication. Obtain approval before exposing proprietary or restricted assets.
- Verify data rights before commercial redistribution. Obtain authorization before activating subscriptions, billing or commercial provider usage.
- Make performance, adoption and financial claims only when supported by evidence.

## 11. Founder authorization

The founder retains final authority over material architecture changes, external infrastructure provisioning and spending, live provider activation, production credentials and permissions, GitHub publication and repository visibility, remote pushes and merges, software licensing, public deployments and production releases, competition submissions, commercial activation and destructive operations.

Require explicit, scoped authorization. Apply it only to the operations it covers.

## 12. Acceptance reporting

Every completed package reports the exact candidate and parent commit, implemented capabilities, actual qualification results, security findings, evidence fingerprints, remaining limitations, unresolved blockers, decisions requiring founder approval and the recommended next engineering package.

Distinguish implemented, locally qualified, staging-qualified, production-qualified and released capabilities. Report each at the level supported by evidence.

## 13. Product design direction

Founder-approved, permanent. Apply across the entire AFTERMARKET platform: research workspace, derivatives views, product website and any future surface. The full specification is [docs/design-system.md](docs/design-system.md).

- **Linear** is the reference for workspace architecture and interaction design: persistent sectioned navigation, a command palette, keyboard-first operation, a detail inspector beside dense lists, restrained surfaces and immediate feedback.
- **TradingView** is the reference for financial visualization and analytical experience: right-hand value scales, time and age axes, crosshair inspection with a live readout, last-value tags, candlestick and volume conventions and dense tabular data.
- **Vercel** is the reference for premium product presentation and the website experience: a typographic hero, clear primary and secondary actions, hairline-bordered grids, generous whitespace and a structured footer.
- **Stripe** is the reference for interactive product storytelling: concise narratives paired with responsive product previews and purposeful transitions.

These are references for principles only. Preserve AFTERMARKET's original identity: the segmented-A mark, the RC 02 palette, editorial typography and research tone. Do not copy third-party branding, names, logos, fonts, icons, illustrations, proprietary assets or source code into the product, and do not name the references in served assets.

Prioritize functional interactions over decoration, genuine market intelligence over illustration, professional data visualization, responsive layouts and visual consistency. Data integrity rules in section 5 govern every visual: plot observations only, never interpolate across gaps, encode state by shape or label as well as colour and never show invented values, including on marketing pages.

Design changes keep the existing security, intellectual property and deployment boundaries: the asset allowlists, the Content Security Policy (no inline styles or scripts, no remote fonts or assets), synthetic and observed separation and founder authorization gates. Visual qualification at desktop, tablet and mobile widths is part of section 7 for any candidate that changes the interface. Changing the approved identity or these references requires founder authorization. The unified workspace keeps the approved reference presentation and browser-local dark and sidebar preferences. Mandatory qualification requires Chromium, Firefox and WebKit and treats missing engines or skipped mandatory checks as failures.

## 14. Visual engineering and product films

Keep presentation independently deployable against stable documented API contracts. Do not couple visual changes to database migrations, collection, provider changes or authentication changes. Preserve working functionality and qualify affected integration boundaries.

Use https://github.com/ibelick/skills as an external reference: filming-software for shot planning and frame rendering; extract-taste and baseline-ui for visual direction; improve-ui and fixing-accessibility for verified defects; fixing-motion-performance for animation; create-design-md for design documentation. Review and pin upstream revisions and licenses before installing or executing any external skill. No automatic installation or remote script execution.

Product films require a shot list, genuine application capture, legible native-resolution footage, synchronized narration, and explicit distinction between illustrative graphics and observed data. Verify final exported video and audio streams, decode end-to-end, check speech audibility and synchronization by playback, and inspect representative frames before claiming acceptance. Do not present reused footage as newly captured or synthetic narration as human narration. Preserve private source and credentials; public distribution requires founder authorization.
