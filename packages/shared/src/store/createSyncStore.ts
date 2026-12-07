import { useCallback, useRef, useSyncExternalStore } from 'react';

export type StoreListener = () => void;

/**
 * Returned by a saver that queued the value instead of writing it. The saver then
 * owes the store a `markStorageWritten` call once the queued write lands or is
 * dropped; until that call the store treats storage as older than memory.
 */
export const STORAGE_WRITE_DEFERRED: unique symbol = Symbol('storage-write-deferred');

export type StoreSaver<T> = (value: T) => void | typeof STORAGE_WRITE_DEFERRED;

export type SyncStoreOptions<T> = {
  /** When set, listen for cross-tab `storage` events on this key and reload. */
  storageKey?: string;
  /** Optional reload used on storage events (defaults to `load`). */
  reload?: () => T;
};

export interface SyncStore<T> {
  get(): T;
  set(next: T): void;
  update(recipe: (prev: T) => T): void;
  subscribe(listener: () => void): () => void;
  /** Subscribe to the whole store. Re-renders on any write. */
  use(): T;
  /**
   * Subscribe to one slice. The component re-renders only when the selected
   * value actually changes, so a reader of a single field is not woken by
   * every unrelated write to the same store.
   *
   * `isEqual` defaults to `Object.is`; pass one when the selector builds a new
   * object or array, or the comparison can never hold.
   */
  useSelector<S>(selector: (state: T) => S, isEqual?: (a: S, b: S) => boolean): S;
  /**
   * Tell the store its own value just reached storage outside `set` — a saver
   * that coalesces writes flushes later from a timer — or that a deferred write
   * was dropped. Without this the next `update` sees storage differ from the
   * baseline `set` captured (the pre-flush string), mistakes our own write for
   * another tab's, and re-parses the whole blob into a fresh object graph.
   */
  markStorageWritten(): void;
  /** Release global listeners and local subscriptions when a store is no longer owned. */
  dispose(): void;
}

/**
 * Tiny external store built on `useSyncExternalStore`.
 * Persistence is injected via `save` so each app can wire its own storage layer.
 */
function defaultIsEqual<S>(a: S, b: S): boolean {
  if (Object.is(a, b)) return true;
  if (typeof a !== 'object' || a === null || typeof b !== 'object' || b === null) return false;
  if (Array.isArray(a)) {
    if (!Array.isArray(b) || a.length !== b.length) return false;
    for (let i = 0; i < a.length; i++) {
      if (!Object.is(a[i], b[i])) return false;
    }
    return true;
  }
  if (Array.isArray(b)) return false;
  const keysA = Object.keys(a);
  for (let i = 0; i < keysA.length; i++) {
    const k = keysA[i]!;
    if (!Object.prototype.hasOwnProperty.call(b, k)) return false;
    if (!Object.is((a as Record<string, unknown>)[k], (b as Record<string, unknown>)[k])) return false;
  }
  let bKeyCount = 0;
  for (const k in b) {
    if (Object.prototype.hasOwnProperty.call(b, k)) {
      bKeyCount++;
      if (bKeyCount > keysA.length) return false;
    }
  }
  return bKeyCount === keysA.length;
}

export function createSyncStore<T>(
  load: () => T,
  save: StoreSaver<T>,
  opts?: SyncStoreOptions<T>,
): SyncStore<T> {
  let data = load();
  const listeners = new Set<StoreListener>();
  let disposed = false;

  /**
   * Raw storage string as of the last time this store read or wrote it.
   *
   * `update` used to call `reload()` unconditionally, and `reload` is the same
   * `load` that parses the whole blob and re-validates every row. Worse, `load`
   * returns a fresh object every call, so `Object.is(data, external)` was always
   * false: `data`'s identity churned on every mutation — re-rendering every
   * `useSyncExternalStore` subscriber and busting every `useMemo` keyed on it —
   * and `adoptedExternal` was always true, so the no-op guard below notified
   * even when the recipe changed nothing. A single already-passed problem
   * re-run therefore fanned out into a full re-render.
   *
   * Comparing the raw string first tells us whether anyone else actually wrote,
   * without parsing. Cross-tab freshness is unaffected: the `storage` listener
   * below still adopts other tabs' writes.
   */
  let lastKnownRaw: string | null | undefined;
  /** A saver returned STORAGE_WRITE_DEFERRED and has not reported the write yet. */
  let writePending = false;

  const readRaw = (): string | null | undefined => {
    const key = opts?.storageKey;
    if (!key || typeof window === 'undefined') return undefined;
    try {
      return window.localStorage.getItem(key);
    } catch {
      return undefined;
    }
  };

  lastKnownRaw = readRaw();

  const notify = (): void => {
    if (disposed) return;
    for (const listener of listeners) {
      try {
        listener();
      } catch {
        // keep other subscribers live
      }
    }
  };

  const applyExternal = (next: T): void => {
    lastKnownRaw = readRaw();
    if (Object.is(data, next)) return;
    data = next;
    notify();
  };

  const get = (): T => data;
  const set = (next: T): void => {
    if (Object.is(data, next)) return;
    data = next;
    let deferred = false;
    try {
      deferred = save(next) === STORAGE_WRITE_DEFERRED;
    } catch {
      // persistence failures should not break in-memory state
    }
    if (deferred) {
      // Storage still holds an older string, and reading the whole blob back on
      // every keystroke-driven set is the cost a deferring saver exists to avoid.
      writePending = true;
    } else {
      // Read back rather than assuming: a saver that coalesces without saying so
      // leaves the previous string in storage while our in-memory `data` is the
      // fresher value — exactly what the skip below should preserve.
      lastKnownRaw = readRaw();
    }
    notify();
  };
  const update = (recipe: (prev: T) => T): void => {
    // Re-read from storage before applying so a concurrent tab write isn't
    // clobbered by a stale in-memory base (last-write-wins still applies to the
    // recipe result, but we at least start from the latest persisted value).
    // Not while a deferred write is outstanding: storage is behind memory until it
    // lands, so a reload would swap the newer in-memory value for the stored one.
    // Another tab's write still arrives through the storage event.
    let adoptedExternal = false;
    if (opts?.reload && !writePending) {
      const raw = readRaw();
      // `undefined` means we cannot observe storage (no key, or it threw), so
      // fall back to the old always-reload behaviour.
      const storageUnchanged = raw !== undefined && raw === lastKnownRaw;
      if (!storageUnchanged) {
        try {
          const external = opts.reload();
          lastKnownRaw = raw;
          if (!Object.is(data, external)) {
            data = external;
            adoptedExternal = true;
          }
        } catch {
          // keep current in-memory value
        }
      }
    }
    const next = recipe(data);
    if (Object.is(next, data)) {
      // The recipe was a no-op, so `set` will not notify — but the reload above
      // may have just swapped in another tab's value. Without this, subscribers
      // stayed rendered against the value the store had already discarded.
      if (adoptedExternal) notify();
      return;
    }
    set(next);
  };
  const subscribe = (listener: StoreListener): (() => void) => {
    if (disposed) return () => {};
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  };
  const use = (): T => useSyncExternalStore(subscribe, get, get);

  /**
   * `useSyncExternalStore` requires a snapshot that is referentially stable
   * while the store has not moved — returning `selector(get())` directly would
   * mint a new value on every call and loop forever for any selector that
   * builds an object. So the last (state, selector, value) triple is cached and
   * the previous value's identity is reused whenever `isEqual` holds.
   *
   * The selector is part of the cache key: one that closes over a prop
   * (`(s) => s.byId[id]`) must re-select when `id` changes even though the
   * store has not moved, or it keeps returning the old id's slice. Likewise
   * `get` differs per store, so a component that swaps which store it reads
   * (one progress store per game id) must not keep reading the first one.
   */
  const useSelector = <S>(selector: (state: T) => S, isEqual?: (a: S, b: S) => boolean): S => {
    const selectorRef = useRef(selector);
    selectorRef.current = selector;
    const isEqualRef = useRef(isEqual);
    isEqualRef.current = isEqual;
    const cache = useRef<{
      get: () => T;
      state: T;
      selector: (state: T) => S;
      value: S;
    } | null>(null);

    const getSelection = useCallback((): S => {
      const state = get();
      const current = selectorRef.current;
      const prev = cache.current;
      if (prev && prev.get === get && Object.is(prev.state, state) && prev.selector === current)
        return prev.value;
      const value = current(state);
      const comparator = isEqualRef.current ?? defaultIsEqual;
      const same = prev && prev.get === get ? comparator(prev.value, value) : false;
      // Keep the OLD identity when the slice is unchanged, so React bails out.
      const settled = same && prev ? prev.value : value;
      cache.current = { get, state, selector: current, value: settled };
      return settled;
      // `get` is not the module-scope value the rule takes it for: it is this
      // store's own closure binding, and a component that swaps stores reuses
      // one hook cell for all of them. Dropping the dependency would pin
      // `getSnapshot` to whichever store rendered first — the exact bug the
      // comment above this hook describes.
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [get]);

    return useSyncExternalStore(subscribe, getSelection, getSelection);
  };

  let removeStorageListener: (() => void) | null = null;
  if (typeof window !== 'undefined' && opts?.storageKey) {
    const key = opts.storageKey;
    const reload = opts.reload ?? load;
    const onStorage = (event: StorageEvent) => {
      if (event.key !== key && event.key !== null) return;
      try {
        applyExternal(reload());
      } catch {
        // ignore corrupt / transient reload failures
      }
    };
    window.addEventListener('storage', onStorage);
    removeStorageListener = () => window.removeEventListener('storage', onStorage);
  }

  const markStorageWritten = (): void => {
    writePending = false;
    lastKnownRaw = readRaw();
  };

  const dispose = (): void => {
    if (disposed) return;
    disposed = true;
    removeStorageListener?.();
    removeStorageListener = null;
    listeners.clear();
  };

  return { get, set, update, subscribe, use, useSelector, markStorageWritten, dispose };
}
