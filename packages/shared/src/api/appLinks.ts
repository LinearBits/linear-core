/**
 * Cross-app deep-link helpers built on `config.ts` URL builders.
 *
 * Satellite apps (games / admin / company) should use `appendFromParam`
 * when jumping between apps so the destination can offer a return link via `?from=`.
 */
import { knownAppOrigins, publicAppUrl } from './config';

function trimTrailingSlash(value: string): string {
  return value.replace(/\/+$/, '');
}

function joinPath(base: string, path: string): string {
  const normalized = trimTrailingSlash(base);
  if (!path) return normalized;
  return `${normalized}${path.startsWith('/') ? path : `/${path}`}`;
}

/**
 * `String.prototype.toWellFormed` (ES2024) with a fallback for browsers that
 * predate it (Safari < 16.4): lone surrogates become U+FFFD, so
 * `encodeURIComponent` cannot throw on them.
 */
function wellFormed(value: string): string {
  const native = (value as string & { toWellFormed?: () => string }).toWellFormed;
  if (typeof native === 'function') return native.call(value);
  let out = '';
  for (let index = 0; index < value.length; index += 1) {
    const code = value.charCodeAt(index);
    const next = value.charCodeAt(index + 1);
    if (code >= 0xd800 && code <= 0xdbff && next >= 0xdc00 && next <= 0xdfff) {
      out += value.slice(index, index + 2);
      index += 1;
    } else {
      out += code >= 0xd800 && code <= 0xdfff ? '\uFFFD' : value[index];
    }
  }
  return out;
}

/** App-relative path for a public credential verify page. */
export function verifyPathForSlug(slug: string): string {
  const clean = wellFormed(slug.trim());
  return clean ? `/verify/${encodeURIComponent(clean)}` : '/verify';
}

/**
 * Absolute public verify URL from a slug or an API `verifyPath` (`/verify/{slug}`).
 * Claim/share CTAs should copy this, not the bare slug.
 */
export function absoluteVerifyUrl(slugOrPath: string): string {
  const trimmed = slugOrPath.trim();
  if (!trimmed) return joinPath(publicAppUrl(), '/verify');
  if (trimmed.startsWith('/')) return joinPath(publicAppUrl(), trimmed);
  return joinPath(publicAppUrl(), verifyPathForSlug(trimmed));
}

/**
 * Learning Studio deep link for a catalog item, encoded the way the Pad
 * share-state parser expects.
 */
export function padStudioProblemUrl(itemId: string): string {
  const payload = { item: itemId, mode: 'learn', focus: 'problem' };
  const encoded = btoa(encodeURIComponent(JSON.stringify(payload)))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
  return `${joinPath(publicAppUrl(), '/learn/studio')}#s=${encoded}`;
}

/** Append `?from=` so the destination can offer a return link. */
export function appendFromParam(url: string, from?: string | null): string {
  const clean = typeof from === 'string' ? wellFormed(from.trim()) : '';
  if (!clean) return url;
  try {
    const u = new URL(url, typeof location !== 'undefined' ? location.href : undefined);
    u.searchParams.set('from', clean);
    return u.toString();
  } catch {
    const sep = url.includes('?') ? '&' : '?';
    return `${url}${sep}from=${encodeURIComponent(clean)}`;
  }
}

/**
 * Read a safe return URL from `?from=`. Accepts the current host and the
 * origins of the other first-party apps — sibling apps live on separate
 * subdomains in production — and rejects everything else to avoid open
 * redirects.
 */
export function readSafeReturnUrl(
  search = typeof location !== 'undefined' ? location.search : '',
): string | null {
  try {
    const raw = new URLSearchParams(search).get('from')?.trim();
    if (!raw) return null;
    if (raw.startsWith('//') || raw.startsWith('/\\')) return null;
    const base = typeof location !== 'undefined' ? location.href : publicAppUrl();
    const target = new URL(raw, base);
    if (target.protocol !== 'http:' && target.protocol !== 'https:') return null;
    if (target.username || target.password) return null;
    const sameOrigin = typeof location !== 'undefined' && target.origin === location.origin;
    if (!sameOrigin && !knownAppOrigins().includes(target.origin)) return null;
    return target.toString();
  } catch {
    return null;
  }
}
