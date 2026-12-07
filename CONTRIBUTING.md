# Contributing to LinearBits Core

Thank you for helping improve the LinearBits foundational MIT libraries, SDK, contracts, and architecture tools.

## Propose a change

1. Fork the repository and branch from `main`.
2. Install Node.js `24.19.0` or later (see `.nvmrc`).
3. Run `npm ci` at the repository root.
4. Edit sources under `packages/<slug>/`.
5. Run verification:
   - Single package: `npm run build -w @linearbits/design && npm run typecheck -w @linearbits/<slug> && npm test -w @linearbits/<slug>`
   - Full repository: `npm run check`
   - Live local catalog hub: `npm run preview`
6. When changing `@linearbits/sdk` exports, also run `npm run check:linearbits-sdk-api` from `linear-bits` and update `packages/sdk/api/linearbits-sdk.api.d.ts` only for reviewed changes.
7. Open a pull request that states what changed, why, and how you verified it.

## Ground rules

- Keep every package free of host application imports (`@/`, `@erp/`, `@job/`, `@linearbits/web`).
- Respect the strict internal dependency DAG: only `packages/shared` and `packages/sdk` may import `@linearbits/design`; all other sibling imports are forbidden (`npm run arch` enforces this).
- Never commit per-package `dev-packs/` or `package-lock.json` files; internal packages resolve directly through npm workspaces.
- LinearBits consumes pinned `.tgz` tarballs synced from this repository (`packs/libs/` in `linear-bits`), so changes reach consumers after a maintainer runs `npm run workspace:sync`.

## License of contributions

By submitting a contribution you agree that it is licensed under the [MIT License](LICENSE), the license of this repository.

## Conduct and security

Everyone taking part follows the [Code of Conduct](CODE_OF_CONDUCT.md). Report security problems privately as described in [SECURITY.md](SECURITY.md), not in a public issue.
