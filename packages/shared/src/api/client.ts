import {
  EMPTY_RESPONSE_ERROR_MESSAGE,
  NETWORK_ERROR_MESSAGE,
  SERVER_ERROR_MESSAGE,
  apiUrl,
  hasRequiredKeys,
  isServerFailureStatus,
  parseJsonText,
  requestAbortScope,
} from './request';
import { publishSessionUnauthorized } from './sessionSignal';

// Was 30s while Learn's `platformClient.ts` used 5s for the same backend, so
// the same outage looked "up" on one surface and "down" on the other for 25
// extra seconds. Both stacks hit the same pad-api host and session cookie —
// share the shorter TTL so a blip recovers at the same pace everywhere.
const PLATFORM_FAILURE_TTL_MS = 5_000;
const PLATFORM_SUCCESS_TTL_MS = 5 * 60_000;

let platformAvailable: boolean | null = null;
let platformCheckedAt = 0;

function platformCacheFresh(): boolean {
  if (platformAvailable === null) return false;
  const ttl = platformAvailable ? PLATFORM_SUCCESS_TTL_MS : PLATFORM_FAILURE_TTL_MS;
  return Date.now() - platformCheckedAt < ttl;
}

/** Test helper — clears the /healthz availability cache. */
export function resetPlatformConfiguredCache(): void {
  platformAvailable = null;
  platformCheckedAt = 0;
}

/** Whether the pad API answers healthz with learner sync (arcade) enabled. */
export async function isArcadeConfigured(): Promise<boolean> {
  if (platformCacheFresh()) return platformAvailable!;
  const abortScope = requestAbortScope(null);
  try {
    const res = await fetch(apiUrl('/healthz'), { signal: abortScope.signal });
    if (!res.ok) {
      platformAvailable = false;
      platformCheckedAt = Date.now();
      return false;
    }
    const body = (await res.json()) as { arcade?: unknown } | null;
    platformAvailable = body?.arcade === true;
    platformCheckedAt = Date.now();
    return platformAvailable;
  } catch {
    platformAvailable = false;
    platformCheckedAt = Date.now();
    return false;
  } finally {
    abortScope.cleanup();
  }
}

export type FetchResult<T> =
  { ok: true; status: number; data: T } | { ok: false; status: number; error: string };

async function request<T>(
  path: string,
  init: RequestInit,
  headers: Headers,
  timeoutMs?: number,
): Promise<FetchResult<T>> {
  const abortScope = requestAbortScope(init.signal, timeoutMs);
  try {
    const credentials = init.credentials ?? 'include';
    const res = await fetch(apiUrl(path), {
      ...init,
      headers,
      credentials,
      signal: abortScope.signal,
    });
    if (res.status === 204) {
      return { ok: true, status: res.status, data: null as T };
    }
    const text = await res.text();
    if (!res.ok) {
      const body = parseJsonText<{ error?: string }>(text);
      const error = isServerFailureStatus(res.status)
        ? SERVER_ERROR_MESSAGE
        : (body?.error ?? `Request failed (${res.status})`);
      // Protected requests are hints; /me is already the authoritative check.
      if (
        path !== '/api/auth/me' &&
        credentials !== 'omit' &&
        (res.status === 401 || (res.status === 403 && error === 'account suspended'))
      ) {
        publishSessionUnauthorized(path);
      }
      return {
        ok: false,
        status: res.status,
        error,
      };
    }
    // A 200/201/202 with an empty or non-JSON body used to fall back to `{}`,
    // which every caller's `field ?? []` / `?? false` then treated as a real
    // (empty) document — installing that default as the new draft, or writing
    // it straight back on the next save. Fail the read instead: a dropped or
    // truncated response is not the same as "the server has nothing to say".
    const body = parseJsonText<T>(text);
    if (body === null) {
      return { ok: false, status: res.status, error: EMPTY_RESPONSE_ERROR_MESSAGE };
    }
    return { ok: true, status: res.status, data: body };
  } catch {
    return { ok: false, status: 0, error: NETWORK_ERROR_MESSAGE };
  } finally {
    abortScope.cleanup();
  }
}

export async function platformFetchStatus<T>(
  path: string,
  init: RequestInit = {},
): Promise<FetchResult<T>> {
  const headers = new Headers(init.headers);
  if (!headers.has('Content-Type') && init.body) {
    headers.set('Content-Type', 'application/json');
  }
  return request<T>(path, init, headers);
}

export async function platformFetch<T>(path: string, init: RequestInit = {}): Promise<T | null> {
  const res = await platformFetchStatus<T>(path, init);
  return res.ok ? res.data : null;
}

/**
 * Narrows an already-`ok` `FetchResult` to one whose data carries every key
 * the caller's handler always writes on success. A syntactically valid `{}`
 * (or any object missing one of those keys) is downgraded to a failed read
 * here, before a mutation handler reseeds a draft or an account/document
 * state from it — the previous screen state is what should survive instead.
 *
 * Read handlers should pass every key their success body always includes;
 * write handlers should pass every key their success body always echoes
 * back. Do not call this on a body whose shape is optional by contract.
 */
export function requireDocument<T extends object>(
  result: FetchResult<T>,
  keys: readonly (keyof T)[],
  fallbackError: string = EMPTY_RESPONSE_ERROR_MESSAGE,
): FetchResult<T> {
  if (!result.ok) return result;
  if (!hasRequiredKeys(result.data, keys)) {
    return { ok: false, status: result.status, error: fallbackError };
  }
  return result;
}

/**
 * Same guard as `requireDocument`, for the narrower `{ ok, data | error }`
 * shape that `ContentWriteResult`/`MutationResult` callers use (they drop the
 * HTTP `status` on purpose). A write handler's own success echo is exactly
 * the body a mutation reseeds its draft from, so it needs the same check.
 */
export function requireWriteDocument<T extends object>(
  result: { ok: true; data: T } | { ok: false; error: string },
  keys: readonly (keyof T)[],
  fallbackError: string = EMPTY_RESPONSE_ERROR_MESSAGE,
): { ok: true; data: T } | { ok: false; error: string } {
  if (!result.ok) return result;
  if (!hasRequiredKeys(result.data, keys)) {
    return { ok: false, error: fallbackError };
  }
  return result;
}

/**
 * Auth endpoints differ from the rest in one respect only: they always declare a
 * JSON body, even when there is none to send, because the Go handlers reject a
 * bodyless POST that arrives without the content type.
 */
export async function platformAuthRequest<T>(
  path: string,
  init: RequestInit,
  timeoutMs?: number,
): Promise<FetchResult<T>> {
  const headers = new Headers(init.headers);
  if (!headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }
  return request<T>(path, init, headers, timeoutMs);
}
