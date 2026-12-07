/**
 * Full publish manifest — build scripts, provenance checks and tests only.
 *
 * NOT re-exported from `@linearbits/shared/assets`: importing this pulls a
 * 346 KB JSON blob (sha256 + byte count per asset) that nothing at runtime
 * reads. Browsers get `catalog-manifest-runtime.json` via `./catalog.ts`.
 */

import catalogManifest from './catalog-manifest.json';

export type FullCatalogEntry = Readonly<{
  /** Object key under the `catalog/` prefix (includes content hash in filename). */
  key: string;
  sha256: string;
  bytes: number;
  width?: number;
  height?: number;
}>;

export type CatalogManifest = Readonly<{
  schemaVersion: 1;
  generatedAt: string;
  /** Logical path → entry. Logical paths omit the `catalog/` prefix. */
  assets: Readonly<Record<string, FullCatalogEntry>>;
}>;

export const CATALOG_MANIFEST = catalogManifest as CatalogManifest;
