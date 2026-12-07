/**
 * Shared session cookie helpers for LinearBits apps (frontend, games, dojo, admin, jobs).
 *
 * Backend (`backend/internal/domains/identity/auth`) sets an HttpOnly cookie named
 * `linear_pad_session` via scs. Apps share that session when they call the same
 * API host (`https://linearbits.com` / local `:8070`) with `credentials: 'include'`.
 *
 * Prefer each app's AuthProvider / `GET /api/auth/me` for real session state.
 * `isSignedInHint` is a light helper for cookie *header* strings (tests, SSR,
 * or non-HttpOnly environments). Production HttpOnly cookies are not readable
 * from `document.cookie`.
 */

/** Cookie name written by the Go auth session manager. */
export const SESSION_COOKIE_NAME = 'linear_pad_session';

export function getSessionCookieName(): string {
  return SESSION_COOKIE_NAME;
}

/**
 * Best-effort signed-in hint from a cookie header / `document.cookie` string.
 * Returns true when a non-empty `linear_pad_session=` pair appears.
 */
export function isSignedInHint(cookieSource?: string): boolean {
  const raw =
    cookieSource ??
    (typeof document !== 'undefined' && typeof document.cookie === 'string' ? document.cookie : '');
  if (!raw) return false;
  const prefix = `${SESSION_COOKIE_NAME}=`;
  return raw.split(';').some((part) => {
    const trimmed = part.trim();
    return trimmed.startsWith(prefix) && trimmed.length > prefix.length;
  });
}
