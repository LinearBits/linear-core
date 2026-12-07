/**
 * In-tab notification that a credentialed protected request found an expired
 * or suspended session.
 *
 * The session lives in an HttpOnly cookie the SPA cannot read, so nothing in the
 * app notices when it lapses: every surface keeps rendering the last identity it
 * saw until a full reload. Both HTTP stacks that share this session cookie —
 * Learn's `platformClient.ts` and this package's `client.ts` publish here on
 * 401 or an `account suspended` 403,
 * so a lost session is noticed regardless of which surface's request found it.
 * The entitlements layer turns that into a single authoritative `/api/auth/me`
 * re-check.
 *
 * A raw refusal is not proof of expiry — anonymous reads legitimately 401.
 * Subscribers re-verify through `/api/auth/me` before clearing anything.
 */
type UnauthorizedListener = (path: string) => void;

const listeners = new Set<UnauthorizedListener>();

/** Called by an HTTP client for a session refusal on a cookie-bearing request. */
export function publishSessionUnauthorized(path: string): void {
  // A listener that throws must not abort the request that reported the refusal,
  // nor stop the remaining subscribers from hearing about it.
  for (const listener of [...listeners]) {
    try {
      listener(path);
    } catch {
      // Reporting is best-effort; the caller's response is what matters.
    }
  }
}

export function subscribeSessionUnauthorized(listener: UnauthorizedListener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** Test helper — drops subscribers leaked by an unmounted render. */
export function resetSessionSignalForTests(): void {
  listeners.clear();
}
