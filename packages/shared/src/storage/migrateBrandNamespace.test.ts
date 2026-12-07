import { afterEach, describe, expect, it } from 'vitest';
import { migrateBrandStorageNamespace } from './migrateBrandNamespace';

/** Minimal in-memory Storage for migration tests. */
function memoryStore(initial: Record<string, string> = {}): Storage {
  const map = new Map<string, string>(Object.entries(initial));
  const store: Storage = {
    get length() {
      return map.size;
    },
    clear() {
      map.clear();
    },
    getItem(key: string) {
      return map.has(key) ? map.get(key)! : null;
    },
    key(index: number) {
      return [...map.keys()][index] ?? null;
    },
    removeItem(key: string) {
      map.delete(key);
    },
    setItem(key: string, value: string) {
      map.set(key, String(value));
    },
  };
  return store;
}

describe('migrateBrandStorageNamespace', () => {
  afterEach(() => {
    // no shared localStorage; tests inject their own store
  });

  it('copies algo-moves / algomoves / jobtrace keys into linear-pad namespaces', () => {
    const store = memoryStore({
      'algo-moves:theme': 'dark',
      'algomoves:room-pid:abc': '1',
      'jobtrace.games.score': '42',
      'unrelated:keep': 'yes',
    });

    migrateBrandStorageNamespace(store);

    expect(store.getItem('linear-pad:theme')).toBe('dark');
    expect(store.getItem('linear-pad:room-pid:abc')).toBe('1');
    expect(store.getItem('linear-pad.games.score')).toBe('42');
    expect(store.getItem('unrelated:keep')).toBe('yes');
    expect(store.getItem('algo-moves:theme')).toBeNull();
    expect(store.getItem('algomoves:room-pid:abc')).toBeNull();
    expect(store.getItem('jobtrace.games.score')).toBeNull();
    expect(store.getItem('linear-pad:brand-namespace-migrated')).toBeTruthy();
  });

  it('does not clobber values already written under the new namespace', () => {
    const store = memoryStore({
      'algo-moves:theme': 'legacy',
      'linear-pad:theme': 'newer',
    });

    migrateBrandStorageNamespace(store);

    expect(store.getItem('linear-pad:theme')).toBe('newer');
    expect(store.getItem('algo-moves:theme')).toBeNull();
  });

  it('is a no-op after the sentinel is set', () => {
    const store = memoryStore({
      'linear-pad:brand-namespace-migrated': '2026-01-01T00:00:00.000Z',
      'algo-moves:theme': 'should-stay',
    });

    migrateBrandStorageNamespace(store);

    expect(store.getItem('algo-moves:theme')).toBe('should-stay');
    expect(store.getItem('linear-pad:theme')).toBeNull();
  });
});
