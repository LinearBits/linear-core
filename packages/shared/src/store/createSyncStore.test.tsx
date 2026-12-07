/**
 * @vitest-environment happy-dom
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { act, render } from '@testing-library/react';
import { createSyncStore, STORAGE_WRITE_DEFERRED } from './createSyncStore';

type Data = { n: number };

const KEY = 'test:sync-store';

function jsonStore(initial: Data) {
  localStorage.setItem(KEY, JSON.stringify(initial));
  const load = vi.fn((): Data => JSON.parse(localStorage.getItem(KEY) ?? '{"n":0}') as Data);
  const save = vi.fn((value: Data) => localStorage.setItem(KEY, JSON.stringify(value)));
  const store = createSyncStore<Data>(load, save, { storageKey: KEY, reload: load });
  load.mockClear();
  return { store, load, save };
}

describe('createSyncStore', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('does not reload when storage has not changed since the last write', () => {
    const { store, load } = jsonStore({ n: 1 });
    store.update((d) => ({ n: d.n + 1 }));
    store.update((d) => ({ n: d.n + 1 }));
    // Each update used to parse and re-validate the whole blob first.
    expect(load).not.toHaveBeenCalled();
    expect(store.get()).toEqual({ n: 3 });
  });

  it('keeps object identity stable across a no-op recipe, and does not notify', () => {
    const { store } = jsonStore({ n: 1 });
    const before = store.get();
    const listener = vi.fn();
    store.subscribe(listener);
    store.update((d) => d);
    expect(listener).not.toHaveBeenCalled();
    expect(store.get()).toBe(before);
  });

  it('still adopts a write made by another tab', () => {
    const { store, load } = jsonStore({ n: 1 });
    localStorage.setItem(KEY, JSON.stringify({ n: 99 }));
    store.update((d) => ({ n: d.n + 1 }));
    expect(load).toHaveBeenCalledTimes(1);
    expect(store.get()).toEqual({ n: 100 });
  });

  it('notifies when a foreign write lands and the recipe is a no-op', () => {
    const { store } = jsonStore({ n: 1 });
    const listener = vi.fn();
    store.subscribe(listener);
    localStorage.setItem(KEY, JSON.stringify({ n: 42 }));
    store.update((d) => d);
    expect(listener).toHaveBeenCalledTimes(1);
    expect(store.get()).toEqual({ n: 42 });
  });

  it('does not mistake its own coalesced flush for a foreign write', () => {
    localStorage.setItem(KEY, JSON.stringify({ n: 1 }));
    let pending: Data | null = null;
    const load = vi.fn(
      (): Data => pending ?? (JSON.parse(localStorage.getItem(KEY) ?? '{"n":0}') as Data),
    );
    const store = createSyncStore<Data>(
      load,
      (value) => {
        pending = value;
      },
      { storageKey: KEY, reload: load },
    );
    const flush = () => {
      if (!pending) return;
      localStorage.setItem(KEY, JSON.stringify(pending));
      pending = null;
      store.markStorageWritten();
    };
    load.mockClear();

    store.update((d) => ({ n: d.n + 1 }));
    flush();
    store.update((d) => ({ n: d.n + 1 }));
    flush();
    store.update((d) => ({ n: d.n + 1 }));

    // Each flush used to leave the baseline at the pre-flush string, so the
    // next update re-parsed our own write as if another tab had made it.
    expect(load).not.toHaveBeenCalled();
    expect(store.get()).toEqual({ n: 4 });
  });

  it('still adopts a foreign write that lands after a coalesced flush', () => {
    localStorage.setItem(KEY, JSON.stringify({ n: 1 }));
    let pending: Data | null = null;
    const load = vi.fn(
      (): Data => pending ?? (JSON.parse(localStorage.getItem(KEY) ?? '{"n":0}') as Data),
    );
    const store = createSyncStore<Data>(
      load,
      (value) => {
        pending = value;
      },
      { storageKey: KEY, reload: load },
    );
    load.mockClear();

    store.update((d) => ({ n: d.n + 1 }));
    localStorage.setItem(KEY, JSON.stringify(pending));
    pending = null;
    store.markStorageWritten();

    localStorage.setItem(KEY, JSON.stringify({ n: 50 }));
    store.update((d) => ({ n: d.n + 1 }));
    expect(load).toHaveBeenCalledTimes(1);
    expect(store.get()).toEqual({ n: 51 });
  });

  it('falls back to reloading when storage cannot be observed', () => {
    const load = vi.fn((): Data => ({ n: 7 }));
    const store = createSyncStore<Data>(load, () => {}, { reload: load });
    load.mockClear();
    store.update((d) => ({ n: d.n + 1 }));
    expect(load).toHaveBeenCalledTimes(1);
  });

  it('disposes its storage listener and local subscriptions idempotently', () => {
    const addSpy = vi.spyOn(window, 'addEventListener');
    const removeSpy = vi.spyOn(window, 'removeEventListener');
    const { store } = jsonStore({ n: 1 });
    const listener = vi.fn();
    store.subscribe(listener);
    const storageHandler = addSpy.mock.calls.find(([type]) => type === 'storage')?.[1];

    store.dispose();
    store.dispose();
    store.set({ n: 2 });

    expect(listener).not.toHaveBeenCalled();
    expect(removeSpy).toHaveBeenCalledTimes(1);
    expect(removeSpy).toHaveBeenCalledWith('storage', storageHandler);
  });
});

describe('createSyncStore deferred writes', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  /** A coalescing saver that says so: it queues the value and flushes on demand. */
  function deferredStore() {
    localStorage.setItem(KEY, JSON.stringify({ n: 1 }));
    let queued: Data | null = null;
    const load = vi.fn(
      (): Data => queued ?? (JSON.parse(localStorage.getItem(KEY) ?? '{"n":0}') as Data),
    );
    const store = createSyncStore<Data>(
      load,
      (value) => {
        queued = value;
        return STORAGE_WRITE_DEFERRED;
      },
      { storageKey: KEY, reload: load },
    );
    const flush = (write = true) => {
      if (write && queued) localStorage.setItem(KEY, JSON.stringify(queued));
      queued = null;
      store.markStorageWritten();
    };
    load.mockClear();
    return { store, load, flush };
  }

  it('reads storage neither after a deferred set nor before the next update', () => {
    const { store, load, flush } = deferredStore();
    const getItem = vi.spyOn(localStorage, 'getItem');
    for (let i = 0; i < 5; i += 1) store.update((d) => ({ n: d.n + 1 }));
    // Only the first update checks storage. Each keystroke used to read the whole
    // serialized blob twice: before the recipe and back after saving.
    expect(getItem).toHaveBeenCalledTimes(1);
    expect(load).not.toHaveBeenCalled();
    expect(store.get()).toEqual({ n: 6 });

    flush();
    expect(getItem).toHaveBeenCalledTimes(2);
  });

  it('never reloads the older stored value over a queued one', () => {
    const { store, load } = deferredStore();
    store.update((d) => ({ n: d.n + 1 }));
    // Storage no longer matches the baseline, but memory is still ahead of it.
    localStorage.setItem(KEY, JSON.stringify({ n: 50 }));
    store.update((d) => ({ n: d.n + 1 }));
    expect(load).not.toHaveBeenCalled();
    expect(store.get()).toEqual({ n: 3 });
  });

  it('adopts another tab write again once the queued write has landed', () => {
    const { store, load, flush } = deferredStore();
    store.update((d) => ({ n: d.n + 1 }));
    flush();
    store.update((d) => ({ n: d.n + 1 }));
    expect(load).not.toHaveBeenCalled();

    flush();
    localStorage.setItem(KEY, JSON.stringify({ n: 50 }));
    store.update((d) => ({ n: d.n + 1 }));
    expect(load).toHaveBeenCalledTimes(1);
    expect(store.get()).toEqual({ n: 51 });
  });

  it('returns to the normal read path when the queued write is dropped', () => {
    const { store, load, flush } = deferredStore();
    store.update((d) => ({ n: d.n + 1 }));
    flush(false);
    // Nothing is queued any more, so another tab's write must be adopted again.
    localStorage.setItem(KEY, JSON.stringify({ n: 50 }));
    store.update((d) => ({ n: d.n + 1 }));
    expect(load).toHaveBeenCalledTimes(1);
    expect(store.get()).toEqual({ n: 51 });
  });
});

describe('createSyncStore useSelector', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('re-renders only when the selected slice changes', () => {
    type Wide = { a: number; b: number };
    const store = createSyncStore<Wide>(
      () => ({ a: 0, b: 0 }),
      () => {},
    );
    let renders = 0;
    function Reader() {
      renders += 1;
      return <span data-testid="a">{store.useSelector((s) => s.a)}</span>;
    }
    const { getByTestId } = render(<Reader />);
    expect(renders).toBe(1);

    // A write to an unrelated field must not wake a reader of `a`.
    act(() => store.set({ a: 0, b: 99 }));
    expect(renders).toBe(1);

    act(() => store.set({ a: 5, b: 99 }));
    expect(renders).toBe(2);
    expect(getByTestId('a').textContent).toBe('5');
  });

  it('accepts an isEqual for selectors that build a new value', () => {
    type Wide = { items: number[]; other: string };
    const store = createSyncStore<Wide>(
      () => ({ items: [1, 2], other: 'x' }),
      () => {},
    );
    const sameLength = (a: number[], b: number[]) => a.length === b.length;
    let renders = 0;
    function Reader() {
      renders += 1;
      const items = store.useSelector((s) => s.items.filter((n) => n > 0), sameLength);
      return <span data-testid="n">{items.length}</span>;
    }
    render(<Reader />);
    expect(renders).toBe(1);

    // Selector mints a fresh array every call; without isEqual this would
    // re-render forever. Same length → treated as unchanged.
    act(() => store.set({ items: [3, 4], other: 'y' }));
    expect(renders).toBe(1);

    act(() => store.set({ items: [3, 4, 5], other: 'y' }));
    expect(renders).toBe(2);
  });

  it('re-selects when the selector closes over a prop that changed', () => {
    const store = createSyncStore<Record<string, number>>(
      () => ({ x: 1, y: 2 }),
      () => {},
    );
    function Reader({ id }: { id: string }) {
      return <span data-testid="v">{store.useSelector((s) => s[id])}</span>;
    }
    const { getByTestId, rerender } = render(<Reader id="x" />);
    expect(getByTestId('v').textContent).toBe('1');

    // The store has not moved; only the prop did.
    rerender(<Reader id="y" />);
    expect(getByTestId('v').textContent).toBe('2');
  });

  it('reads the new store when the component swaps store instances', () => {
    const first = createSyncStore(
      () => ({ n: 1 }),
      () => {},
    );
    const second = createSyncStore(
      () => ({ n: 2 }),
      () => {},
    );
    function Reader({ store }: { store: typeof first }) {
      return <span data-testid="swap">{store.useSelector((s) => s.n)}</span>;
    }
    const { getByTestId, rerender } = render(<Reader store={first} />);
    expect(getByTestId('swap').textContent).toBe('1');

    rerender(<Reader store={second} />);
    expect(getByTestId('swap').textContent).toBe('2');
    act(() => second.set({ n: 3 }));
    expect(getByTestId('swap').textContent).toBe('3');
  });

  it('stabilizes inline object selectors with shallow equality without requiring custom isEqual', () => {
    type State = { a: number; b: number; c: number };
    const store = createSyncStore<State>(
      () => ({ a: 1, b: 2, c: 3 }),
      () => {},
    );
    let renders = 0;
    function Reader() {
      renders += 1;
      const { a, b } = store.useSelector((s) => ({ a: s.a, b: s.b }));
      return <span data-testid="ab">{a + b}</span>;
    }
    const { getByTestId } = render(<Reader />);
    expect(renders).toBe(1);
    expect(getByTestId('ab').textContent).toBe('3');

    // Updating unrelated field `c` does not re-render Reader because { a, b } is shallow equal
    act(() => store.set({ a: 1, b: 2, c: 99 }));
    expect(renders).toBe(1);

    // Updating `a` does re-render
    act(() => store.set({ a: 10, b: 2, c: 99 }));
    expect(renders).toBe(2);
    expect(getByTestId('ab').textContent).toBe('12');
  });
});
