# @linearbits/arch-tools

Zero-dependency MIT-licensed architecture governance toolkit extracted from LinearBits:

- **Layer-order & cycle detection** (`src/lib/layers.mjs`, `src/gates/check-boundaries.mjs`, `src/gates/check-slice-cycles.mjs`)
- **Production file-size ratchet** (`src/gates/check-file-size.mjs`)
- **Monorepo import-graph & package metadata checks** (`src/lib/graph.mjs`, `src/gates/monorepo.mjs`)
- **Drop-in module / plugin isolation gate** (`src/gates/check-extension-isolation.mjs`)
- **Boot import graph, styles charter, dead CSS & circular-import gates** (`src/gates/`)
- **Open-source export readiness & secret/exclusion proof** (`src/oss/check-oss-proof.mjs`)

## Verification

```bash
npm test
```
