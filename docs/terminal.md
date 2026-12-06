# BASH 03 — Market Atlas, local research preview
Product direction: age-aligned, as-of reproducible, coverage-first analysis rather than a trading screener. Existing competitors already offer lifecycle and cohort research; do not claim market-first status. The proposed differentiation is the combined research workflow.

Competitive references reviewed December 1, 2026:
- https://bitquery.io/investigations/solana-launchpad-year
- https://dune.com/fomo_analytics/pumpdotfun-insights
- https://memefees.com/stats
- https://nirholas.github.io/pulse/
- https://birdeye.so/data-api/skills/skill-launchpad-trending

Implemented: local HTTP server, five-age cohort matrix, historical cutoff, measure switching, evidence inspector, mint-linked pool dossier, responsive editorial UI, no external scripts or fonts, bounded read-only SQLite snapshot. No fake market data. A missing database is an explicit unavailable state. A pool is not a token, activity is not survival. Each cell distinguishes missing from immature and displays coverage. Cohort report uses provider-reported identities and current methodology. No public deployment.

Run npm test and npm run terminal using Node 22.16+; preview binds to 127.0.0.1:4173 only. Use the authorized local database, never public redistribution before rights approval. Date cutoff means UTC end-of-day; use blank for current time. Full mint address search does not restrict the reference cohort universe. Exact-age cross-pool benchmarking, token launch discovery, automated ingestion, source verification, production storage, lifecycle charts, authentication, premium entitlements, exports, billing and browser accessibility/device qualification remain pending. No new paid services provisioned. Hosted CI unavailable due to founder-reported billing issue. New tests are written; execution and integrated qualification must be verified before release.

Free/premium product boundary proposal: free current atlas and evidence; paid advanced historical replay, saved comparisons, scheduled research and commercial exports only where licensing permits. No active paywall.

RC 06-M (December 5, 2026): the terminal and product page adopt the permanent [product design specification](design-system.md): workspace shell with sectioned sidebar, command palette and Evidence Desk inspector; shared observation chart engine (crosshair, scales, keyboard cursor, candles), no interpolation; and the product presentation page. Asset allowlists and CSP are unchanged.
