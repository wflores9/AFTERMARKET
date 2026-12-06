# Local qualification and approval policy

Run from the AFTERMARKET checkout with Node 22.16 through 22.x. Use these entry points across engineering packages. Keep package-specific evidence under the existing commit-addressed `data/qualification` directory and leave command arguments and log destinations stable.

| Purpose | Reviewed command | Approval treatment |
| --- | --- | --- |
| Reproduce dependencies | `npm ci --ignore-scripts --no-audit --no-fund --fetch-retries=0 --cache /tmp/aftermarket-npm` | Reuse existing exact approval for registry access when needed. |
| Local regression | `npm test` | Sandbox by default. |
| Build | `npm run build` | Sandbox by default. |
| Lock and history checks | `npm run security:local` | Sandbox by default. |
| Registry advisory check | `npm audit --package-lock-only --json --fetch-retries=0 --cache /tmp/aftermarket-npm` | Proposed persistent exact argument list for founder review. Standard output is JSON. |
| Cross-engine browsers | `AM_QUALIFY_BROWSERS_PATH=<private Playwright browsers directory>` (Firefox and WebKit for the pinned playwright-core) | Sandbox. Missing engines fail qualification. Set AM_QUALIFY_BROWSER_LIBS when the pinned engines require privately extracted system libraries. |
| Full acceptance | `AM_QUALIFICATION_AUTHORIZED=yes npm run qualify -- <exact candidate SHA>` | Sandbox first. If required, approve a single run of the reviewed candidate for isolated PostgreSQL, Chromium and workerd. |

A prefix match for `npm run`, `node` or a shell would let editable code inherit unrestricted access. Keep those entry points within the sandbox. An independently administered sandbox profile that grants only loopback and private temporary storage could remove the recurring runtime prompt. Its controls must be enforced by the host.

Local Git index writes and commits use the actual Git hooks and an explicitly reviewed staging manifest. Keep separate authorization for protected Git writes, remote mutations, repository visibility, external provisioning, provider activation, deployment and submissions. This proposal leaves current approval settings in place.

RC 06-N: when `npm run qualify` runs as root (for example a disposable container), the PostgreSQL step runs as the unprivileged account named by `AM_QUALIFY_PG_USER` (default `postgres`) with a private temporary directory, because `initdb` refuses root. The checkout must be readable, not writable, by that account. Qualification fails closed if no unprivileged account exists. The step `Chromium, Firefox and WebKit cross-engine and accessibility` runs `qualification/engines.mjs`.
