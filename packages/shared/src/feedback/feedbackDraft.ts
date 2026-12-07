/**
 * Draft persistence for the feedback forms.
 *
 * Extracted from FeedbackDialog when the operator form arrived: both dialogs
 * restore an unsent draft, both must never persist a contact address or a
 * consent flag, and both are opened from a launcher that keeps them mounted —
 * so "what survives a close" is a rule, not an implementation detail of one
 * component. A generic store keeps the rule in one place while letting the two
 * forms disagree about their own shapes, which they do.
 */

export interface DraftStore<T> {
  /** The stored draft merged over the empty one; never throws. */
  read(): T;
  /** Persists only the whitelisted keys, coalescing keystroke bursts. */
  write(draft: T): void;
  /** Writes any coalesced draft now (unmount, page hide). */
  flush(): void;
  clear(): void;
}

/**
 * @param key      localStorage key, one per form.
 * @param empty    the blank draft — also the shape every read is merged onto.
 * @param persist  the keys allowed to survive a close. Anything absent here is
 *                 deliberately forgotten: a draft restored on a shared machine
 *                 must not carry someone else's email or their consent to be
 *                 contacted about a report they never sent.
 */
const pageHideFlushers = new Map<string, () => void>();
let pageHideListenerAttached = false;

function registerPageHideFlusher(key: string, flush: () => void): void {
  pageHideFlushers.set(key, flush);
  if (!pageHideListenerAttached && typeof window !== 'undefined') {
    pageHideListenerAttached = true;
    window.addEventListener('pagehide', () => {
      for (const fn of pageHideFlushers.values()) fn();
    });
  }
}

export function createDraftStore<T extends object>(
  key: string,
  empty: T,
  persist: readonly (keyof T)[],
): DraftStore<T> {
  const available = () => typeof localStorage !== 'undefined';
  // Typing calls write() per keystroke; a synchronous stringify + setItem each
  // time blocks the main thread. Pending writes are flushed before any read.
  let pending: T | null = null;
  let timer: ReturnType<typeof setTimeout> | null = null;

  const flush = () => {
    if (timer !== null) clearTimeout(timer);
    timer = null;
    if (pending === null) return;
    const draft = pending;
    pending = null;
    if (!available()) return;
    try {
      const slice: Partial<T> = {};
      for (const field of persist) slice[field] = draft[field];
      localStorage.setItem(key, JSON.stringify(slice));
    } catch {
      /* a full or blocked storage quota must not break the dialog */
    }
  };

  registerPageHideFlusher(key, flush);

  return {
    read() {
      flush();
      if (!available()) return { ...empty };
      try {
        const raw = localStorage.getItem(key);
        if (!raw) return { ...empty };
        const parsed = JSON.parse(raw) as Partial<T> | null;
        if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
          return { ...empty };
        }
        // Merged onto `empty` rather than trusted whole: a draft written by an
        // older build is a partial of a different shape, not a T.
        const next = { ...empty };
        for (const field of persist) {
          const val = parsed[field];
          if (val !== undefined && typeof val === typeof empty[field]) {
            next[field] = val as T[keyof T];
          }
        }
        return next;
      } catch {
        return { ...empty };
      }
    },

    flush,

    write(draft: T) {
      pending = draft;
      if (timer === null) timer = setTimeout(flush, 250);
    },

    clear() {
      if (timer !== null) clearTimeout(timer);
      timer = null;
      pending = null;
      if (!available()) return;
      try {
        localStorage.removeItem(key);
      } catch {
        /* ignore */
      }
    },
  };
}

/** Label for the send chord. userAgentData is preferred; platform is deprecated. */
export function sendModifierKey(): string {
  if (typeof navigator === 'undefined') return 'Ctrl';
  const hint =
    (navigator as Navigator & { userAgentData?: { platform?: string } }).userAgentData?.platform ??
    navigator.userAgent;
  return /mac|iphone|ipad/i.test(hint) ? '⌘' : 'Ctrl';
}
