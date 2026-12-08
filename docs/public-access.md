# AFTERMARKET public access: deployment record

Status: **deployed to production and verified live without authentication** on 2026-12-08. Founder authorization: "APPROVED — AFTERMARKET PUBLIC ACCESS."

**Public URL:** https://research.blockchain-d7e.workers.dev/

## What changed

### Routing (research Worker)

| Path | Who | Data origin | Rate-limit key |
| --- | --- | --- | --- |
| `/`, static assets | everyone | none | none |
| `/api/account`, `/api/coverage`, `/api/derivatives(/history)` | everyone | `http://public.internal` | `public:<client IP>` (and `public-coverage` for coverage) |
| `/api/admin/*` | owner only | `http://research.internal` | `aftermarket-owner` |
| `/api/atlas`, `/api/autopsy`, `/api/studio`, `/api/intelligence` | everyone | none | 503 (no observed lifecycle dataset) |

- Requests to `/api/admin/*` must pass Cloudflare Access at the edge. The Worker then validates the Access JWT itself: its signature, its audience and the owner identity. A request without a valid token gets 403.
- On the public path, `/api/account` returns a signed-out public profile: `researchAccess: "public"`, `publicSources: ["velocity-onchain"]`, and the excluded sources.
- The frontend recognises that profile and shows `Public access · Finalized on-chain replay`.

### Data boundary (research-data Worker)

The public origin serves only rows with `source = velocity-onchain` **and** `finality = finalized`. That is protocol account state, decoded from finalized Solana slots.

These provider-licensed inputs are excluded from the public origin:
- Jupiter spot;
- Jupiter prediction;
- provider-discovered liquidations.

The public coverage view adds the limitation "Public view excludes provider-licensed inputs". It reports `collector: active | inactive` based on whether every market has a receipt no more than 2 hours old.

research-data stays private: its workers.dev route returns 404, and it is reachable only through the `RESEARCH_DATA` service binding.

### Production versions

| Worker | Before (rollback) | After |
| --- | --- | --- |
| `research-data` | `80eb517d` | `b3fe3a44` (deployment `d0a8ec39`) |
| `research` | `dbcecac7-2463-413b-a4ec-f8b64594e60b` | `c24ce7ee-e1b4-4d96-9340-4dc1a95c4114` (deployment `15d1c56c`) |

- Candidate commit: `b7047cc`.
- research `worker.mjs` sha256 `8f0652b7…6ccc`; research-data `data.mjs` sha256 `01e86ac9…6dc4`; `terminal.js` sha256 `d6247ee8…0b6a`.
- Every binding was carried over unchanged. The owner secret was kept with `keep_bindings`, not re-entered.
- No new Workers, credentials, routes or spending.

### Cloudflare Access

| App | Before | After |
| --- | --- | --- |
| `AFTERMARKET Research - Owner Only` (`decfb189…`, AUD `f98011b7…`) | whole host | `research.blockchain-d7e.workers.dev/api/admin` only; policy, AUD and owner requirement unchanged |
| `AFTERMARKET Research - Public` (`0ece8297…`) | n/a | whole host, policy `bypass` / `everyone` |

The more specific `/api/admin` app takes precedence over the host-wide public app. The account-wide `All Workers` app is unchanged.

## Live acceptance (unauthenticated, 2026-12-08)

**Edge and API checks:**

| Check | Result |
| --- | --- |
| `/`, `/terminal.js`, `/terminal.css` | 200, no redirect |
| `/api/account`, `/api/coverage`, `/api/derivatives` | 200 |
| `/api/admin/account`, `/api/admin/coverage`, `/api/admin/derivatives` | 302 to Cloudflare Access |
| `/api/admin/account` with a forged `Cf-Access-Jwt-Assertion` | 302 (stopped at the edge) |
| `research-data.blockchain-d7e.workers.dev` | 404 |

**Data boundary:**
- `/api/derivatives` contains 54 `source` fields, all `velocity-onchain`. Every finality field reads `finalized`.
- No `jupiter-spot`, `jupiter-prediction` or `velocity-liquidation` appears in the derivatives or coverage payloads.

**Coverage:**
- `access: public`, `collector: active`.
- SOL-PERP 70 receipts, BTC-PERP 65, ETH-PERP 65. Latest observation 2026-12-08T17:30:38Z.

**Security headers on `/`:**
- CSP: `default-src 'none'; script-src 'self'; img-src 'self'; style-src 'self'; connect-src 'self'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'`.
- `Strict-Transport-Security: max-age=31536000`.
- `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: no-referrer`.
- `Permissions-Policy`: camera, microphone and geolocation disabled.
- `Cache-Control: no-store`.

### Browser acceptance

[`qualification/public-hosted-acceptance.mjs`](../qualification/public-hosted-acceptance.mjs) ran against production with no credentials. Result: **9/9 passed, 0 failures**.

| Engine | 1366 desktop | 820 tablet | 390 mobile |
| --- | --- | --- | --- |
| Chromium | pass | pass | pass |
| Firefox | pass | pass | pass |
| WebKit | pass | pass | pass |

Each view asserts:
- HTTP 200 with no Access redirect;
- the public status line;
- SOL, BTC and ETH all offered (segmented control on desktop and tablet, the Instrument select on mobile);
- a live switch to BTC-PERP via **Read derivatives** that renders;
- no licensed-source or owner text;
- no horizontal overflow;
- no page errors, console errors, CSP violations or failed requests.

Evidence sha256:
- script `3830f2ab…b57b`;
- result log `0bad175d…07b1`;
- screenshots, retained outside Git:

| Engine | Desktop | Tablet | Mobile |
| --- | --- | --- | --- |
| Chromium | `533d11f0…9c11` | `1c9a73d8…0a9a` | `84680a56…26b7` |
| Firefox | `c29c3eed…d8d7` | `cfbeaebc…abbf` | `0f2ea76f…7fc9` |
| WebKit | `8c90f145…fb4c` | `19094f56…e29f` | `f0577a1b…c64f` |

Reproduce:

```
PLAYWRIGHT_BROWSERS_PATH=<pinned browsers> AM_EVIDENCE_DIR=<dir> node qualification/public-hosted-acceptance.mjs
```

Set `AM_FIREFOX_PROFILE` only behind a TLS-inspecting proxy. It names an NSS profile that trusts that proxy's CA.

Two notes on how these checks behave:
- **WebKit console message.** WebKit logs one CSP "refused to apply a stylesheet" message, only while Playwright takes a screenshot. It comes from Playwright's own style injection under the strict CSP. It is absent before the screenshot, absent on a blank page with the same CSP, and no DOM `securitypolicyviolation` event fires. The script reports it separately as `screenshotOnlyConsole` and does not count it as an application error.
- **Firefox trust store.** Firefox ran with a profile that trusts the sandbox proxy CA. TLS verification stayed on.

## Limitations

- **No zone-level protection.** workers.dev has no zone, so there are no zone WAF rules or managed rulesets. The platform's automatic DDoS mitigation applies. A custom domain on a zone is needed for WAF rules, and that is a founder decision because it means new infrastructure.
- **Live 429 not observed.** This sandbox leaves through a rotating egress IP pool (a new IP per request), so the per-IP public limit (60 per 60 s) never tripped across 225 requests. The key derivation is covered by `test/observed-routing.test.mjs` and the integration harness. The Workers rate-limit binding is also per-location and eventually consistent.
- **Owner path not exercised live.** No owner Access session is available here. Edge gating (302) and Worker-side rejection (403 without a valid owner JWT; harness) are verified.
- **Retention cut-off.** The retention approval expires 2026-12-08T21:00Z. Collection then stops by design. The public replay will then show older receipts and `collector: inactive`.
- **Spot and liquidation.** Spot collection is still `unavailable` on hosted Workers. Liquidation collection is still disabled. Neither is public in any case.
- **Founder confirmation needed.** The classification of finalized on-chain protocol state as publicly distributable needs founder confirmation.
- **Brand wordmark clipped.** In the desktop sidebar at 1366 px the wordmark is clipped ("AFTERMARKE"). This is cosmetic, comes from the existing stylesheet, and was not changed in this package.
- **Not merged.** `main` is not merged. Pre-existing Workers were left in place.

## Rollback

Rollback takes three steps, each independent and each a single API call:

1. **research:** deploy `dbcecac7-2463-413b-a4ec-f8b64594e60b` at 100 %.
2. **research-data:** deploy `80eb517d` at 100 %. This is optional, because the public origin is additive.
3. **Access:** set the `decfb189…` app's domain and destination back to `research.blockchain-d7e.workers.dev`, then delete app `0ece8297…`.

The original app definition was saved before the change.
