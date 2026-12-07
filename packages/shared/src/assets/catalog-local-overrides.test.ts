import { afterEach, expect, it, vi } from 'vitest';
import { catalogAssetUrl, localMemoryRoomOverrideUrl } from './catalog';

const path = 'memory-scenes/problems/arrays/two-sum.webp';
const file = `${'a'.repeat(64)}.webp`;

vi.mock('./memory-room-local-overrides.json', () => ({
  default: { schemaVersion: 1, assets: {
    'memory-scenes/problems/arrays/two-sum.webp': { file: `${'a'.repeat(64)}.webp`, catalogHash: 'b'.repeat(64) },
    'memory-scenes/problems/arrays/stale.webp': { file: `${'a'.repeat(64)}.webp`, catalogHash: 'd'.repeat(64) },
  } },
}));
vi.mock('./catalog-manifest-runtime.json', () => ({
  default: { generatedAt: 'test', assets: {
    'memory-scenes/problems/arrays/two-sum.webp': ['b'.repeat(12), 1280, 720],
    'memory-scenes/problems/arrays/stale.webp': ['c'.repeat(12), 1280, 720],
  } },
}));

afterEach(() => vi.unstubAllEnvs());

it('shows staged Memory Room art in local Learn and retains the published URL in releases', () => {
  vi.stubEnv('DEV', true);
  expect(localMemoryRoomOverrideUrl(path)).toBe(`/assets/memory-room-designer/${file}`);
  expect(catalogAssetUrl(path)).toBe(`/assets/memory-room-designer/${file}`);
  expect(localMemoryRoomOverrideUrl('memory-scenes/problems/arrays/stale.webp')).toBeNull();
  expect(catalogAssetUrl('memory-scenes/problems/arrays/stale.webp')).toBe('/catalog/memory-scenes/problems/arrays/stale.cccccccccccc.webp');

  vi.stubEnv('DEV', false);
  expect(localMemoryRoomOverrideUrl(path)).toBeNull();
  expect(catalogAssetUrl(path)).toMatch(/^\/catalog\/memory-scenes\/problems\/arrays\/two-sum\.[a-f0-9]{12}\.webp$/);
});
