/**
 * @vitest-environment happy-dom
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  ASSETS_LOCAL_BASE,
  ASSETS_PROD_BASE,
  assetsBaseUrl,
  catalogAssetUrl,
  sameOriginCatalogUrl,
  catalogEntry,
  catalogLogicalPaths,
  hasCatalogAsset,
  requireCatalogAssetUrl,
} from './catalog';
import { CATALOG_LOGICAL_PATHS } from './catalog-paths.generated';
import { CATALOG_MANIFEST } from './catalog-manifest-full';
import {
  listCatalogByPrefix,
  memorySceneLogicalPath,
  mindMapMemoryLogicalPath,
  problemHeroLogicalPath,
  problemHeroUrl,
} from './catalogHelpers';

describe('catalog assets', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('exports a v1 manifest with assets map', () => {
    expect(CATALOG_MANIFEST.schemaVersion).toBe(1);
    expect(typeof CATALOG_MANIFEST.generatedAt).toBe('string');
    expect(CATALOG_MANIFEST.assets).toBeTypeOf('object');
    expect(Object.keys(CATALOG_MANIFEST.assets).length).toBeGreaterThan(500);
  });

  it('uses VITE_ASSETS_URL when set', () => {
    vi.stubEnv('VITE_ASSETS_URL', 'https://cdn.example.test/');
    expect(assetsBaseUrl()).toBe('https://cdn.example.test');
  });

  it('defaults to same-origin /catalog when env is unset or still names the prod CDN', () => {
    vi.stubEnv('VITE_ASSETS_URL', '');
    vi.stubGlobal('location', { hostname: 'localhost', protocol: 'http:' });
    expect(assetsBaseUrl()).toBe('');
    vi.stubEnv('VITE_ASSETS_URL', ASSETS_PROD_BASE);
    expect(assetsBaseUrl()).toBe('');
  });

  it('allows an explicit local authoring override', () => {
    vi.stubEnv('VITE_ASSETS_URL', ASSETS_LOCAL_BASE);
    expect(assetsBaseUrl()).toBe(ASSETS_LOCAL_BASE);
  });

  it('resolves a known logical path to /catalog/<hashed-key>', () => {
    const logical = Object.keys(CATALOG_MANIFEST.assets)[0];
    expect(logical).toBeTruthy();
    expect(hasCatalogAsset(logical!)).toBe(true);
    const entry = CATALOG_MANIFEST.assets[logical!]!;
    const url = catalogAssetUrl(logical!);
    expect(url).toBe(`/catalog/${entry.key}`);
    expect(requireCatalogAssetUrl(logical!)).toBe(url);
  });

  it('rewrites historical CDN catalog URLs onto this origin', () => {
    expect(
      sameOriginCatalogUrl(
        'https://assets.linearbits.com/catalog/memory-scenes/core/memory-house-exterior.webp',
      ),
    ).toBe('/catalog/memory-scenes/core/memory-house-exterior.webp');
    expect(sameOriginCatalogUrl('/catalog/already-local.webp')).toBe('/catalog/already-local.webp');
  });

  it('returns null for unknown logical paths', () => {
    expect(catalogAssetUrl('memory-scenes/does-not-exist.webp')).toBeNull();
    expect(() => requireCatalogAssetUrl('memory-scenes/does-not-exist.webp')).toThrow(
      /missing from manifest/,
    );
  });

  it('rebuilds every published key from the slim runtime manifest', () => {
    // The browser ships only `[hash12, width, height]` per path; if a publish
    // ever writes a key that is not `<stem>.<hash><ext>`, every URL built from
    // it 404s. Cross-check the whole set against the full manifest.
    const mismatches: string[] = [];
    for (const [logicalPath, full] of Object.entries(CATALOG_MANIFEST.assets)) {
      const runtime = catalogEntry(logicalPath);
      if (runtime?.key !== full.key) {
        mismatches.push(`${logicalPath}: ${runtime?.key ?? 'missing'} !== ${full.key}`);
      }
      if ((runtime?.width ?? 0) !== (full.width ?? 0)) mismatches.push(`${logicalPath}: width`);
      if ((runtime?.height ?? 0) !== (full.height ?? 0)) mismatches.push(`${logicalPath}: height`);
    }
    expect(mismatches).toEqual([]);
    expect(catalogLogicalPaths().length).toBe(Object.keys(CATALOG_MANIFEST.assets).length);
  });

  it('keeps generated logical paths in sync with the manifest', () => {
    expect([...CATALOG_LOGICAL_PATHS].sort()).toEqual(
      Object.keys(CATALOG_MANIFEST.assets).sort(),
    );
  });

  it('builds convention paths and resolves known problem heroes', () => {
    expect(memorySceneLogicalPath('algorithms-house', 'two-pointers')).toBe(
      'memory-scenes/algorithms-house/two-pointers.webp',
    );
    expect(problemHeroLogicalPath('arrays', 'two-sum')).toBe(
      'memory-scenes/problems/arrays/two-sum.webp',
    );
    expect(mindMapMemoryLogicalPath('arrays', 'sweep')).toBe(
      'mind-map-memory/realistic/arrays__sweep.webp',
    );
    expect(problemHeroUrl('arrays', 'two-sum')).toMatch(
      /^\/catalog\/memory-scenes\/problems\/arrays\/two-sum\.[a-f0-9]{12}\.webp$/,
    );
    const arrays = listCatalogByPrefix('memory-scenes/problems/arrays/');
    expect(arrays.length).toBeGreaterThan(10);
    expect(arrays.every((row) => row.logicalPath.startsWith('memory-scenes/problems/arrays/'))).toBe(
      true,
    );
  });

  it('preserves publication order for indexed prefix matches and boundary misses', () => {
    for (const prefix of ['', 'memory-scenes/problems/arrays/', 'learn-scenes/', '~missing', '  memory-scenes/  ']) {
      expect(listCatalogByPrefix(prefix).map((entry) => entry.logicalPath)).toEqual(
        catalogLogicalPaths().filter((path) => path.startsWith(prefix.trim())),
      );
    }
  });
});
