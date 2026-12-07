import { REFERENCE_LEARN_DEVELOPMENT_HOSTS, REFERENCE_LEARN_PROXY_HOSTS } from './referenceHosts';

/** True when `/api` on this page is pad, not a sibling SPA. */
export function hostsLearnPadOnThisOrigin(hostname: string): boolean {
  return REFERENCE_LEARN_PROXY_HOSTS.includes(hostname);
}

/** Hostnames that no longer terminate TLS / DNS for pad. Never dial them. */
export const UNUSABLE_PUBLIC_API_HOSTS = new Set(['api.linearbits.com', 'api-dev.linearbits.com']);

/** Canonical Learn origin that reverse-proxies pad. */
export const LEARN_PAD_PUBLIC_ORIGIN = 'https://linearbits.com';

/**
 * Subdomains that were retired when the apps folded into Learn and the API went
 * same-origin (2026-09-29). Every one is NXDOMAIN, so a `VITE_*_URL` still
 * naming one is treated as unset instead of shipping a dead link.
 */
export const RETIRED_APP_HOSTS = new Set([
  'linearpad.linearbits.com',
  'www.linearpad.linearbits.com',
  'api.linearbits.com',
  'app.linearbits.com',
  'admin.linearbits.com',
  'games.linearbits.com',
  'dojo.linearbits.com',
  'memory.linearbits.com',
  'linearjob.linearbits.com',
  'home.linearbits.com',
  'learn.linearbits.com',
  'collab.linearbits.com',
  'runner.linearbits.com',
]);

/** The value unless it is blank, unparseable or on a retired host. */
function usableAppBase(raw: string | undefined): string | undefined {
  const value = raw?.trim();
  if (!value) return undefined;
  try {
    const url = new URL(value);
    if (
      !['http:', 'https:'].includes(url.protocol) ||
      url.username ||
      url.password ||
      url.search ||
      url.hash ||
      RETIRED_APP_HOSTS.has(url.hostname)
    ) {
      return undefined;
    }
    return value;
  } catch {
    return undefined;
  }
}

/** The development Learn hub, on its custom domain or its Railway one. */
function isDevelopmentLearnHost(hostname: string): boolean {
  return REFERENCE_LEARN_DEVELOPMENT_HOSTS.includes(hostname);
}

/**
 * HTTP(S) base for backend REST calls.
 * Works in any Vite app via import.meta.env.
 */
function configuredApiServerBase(): string | null {
  const raw = (import.meta.env.VITE_API_SERVER_URL as string | undefined)?.trim() || null;
  if (!raw || typeof location === 'undefined') return raw;
  try {
    const apiHost = new URL(raw).hostname;
    // Hub builds bake learn-dev / api.linearbits.com even when the visitor is
    // on the Railway hostname (or apex). Those public API names are unusable
    // (expired cert, Cloudflare edge timeout); the hub already proxies pad.
    if (hostsLearnPadOnThisOrigin(location.hostname) && apiHost !== location.hostname) {
      return trimTrailingSlash(location.origin);
    }
    if (UNUSABLE_PUBLIC_API_HOSTS.has(apiHost)) {
      const { hostname, protocol } = location;
      if (hostname === 'localhost' || hostname === '127.0.0.1') {
        const proto = protocol === 'https:' ? 'https:' : 'http:';
        return `${proto}//${hostname}:8070`;
      }
      if (isLinearbitsHost(hostname))
        return LINEARBITS_PRODUCTION_APPS?.pad ?? sameOriginFallback();
      return sameOriginFallback();
    }
  } catch {
    return raw;
  }
  return raw;
}

function trimTrailingSlash(value: string): string {
  return value.replace(/\/+$/, '');
}

function isLinearbitsHost(hostname: string): boolean {
  return hostname === 'linearbits.com' || hostname.endsWith('.linearbits.com');
}

/**
 * Hosts where a sibling app really is reachable on a numbered dev port.
 *
 * Anywhere else — Railway domains, preview URLs, custom domains — appending
 * `:4321`/`:4324` to the current hostname produces a URL that refuses
 * every connection, which is how a build that forgot one `VITE_*_URL` turned the
 * app switcher into a set of dead links.
 */
function isDevPortHost(hostname: string): boolean {
  if (hostname === 'localhost' || hostname === '127.0.0.1' || hostname === '[::1]') return true;
  if (hostname.endsWith('.localhost') || hostname.endsWith('.local')) return true;
  // LAN addresses used when testing on a phone against the dev server.
  return /^(?:10|192\.168|172\.(?:1[6-9]|2\d|3[01]))\./.test(hostname);
}

/**
 * Last-resort base for a production build with no configured URL for a sibling
 * app. Staying on the current origin keeps the link inside a working app instead
 * of pointing at a closed port.
 */
function sameOriginFallback(): string {
  if (typeof location === 'undefined') return '';
  return trimTrailingSlash(location.origin);
}

/** The Learn origin per environment, so a development page never links into production. */
const LINEARBITS_PRODUCTION_APPS =
  import.meta.env.VITE_DEPLOY_ENVIRONMENT === 'development'
    ? null
    : ({ pad: LEARN_PAD_PUBLIC_ORIGIN } as const);
const LINEARBITS_DEVELOPMENT_APPS = { pad: 'https://learn-dev.linearbits.com' } as const;

function linearbitsApps(hostname: string) {
  return import.meta.env.VITE_DEPLOY_ENVIRONMENT === 'development' ||
    isDevelopmentLearnHost(hostname)
    ? LINEARBITS_DEVELOPMENT_APPS
    : (LINEARBITS_PRODUCTION_APPS ?? LINEARBITS_DEVELOPMENT_APPS);
}

/**
 * Canonical fallback order, shared by every app and package. Priority:
 *
 *  1. Learn hosts that reverse-proxy pad → this origin (`/api`)
 *  2. Other `*.linearbits.com` → Learn apex (pad is same-origin there)
 *  3. Production elsewhere: same origin, so a reverse proxy can serve `/api`
 *  4. Development: same host on port 8070 (LAN pad API default)
 *
 * Rule 1–2 keep every first-party SPA off `api.linearbits.com` (NXDOMAIN /
 * expired TLS) and off `learn-dev.linearbits.com` when the page is the Railway
 * hub URL.
 */
function defaultApiServerBase(): string {
  if (typeof location === 'undefined') return 'http://localhost:8070';
  const { hostname, protocol, origin } = location;
  if (hostsLearnPadOnThisOrigin(hostname) && origin) return trimTrailingSlash(origin);
  if (isLinearbitsHost(hostname))
    return LINEARBITS_PRODUCTION_APPS?.pad ?? trimTrailingSlash(origin);
  if (import.meta.env.VITE_SINGLE_UNIT === 'true') {
    return trimTrailingSlash(origin);
  }
  const proto = protocol === 'https:' ? 'https:' : 'http:';
  if (import.meta.env.PROD && hostname !== 'localhost' && hostname !== '127.0.0.1') {
    return trimTrailingSlash(location.origin);
  }
  return `${proto}//${hostname}:8070`;
}

export function apiServerHttpBase(): string {
  const raw = configuredApiServerBase();
  if (raw === '/') return sameOriginFallback();
  if (raw) {
    const base = trimTrailingSlash(raw);
    if (typeof location !== 'undefined') {
      try {
        const url = new URL(base);
        if (
          (url.hostname === 'localhost' || url.hostname === '127.0.0.1') &&
          (location.hostname === 'localhost' || location.hostname === '127.0.0.1')
        ) {
          url.hostname = location.hostname;
          return trimTrailingSlash(url.href);
        }
      } catch {
        return base;
      }
    }
    return base;
  }
  return defaultApiServerBase();
}

/** True when a build-time `VITE_API_SERVER_URL` (or the legacy alias) is set. */
export function hasConfiguredApiServer(): boolean {
  return configuredApiServerBase() !== null;
}

export function publicAppUrl(): string {
  const raw = usableAppBase(import.meta.env.VITE_PUBLIC_APP_URL as string | undefined);
  if (raw) return trimTrailingSlash(raw);
  if (typeof location === 'undefined' || !location.hostname) return 'http://localhost:4321';
  if (isLinearbitsHost(location.hostname) || isDevelopmentLearnHost(location.hostname)) {
    return linearbitsApps(location.hostname).pad;
  }
  if (import.meta.env.PROD || !isDevPortHost(location.hostname)) return sameOriginFallback();
  const proto = location.protocol === 'https:' ? 'https:' : 'http:';
  return `${proto}//${location.hostname}:4321`;
}

/**
 * Every LinearBits product (Learn, Jobs, the admin console, the ERP and the apps
 * it hosts: games, company site, memory palaces) ships in ONE deployment per
 * environment, so a "sibling app" is a route on this origin. There are no
 * per-app URLs or env vars any more.
 */
function sameDeploymentUrl(path = ''): string {
  const base =
    typeof location !== 'undefined' && location.origin && location.origin !== 'null'
      ? trimTrailingSlash(location.origin)
      : publicAppUrl();
  if (!path) return base;
  return `${base}${path.startsWith('/') ? path : `/${path}`}`;
}

/** The admin console (`/admin`). */
export function adminAppUrl(path = ''): string {
  return sameDeploymentUrl(path);
}

/** Games now live in the ERP (`/erp/games`); legacy paths stay on this origin. */
export function gamesAppUrl(path = ''): string {
  return sameDeploymentUrl(path);
}

/** Memory pages are Learn and ERP routes on this origin. */
export function memoryAppUrl(path = ''): string {
  return sameDeploymentUrl(path);
}

/** The company site is the ERP's Company module (`/erp/company`). */
export function companyAppUrl(path = ''): string {
  return sameDeploymentUrl(path);
}

/** Animation Hub is a Learn route. Extra path segments stay on that page. */
export function animationsAppUrl(path = ''): string {
  const extra = path ? (path.startsWith('/') ? path : `/${path}`) : '';
  const hub = `/learn/animation-hub${extra}`;
  if (typeof location === 'undefined') return `http://localhost:4321${hub}`;
  return `${trimTrailingSlash(location.origin)}${hub}`;
}

/** Jobs (`/jobs`) is a Learn route on this origin. */
export function linearJobAppUrl(path = ''): string {
  return sameDeploymentUrl(path);
}

/** Origins of every first-party app, for validating cross-app return URLs. */
export function knownAppOrigins(): readonly string[] {
  const origins = new Set<string>();
  for (const base of [
    publicAppUrl(),
    adminAppUrl(),
    gamesAppUrl(),
    memoryAppUrl(),
    companyAppUrl(),
    animationsAppUrl(),
    linearJobAppUrl(),
  ]) {
    try {
      origins.add(new URL(base).origin);
    } catch {
      /* skip unparseable env overrides */
    }
  }
  return [...origins];
}
