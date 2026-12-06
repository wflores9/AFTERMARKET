# Repository publication review

## Release inventory

The intended public tree contains source, demo assets, documentation, tests, inert configuration examples and lockfile metadata. The qualification pipeline scans local refs and reflogs for credential signatures and sensitive filenames. Generated bundles, screenshots, manifests, raw market records, databases, cloud settings and operational files stay out of the Git index. Before publishing, verify exact refs and repeat the scan with an independent maintained scanner. Never resolve a finding by deleting its latest-file occurrence alone. Rotate exposed keys and review historical objects before visibility changes.

Use a clean exact checkout with Node 22.16–22.x and npm ci --ignore-scripts. The browser demo needs no secrets. Leave .env.example as a field guide and inject authorized operational secrets from protected environments. No third-party provider payload is part of the committed demo. Review the PNG publication set for sensitive information even though all qualification captures use controlled fixtures.

## Licensing decision

The repository has no current license grant. Public visibility exposes history and permits GitHub viewing and forking under the platform terms. It does not make the work open source. Obtain founder confirmation of rights in source, brand assets and contributor changes. A permissive license such as MIT is a candidate for original source once rights are confirmed, with data rights and AFTERMARKET marks treated separately. No license is applied in this package. [GitHub licensing guidance](https://docs.github.com/en/repositories/managing-your-repositorys-settings-and-features/customizing-your-repository/licensing-a-repository)

Review locked dependency license declarations and notices before distributing bundles. Registry metadata can be incomplete and does not replace license texts and provenance. Preserve required notices. The local archive scan and npm advisory check are recorded with acceptance evidence. Confirm the exact publication inventory and approved license with the founder before repository publication or visibility changes.

## Competition readiness

The submissions share the engineering platform and have distinct new feature scopes, provider boundaries and demonstrations. Confirm shared-repository eligibility and the required public artifacts with each organizer only after founder authorization. Keep synthetic proof and live evidence clearly separated. Approve source publication, provider data use, hosting and submission independently.

[Solana package](submissions/solana-derivatives.md) · [CoinGecko package](submissions/coingecko-lifecycle.md)
