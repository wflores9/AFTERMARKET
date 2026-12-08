# RC 09 engineering acceptance record

Branch `feat/rc09-funding-ci`. Qualified funding candidate `76119a85bd6ffac3185de50134b38109b8d65c90`. Parent of this package: `bf0c7e725878b322668279a4dddb22ed543a7e50`.

Previously qualified in RC 09 and not repeated here: Node, PostgreSQL and workerd runtimes; restricted network enforcement; genuine SOL, BTC and ETH perpetuals collection; exact funding calculations; 12 genuine hosted receipt digests; receipt persistence, deduplication and recovery; a limited single-transaction liquidation audit.

## 1. Sandbox-capable browser environment — locally qualified

- Cause of the earlier failure: Chromium refuses its sandbox as root, and the container wrapper `/usr/bin/google-chrome` adds `--no-sandbox` for root. That route is a sandbox bypass and is not used.
- Method: run the acceptance as the unprivileged `claude` account (uid 999), with a private `mktemp` home and TMPDIR, against Playwright 1.56.1 browser builds installed container-locally in `/opt/am-pw` (chromium 1194, chromium-headless-shell 1194, firefox 1495, webkit 2215).
- Verification: with `DEBUG=pw:browser`, the Chromium launch line contains no `--no-sandbox` or `--disable-setuid-sandbox` flag. `chromiumSandbox: true` remains in the script.

Reproduce from a clean checkout:

```sh
PLAYWRIGHT_BROWSERS_PATH=/opt/am-pw node node_modules/playwright-core/cli.js install chromium chromium-headless-shell firefox webkit
chmod -R a+rX /opt/am-pw
S=$(runuser -u claude -- mktemp -d)
runuser -u claude -- env HOME=$S TMPDIR=$S PLAYWRIGHT_BROWSERS_PATH=/opt/am-pw node qualification/rc09-protected-browser.mjs
```

## 2. GitHub Actions registration and permission failures — diagnosed; needs founder action

Evidence, read through the GitHub REST API on December 8, 2026:

- All 65 workflow runs ever recorded ended in `startup_failure` with zero jobs. They are all on `feat/baseline` and all fall between December 1 17:15 and 19:30 UTC.
- No run has been created since December 1 on any branch. That includes pushes to `main`, whose `ci.yml` has a matching push trigger.
- Commit `bf0c7e7` has check suites from four other GitHub Apps and none from `github-actions`.
- `rc09-funding-browser.yml` was never registered as a workflow. Only `ci.yml` (id 443470555) is registered.
- The repository Actions-permissions endpoint is not readable from this environment.

Conclusion: the workflow file is not at fault. GitHub never starts a job for this account. `startup_failure` with zero jobs, followed by no runs at all, matches an account-level block: an Actions billing or spending-limit failure (reported by the founder in earlier records), followed by Actions being disabled or locked for the repository.

Founder actions:

1. Resolve billing or the spending limit under GitHub Settings → Billing.
2. Confirm that Actions is enabled under the repository's Settings → Actions → General.
3. Push `feat/rc09-funding-ci` again so the push trigger registers the workflow. `workflow_dispatch` works only once the file exists on the default branch.

## 3. Authenticated desktop and mobile acceptance — locally qualified

`qualification/rc09-protected-browser.mjs` now runs the mandatory engines (Chromium, Firefox and WebKit) at 1440×900 and 390×844. Firefox has no `isMobile` emulation, so its mobile pass uses the mobile viewport with touch only.

Each pass checks:

- Access-JWT rejection before authentication.
- Owner unlock with the private token.
- `/api/derivatives` returns 200 in observed mode.
- The owner-unlocked state is shown.
- No horizontal overflow.

Result: 6 of 6 passed, with no skips. `npm test` passed 203 of 203. The CI workflow now installs all three engines with their system dependencies.

## Hosted collection verification (read-only, December 8, 2026 04:01 UTC)

Access was through the Cloudflare MCP connector on account AFTERMARKET. The connector can list Workers, read Worker source and query D1. It has no tool to upload versions, deploy, roll back or read secret names.

**Workers present:**
- `research`, `research-data` and `terminal`: preserved.
- `aftermarket-jupiter-qualification`, created 2026-12-07: predates this package.
- `aftermarket-access-probe`, created 2026-12-03: predates this package.

**D1 `aftermarket-competition-replay` (`f86abc6c-aaf2-42e6-b99a-16f8ea2b1c62`):**
- 122 `native_receipt` rows: SOL 44, BTC 39, ETH 39.
- Observed from 2026-12-05T04:08:43Z to 2026-12-08T04:00:37Z, across 45 slots up to 478849075.
- All 122 are `velocity-onchain` and finalized. Each stored digest equals its payload digest, and no row has a digest conflict.
- None carries a liquidation metric.

**Independent check of the latest batch (slot 478849075):**
- Recomputing with `src/derivatives.mjs` `evidence()` reproduces both digests for all three markets:
  - SOL `5a02b13c…bf74`
  - BTC `dd0718f9…281f`
  - ETH `699877b2…731a`
- Public Solana RPC `getBlockTime(478849075)` returns 1796702437, which is 2026-12-08T04:00:37Z and equals `observedAt`.
- Finalized `getMultipleAccounts` shows all three market accounts owned by `vELoC1audYbSYVRXn1vPaV8Axoa9oU6BYmNGZZBDZ1P`, each 1560 bytes.

**Deployed `research-data` source** already contains the protocol-funding receipt fields (`protocolFunding`, `fundingAt`). It contains no Jupiter collection and no liquidation collection.

## 4–7. Hosted deployment, Jupiter, hosted liquidation, hosted verification and rollback — blocked

These items need authenticated Cloudflare API access to:

- read the deployed `research`, `research-data` and `terminal` versions and the secret names (values are never read);
- upload a candidate version;
- run the hosted checks;
- keep `research-data` version `da09590d-46cd-480a-8650-52f2c01a48ca` as the rollback target.

The connector above cannot upload, deploy or read secret names, and this environment has no Cloudflare API token. Following the restriction on new credentials, the founder's existing Cloudflare API token must be supplied through the environment's network-secret form for `api.cloudflare.com`. It is never pasted into chat or committed.

Jupiter has not been wired into the hosted collector (`edge/observed/data.mjs`). That integration depends on the exact secret name bound on `research-data`, which can be confirmed only through that API access. Nothing was deployed, and no hosted result is claimed.
