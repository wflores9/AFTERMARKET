# Competition release preparation

## Reproduce the candidate

Use Node 22.16 through 22.x and install the locked dependencies with lifecycle scripts disabled. Run the [commit-pinned qualification entry point](local-qualification.md) on a clean checkout. Its JSON and PNGs are generated under `data/qualification`. The README gives the credential-free local demonstration steps. Keep the evidence and deployment artifact outside Git until the contents and target are approved.

## Synthetic public Worker

The public artifact comes from `AM_BUILD_PROFILE=public-demo npm run build`. The qualification pipeline performs this build last and exercises it with workerd. Preserve the full `.cloudflare/output/v1/workers/default` output with a SHA-256 file inventory. Compare the generated Worker name, binding set and asset routing with the qualified candidate before deployment.

- Target only `aftermarket-public-demo` on a founder-approved hostname. Require Worker-first static assets, the public rate limiter, synthetic mode and disabled observed, redistribution and private research controls.
- Keep the asset inventory limited to terminal assets. Reject credentials, private bindings, database and provider configuration, and any source fixture containing observed data. Do not reuse staging artifacts.
- After separate deployment approval, inspect Cloudflare's rendered configuration and run a read-only canary. Check the home page, labeled synthetic APIs, cache and security headers, denied private paths and mutation rejection. Review redaction and routing before opening traffic. If a check fails, close public routing or restore the prior approved Worker version. Keep provider activation and staging credentials out of this rollout.
- Local workerd verifies the bundle and application behavior. Host routing, managed rate-limit behavior and deployed observability require stage-specific qualification. [Cloudflare Worker asset routing](https://developers.cloudflare.com/workers/static-assets/binding/)

## Publication and licensing review

Confirm ownership of source, interface artwork and contributions before granting a license. The source tree has no project license grant. A public GitHub repository permits viewing and forking under GitHub terms, while an explicit license controls additional reuse rights. If the founder chooses a permissive code license, approve its exact text, attribution and treatment of brand assets. Provider contracts and competition data rights require separate decisions. [GitHub licensing guidance](https://docs.github.com/en/repositories/managing-your-repositorys-settings-and-features/customizing-your-repository/licensing-a-repository)

Review the locked package declarations, applicable license texts and notices for any redistributed bundle. Publish only the exact reviewed refs after checking credentials and restricted data across their history. Review the remote ref inventory at the separately approved publication gate. Local history evidence covers this checkout, including locally present remote-tracking refs and reflogs. Keep private qualification diagnostics, databases, backups and observed payloads out of the public tree.

## Submission packages

- [Solana Derivatives](submissions/solana-derivatives.md) targets the main analytics track and describes the new research work, its synthetic demonstration and evidence boundaries. Choose desktop Funding Intelligence and Basis Monitor, plus mobile Stress Lab.
- [CoinGecko Long Tail](submissions/coingecko-lifecycle.md) targets one track and describes the distinct work from December 1. Choose desktop Long Tail Atlas and Long Tail Cohorts. The track calls for a live demo, public repository and a publicly viewable video up to three minutes. Add the two reviewed captures to the approved public README and record the video from the prepared script. Ask the organizer whether a synthetic public demo paired with separately qualified CoinGecko use satisfies the track.

Shared repository eligibility, the precise portal cutoffs and data entitlements need confirmation before submission. Synthetic evidence qualifies the software demonstration. Treat live provider operation, data display rights, observed results and traction as separate evidence gates. Keep CoinGecko entitlements and records outside the Solana Derivatives package.

## Founder gate

Review the exact candidate and evidence bundle before authorizing any public Worker deployment, repository publication, live provider activation or competition submission. Decide the source license and target hostname, confirm the intended remote refs, and resolve event-specific requirements and data rights. Each authorization applies only to its named operation.
