/**
 * One-time localStorage key migration for the Linear Pad rebrand.
 *
 * The apps historically namespaced persisted keys under the old brands
 * (`algo-moves:`, `algomoves:`, `jobtrace.`). This copies any such keys to the
 * `linear-pad` namespace and removes the originals, so users keep their saved
 * data after the rename. Guarded by a sentinel key, so it is a no-op after the
 * first successful run and safe to call on every boot.
 */

/**
 * Set once migration completes so subsequent boots skip the scan. Readers that
 * record their own one-shot migrations check it first, so a key renamed after
 * them cannot be skipped.
 */
export const BRAND_NAMESPACE_MIGRATED_KEY = 'linear-pad:brand-namespace-migrated';

/** `[oldPrefix, newPrefix]` applied to every matching localStorage key. */
const PREFIX_MIGRATIONS: ReadonlyArray<readonly [string, string]> = [
  ['algo-moves:', 'linear-pad:'],
  ['algomoves:', 'linear-pad:'],
  ['jobtrace.', 'linear-pad.'],
];

function resolveStore(explicit?: Storage): Storage | null {
  if (explicit) return explicit;
  try {
    return typeof localStorage === 'undefined' ? null : localStorage;
  } catch {
    return null;
  }
}

export function migrateBrandStorageNamespace(store?: Storage): void {
  const ls = resolveStore(store);
  if (!ls) return;
  try {
    if (ls.getItem(BRAND_NAMESPACE_MIGRATED_KEY) !== null) return;

    // Snapshot keys first: mutating during iteration shifts indices.
    const keys: string[] = [];
    for (let i = 0; i < ls.length; i += 1) {
      const key = ls.key(i);
      if (key !== null) keys.push(key);
    }

    for (const key of keys) {
      for (const [from, to] of PREFIX_MIGRATIONS) {
        if (!key.startsWith(from)) continue;
        const dest = `${to}${key.slice(from.length)}`;
        // Never clobber a value already written under the new namespace.
        if (ls.getItem(dest) === null) {
          const value = ls.getItem(key);
          if (value !== null) ls.setItem(dest, value);
        }
        ls.removeItem(key);
        break;
      }
    }

    ls.setItem(BRAND_NAMESPACE_MIGRATED_KEY, new Date().toISOString());
  } catch {
    // Private mode / quota / disabled storage — leave existing keys untouched.
  }
}
