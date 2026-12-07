<div align="center">

# LinearBits Core

**MIT-licensed foundational UI primitives, shared contracts, realtime client, platform SDK, credential verifier, and architecture governance toolkit in one npm workspaces monorepo.**

[![License: MIT](https://img.shields.io/badge/license-MIT-2563eb)](LICENSE)
![6 packages](https://img.shields.io/badge/packages-6-0ea5e9)
![Node 24.19+](https://img.shields.io/badge/node-%3E%3D24.19.0-16a34a)

[Packages](#packages) · [Quick Start](#quick-start) · [Workspace Commands](#workspace-commands) · [Repository Architecture](#repository-architecture) · [Contributing](CONTRIBUTING.md)

</div>

## Packages

Each directory under `packages/` is an independently versioned, MIT-licensed `@linearbits/*` library (`linearbits.kind = "lib"`) with zero application-shell dependencies.

| Package | Version | Runtime | Internal deps | Source |
| --- | --- | --- | --- | --- |
| **`@linearbits/design`** | `1.0.1` | React 18/19 + CSS tokens | None | [`packages/design`](packages/design/README.md) |
| **`@linearbits/shared`** | `1.0.1` | TypeScript / React / RN | `@linearbits/design` | [`packages/shared`](packages/shared/README.md) |
| **`@linearbits/realtime`** | `1.0.1` | React 18/19 + WebSocket | None | [`packages/realtime`](packages/realtime/README.md) |
| **`@linearbits/sdk`** | `1.0.1` | React 18/19 + Platform SDK | `@linearbits/design` | [`packages/sdk`](packages/sdk/README.md) |
| **`@linearbits/credentials-contracts`** | `1.0.1` | Zero-dep Node ESM + Solidity | None | [`packages/credentials-contracts`](packages/credentials-contracts/README.md) |
| **`@linearbits/arch-tools`** | `1.0.1` | Zero-dep Node ESM (devOnly) | None | [`packages/arch-tools`](packages/arch-tools/README.md) |

## Quick Start

```bash
git clone https://github.com/LinearBits/linear-core.git
cd linear-core
npm ci
```

Run the full verification suite (architecture gates, TypeScript checks, monorepo & package unit tests, topological ESM builds, and static catalog hub):

```bash
npm run check
```

Build and browse the static catalog & API reference hub locally at `http://127.0.0.1:4173/`:

```bash
npm run preview
```

## Workspace Commands

Run commands across the whole monorepo from the root, or scope any command to one package with `-w @linearbits/<slug>`:

| Command | What it runs |
| --- | --- |
| `npm run arch` | Enforces package metadata, `linearbits.kind = "lib"`, MIT `LICENSE` parity, lockfile version parity, broken README link checks, strict internal dependency DAG (only `shared` and `sdk` may import `@linearbits/design`), zero host-internal leaks, and zero circular runtime imports (`scripts/check-arch.mjs`). |
| `npm run typecheck` | Builds `@linearbits/design` declarations and runs `tsc --noEmit` / `node --check` across every workspace. |
| `npm test` | Runs monorepo tooling tests (`node --test test/*.test.mjs`) and every package's test suite (`vitest` / `node --test`). |
| `npm run build` | Builds compiled TypeScript packages in topological order (`design` first, then `shared`, `realtime`, `sdk`) with explicit `.js` ESM import extensions and asset copies (`scripts/build-packages.mjs`). |
| `npm run pages:build` | Generates the static catalog & per-package API/exports documentation hub in `preview/`. |
| `npm run preview` | Builds and serves the catalog hub locally at `http://127.0.0.1:4173/`. |
| `npm run pack:tarballs` | Builds in dependency order and packs all `@linearbits/*.tgz` tarballs (pass `-- --out <dir>` and/or `-- --only <slug,...>`, used by `linear-bits`'s `npm run workspace:sync`). |
| `npm run check` | Runs `arch`, `typecheck`, `test`, `build`, and `pages:build` end to end. |

### Single-package examples

```bash
npm run typecheck -w @linearbits/shared
npm test -w @linearbits/sdk
npm test -w @linearbits/credentials-contracts
npm run pack:tarballs -- --only design,sdk
```

## Repository Architecture

```text
linear-core/
├── packages/
│   ├── arch-tools/             # @linearbits/arch-tools (zero-dep boundary & OSS proof gates)
│   ├── credentials-contracts/  # @linearbits/credentials-contracts (ERC-5192 + Ed25519 verifier)
│   ├── design/                 # @linearbits/design (UI primitives & design tokens)
│   ├── realtime/               # @linearbits/realtime (WebSocket room-relay client & hooks)
│   ├── sdk/                    # @linearbits/sdk (unified platform module/addon/plugin SDK + api report)
│   └── shared/                 # @linearbits/shared (API contracts, catalog assets, blocks, billing)
├── scripts/
│   ├── lib/
│   │   ├── arch-checks.mjs
│   │   ├── import-graph.mjs
│   │   ├── packages.mjs
│   │   └── preview-html.mjs
│   ├── add-import-extensions.mjs
│   ├── build-packages.mjs
│   ├── check-arch.mjs
│   ├── pack-tarballs.mjs
│   └── preview-hub.mjs
├── test/
│   └── monorepo.test.mjs
└── tsconfig.base.json
```

### Integration with `linear-bits` and `linearbits-mobile`

`linear-bits` registers this repository in `scripts/workspace/manifest.json` under `id: "linear-core"` with `packWorkspaces` covering all six packages pinned under `packs/libs/`. From the sibling `linear-bits` checkout:

```bash
npm run workspace:sync -- --only linear-core
npm run workspace:verify -- --only linear-core --check-sync
npm run check:linearbits-sdk-api
```

`linearbits-mobile/learn` compiles shared TypeScript contracts directly from `../../linear-core/packages/shared/src`.

## License

Licensed under the [MIT License](LICENSE).
