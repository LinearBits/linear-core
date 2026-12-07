import { apiServerHttpBase } from './config';

/** Cap every request so a hung backend can't leave a spinner stuck forever. */
export const REQUEST_TIMEOUT_MS = 15_000;

function timeoutReason(): Error {
  if (typeof DOMException === 'function') {
    return new DOMException('Signal timed out', 'TimeoutError');
  }
  const error = new Error('Signal timed out');
  error.name = 'TimeoutError';
  return error;
}

/** AbortSignal.timeout with a timer-backed fallback for Chrome 90 and older webviews. */
export function timeoutSignal(timeoutMs: number): AbortSignal {
  if (typeof AbortSignal.timeout === 'function') return AbortSignal.timeout(timeoutMs);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(timeoutReason()), timeoutMs);
  (timer as unknown as { unref?: () => void }).unref?.();
  return controller.signal;
}

/**
 * The deadline every call to the pad API shares.
 *
 * A caller's signal is *combined* with the timeout rather than replacing it:
 * passing a signal used to opt the request out of the deadline entirely, so one
 * hung backend left the caller's spinner up forever. This lived in two copies —
 * one here, one in Learn's `platformClient` — which is exactly how they drifted
 * apart in the first place.
 */
export function requestSignal(existing: AbortSignal | null | undefined): AbortSignal {
  const timeout = timeoutSignal(REQUEST_TIMEOUT_MS);
  if (!existing) return timeout;
  if (typeof AbortSignal.any === 'function') return AbortSignal.any([existing, timeout]);
  // Older runtimes: mirror whichever fires first onto one controller.
  const controller = new AbortController();
  const listeners: Array<{ signal: AbortSignal; listener: () => void }> = [];
  const cleanup = () => {
    for (const { signal, listener } of listeners) {
      signal.removeEventListener('abort', listener);
    }
    listeners.length = 0;
  };
  const abort = (signal: AbortSignal) => {
    cleanup();
    controller.abort(signal.reason);
  };
  for (const signal of [existing, timeout]) {
    if (signal.aborted) {
      abort(signal);
      break;
    }
    const listener = () => abort(signal);
    listeners.push({ signal, listener });
    signal.addEventListener('abort', listener, { once: true });
  }
  return controller.signal;
}

/** A request deadline whose timer and caller listener can be released on completion. */
export function requestAbortScope(
  existing: AbortSignal | null | undefined,
  timeoutMs: number = REQUEST_TIMEOUT_MS,
): { signal: AbortSignal; cleanup: () => void } {
  const controller = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  let cleaned = false;
  const cleanup = () => {
    if (cleaned) return;
    cleaned = true;
    if (timer !== undefined) clearTimeout(timer);
    existing?.removeEventListener('abort', abortFromCaller);
  };
  const abortFromCaller = () => {
    cleanup();
    controller.abort(existing?.reason);
  };
  if (existing?.aborted) {
    controller.abort(existing.reason);
    return { signal: controller.signal, cleanup };
  }
  existing?.addEventListener('abort', abortFromCaller, { once: true });
  timer = setTimeout(() => {
    cleanup();
    controller.abort(timeoutReason());
  }, timeoutMs);
  (timer as unknown as { unref?: () => void }).unref?.();
  return { signal: controller.signal, cleanup };
}

/** Absolute URL for a pad API path, against whichever base this build resolved. */
export function apiUrl(path: string): string {
  const normalizedPath = path.startsWith('/') ? path : `/${path}`;
  return `${apiServerHttpBase()}${normalizedPath}`;
}

/**
 * Parses already-read response text as JSON, returning null rather than
 * throwing on an empty or broken body.
 *
 * "Broken" is not hypothetical: an unrouted path gets Go's plain-text
 * `404 page not found`, and an edge timeout gets Cloudflare's HTML. A throw here
 * lands in the callers' network catch, so an honest 404 was reported — and
 * retried — as if the backend were unreachable.
 */
export function parseJsonText<T>(text: string): T | null {
  if (!text) return null;
  try {
    return JSON.parse(text) as T;
  } catch {
    return null;
  }
}

/** Parses a JSON body, returning null rather than throwing on an empty or broken one. */
export async function readJson<T>(res: Response): Promise<T | null> {
  return parseJsonText<T>(await res.text());
}

/** The network-failure message both clients show; users read it, so it stays one string. */
export const NETWORK_ERROR_MESSAGE = 'Network error — check your connection';

/**
 * Shown for any 5xx. The body of a failed response is written for operators
 * ("database unavailable", a proxy's HTML, "Request failed (502)"), so no client
 * passes it to the screen; the outage notice tells the rest of the story.
 */
export const SERVER_ERROR_MESSAGE = 'Something went wrong on our side. Try again in a moment.';

/**
 * A 5xx that means the server failed. 501 is excluded: handlers send it on
 * purpose ("Employer mail is not enabled") to say a capability is off, and that
 * sentence is written for the reader.
 */
export function isServerFailureStatus(status: number): boolean {
  return status >= 500 && status !== 501;
}

/**
 * Shown when a 200/201/202 arrives with an empty or non-JSON body. Both clients
 * (`packages/shared/src/api/client.ts` and Learn's `platformClient.ts`) treat that
 * the same as a failed request rather than a successful empty document — a real
 * JSON object was always the contract, so a body the handler cannot have sent
 * intentionally is a dropped or truncated response, not "nothing to report".
 */
export const EMPTY_RESPONSE_ERROR_MESSAGE = 'Response was empty — please try again';

/**
 * True when `data` is a real object missing at least one key the caller's
 * handler always writes on success. Use this after a request resolves `ok`
 * to catch a syntactically valid JSON object (typically `{}`) that dropped
 * the fields a screen is about to reseed a draft or account state from.
 * Do not use it on lists that intentionally return `{}`-shaped bodies without
 * per-field guarantees (rare); prefer naming every required key explicitly.
 */
export function hasRequiredKeys<T extends object>(
  data: T | null | undefined,
  keys: readonly (keyof T)[],
): data is T {
  if (data == null || typeof data !== 'object') return false;
  return keys.every((key) => Object.prototype.hasOwnProperty.call(data, key));
}
