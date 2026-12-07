/**
 * Public catalog CDN for Learn / Memory scene art.
 *
 * Bytes live in R2. Learn serves them at same-origin `/catalog/…` (the hub
 * proxies to the assets Worker workers.dev URL). Git keeps the hashed key map;
 * the browser gets only the slim runtime slice (`catalog-manifest-runtime.json`).
 * The full manifest — sha256 and byte counts per asset — is build-time
 * provenance and lives behind `@linearbits/shared/assets/catalog-manifest-full`
 * so it never reaches a bundle.
 */

import runtimeManifest from './catalog-manifest-runtime.json';
import roomOverrides from './memory-room-local-overrides.json';
import type { CatalogLogicalPath } from './catalog-paths.generated';
import { assetsBaseUrl } from './catalog-url';

export type { CatalogLogicalPath } from './catalog-paths.generated';
export { ASSETS_LOCAL_BASE, ASSETS_PROD_BASE } from './config';
export { assetsBaseUrl, sameOriginCatalogUrl } from './catalog-url';

/**
 * Optional local stand-in from `npm run assets:serve` (port 4390).
 * Set `VITE_ASSETS_URL=http://localhost:4390` only when authoring webps
 * that are not yet published — after eviction, default to same-origin `/catalog`.
 */
export type CatalogEntry = Readonly<{
  /** Object key under the `catalog/` prefix (includes content hash in filename). */
  key: string;
  width?: number;
  height?: number;
}>;

/** `[hash12, width, height]` — 0 means the publisher could not read a dimension. */
type RuntimeRow = readonly [hash: string, width: number, height: number];

const RUNTIME_ASSETS = runtimeManifest.assets as unknown as Readonly<Record<string, RuntimeRow>>;
const ROOM_OVERRIDES = roomOverrides.assets as Readonly<Record<string, { file: string; catalogHash: string }>>;

export const CATALOG_GENERATED_AT: string = runtimeManifest.generatedAt;

/**
 * Every published key is `<stem>.<hash12><ext>` of its own logical path, so the
 * runtime map stores only the hash. `writeCatalogManifestRuntime` in
 * scripts/assets-publish.mjs throws if an asset ever breaks that convention.
 */
function buildEntry(logicalPath: string, row: RuntimeRow): CatalogEntry {
  const [hash, width, height] = row;
  const dot = logicalPath.lastIndexOf('.');
  const key =
    dot === -1
      ? `${logicalPath}.${hash}`
      : `${logicalPath.slice(0, dot)}.${hash}${logicalPath.slice(dot)}`;
  return {
    key,
    ...(width ? { width } : {}),
    ...(height ? { height } : {}),
  };
}

// Rebuilding is cheap, but `catalogEntry` is called per room / per plate inside
// render paths, so hold the resolved objects rather than reallocating each time.
const entryCache = new Map<string, CatalogEntry>();

/** True when a logical catalog path has a committed manifest entry. */
export function hasCatalogAsset(logicalPath: string): boolean {
  return Object.prototype.hasOwnProperty.call(RUNTIME_ASSETS, logicalPath);
}

export function catalogEntry(logicalPath: string): CatalogEntry | null {
  const cached = entryCache.get(logicalPath);
  if (cached) return cached;
  // Own-key check: a plain index let `constructor` / `toString` resolve to
  // Object.prototype members and come back as a bogus entry.
  if (!hasCatalogAsset(logicalPath)) return null;
  const row = RUNTIME_ASSETS[logicalPath];
  if (!row) return null;
  const entry = buildEntry(logicalPath, row);
  entryCache.set(logicalPath, entry);
  return entry;
}

/** Logical paths present in the runtime manifest, in publish order. */
export function catalogLogicalPaths(): readonly string[] {
  return Object.keys(RUNTIME_ASSETS);
}

/** Locally staged room art is a Learn development preview until catalog publication. */
export function localMemoryRoomOverrideUrl(logicalPath: string): string | null {
  if (!import.meta.env.DEV || !hasCatalogAsset(logicalPath)) return null;
  const row = ROOM_OVERRIDES[logicalPath];
  return row && /^[a-f0-9]{64}\.(webp|png)$/.test(row.file) && /^[a-f0-9]{64}$/.test(row.catalogHash) && row.catalogHash.slice(0, 12) === RUNTIME_ASSETS[logicalPath]?.[0]
    ? `/assets/memory-room-designer/${row.file}`
    : null;
}

/**
 * Absolute URL for a catalog object.
 *
 * @param logicalPath e.g. `memory-scenes/algorithms-house/two-pointers.webp`
 * @returns full CDN URL, or null when the path is missing from the manifest
 */
export function catalogAssetUrl(logicalPath: string | CatalogLogicalPath): string | null {
  const entry = catalogEntry(logicalPath);
  if (!entry) return null;
  const local = localMemoryRoomOverrideUrl(logicalPath);
  if (local) return local;
  const base = assetsBaseUrl();
  const key = entry.key.replace(/^\/+/, '');
  return `${base}/catalog/${key}`;
}

/** Like {@link catalogAssetUrl} but throws when the path is unknown (app boot invariants). */
export function requireCatalogAssetUrl(logicalPath: string | CatalogLogicalPath): string {
  const url = catalogAssetUrl(logicalPath);
  if (!url) {
    throw new Error(`catalog asset missing from manifest: ${logicalPath}`);
  }
  return url;
}
