import type {
  FeedbackApp,
  FeedbackClientError,
  FeedbackDiagnostics,
  FeedbackPageContext,
} from './types';

/**
 * Page-context capture for the feedback widget.
 *
 * The rule this file exists to enforce: a report should be reproducible without
 * being a surveillance payload. We collect what an engineer needs to stand where
 * the reporter stood — route, viewport, locale, recent client errors — and
 * nothing that identifies them beyond what they typed themselves. No cookies, no
 * storage contents, no form values, no full URLs with query strings or fragments.
 */

const MAX_CAPTURED_ERRORS = 5;
const MAX_ERROR_MESSAGE_LEN = 300;

let errorBuffer: { message: string; source?: string; at: number }[] = [];
let uninstallCapture: (() => void) | null = null;
/**
 * Every caller holds the listeners until it disposes. One shared uninstall used
 * to let the first launcher to unmount (a route swap, a second host) switch
 * capture off for every launcher still mounted.
 */
let captureHolders = 0;
const bootedAt = Date.now();

function trim(value: string, max: number): string {
  const clean = value.replace(/\s+/g, ' ').trim();
  return clean.length > max ? `${clean.slice(0, max)}…` : clean;
}

function record(message: string, source?: string): void {
  const text = trim(message, MAX_ERROR_MESSAGE_LEN);
  if (!text) return;
  errorBuffer.push({ message: text, ...(source ? { source: trim(source, 200) } : {}), at: Date.now() });
  if (errorBuffer.length > MAX_CAPTURED_ERRORS) errorBuffer = errorBuffer.slice(-MAX_CAPTURED_ERRORS);
}

/**
 * Starts recording uncaught errors and rejections into a small ring buffer so a
 * bug report can carry the stack the reporter never saw. Reference-counted:
 * listeners attach once and detach when the last returned disposer runs.
 */
export function installFeedbackErrorCapture(): () => void {
  if (typeof window === 'undefined') return () => {};
  if (!uninstallCapture) {
    const onError = (event: ErrorEvent) => {
      const where = event.filename ? `${event.filename}:${event.lineno ?? 0}` : undefined;
      record(event.message || String(event.error ?? 'Unknown error'), where);
    };
    const onRejection = (event: PromiseRejectionEvent) => {
      const reason = event.reason;
      const message =
        reason instanceof Error ? `${reason.name}: ${reason.message}` : String(reason ?? 'Unhandled rejection');
      record(message, 'unhandledrejection');
    };

    window.addEventListener('error', onError);
    window.addEventListener('unhandledrejection', onRejection);

    uninstallCapture = () => {
      if (typeof window !== 'undefined') {
        window.removeEventListener('error', onError);
        window.removeEventListener('unhandledrejection', onRejection);
      }
      uninstallCapture = null;
      captureHolders = 0;
    };
  }

  captureHolders += 1;
  const installed = uninstallCapture;
  let disposed = false;
  return () => {
    if (disposed) return;
    disposed = true;
    // A reset in between already tore these listeners down; a stale holder must
    // not decrement the count of a newer installation.
    if (uninstallCapture !== installed) return;
    captureHolders -= 1;
    if (captureHolders <= 0) installed();
  };
}

/** Test helper — detaches the listeners and drops buffered errors. */
export function resetFeedbackErrorCapture(): void {
  uninstallCapture?.();
  errorBuffer = [];
}

/** Recent client errors, newest last, with ages relative to now. */
export function capturedClientErrors(now = Date.now()): FeedbackClientError[] {
  return errorBuffer.map((entry) => ({
    message: entry.message,
    ...(entry.source ? { source: entry.source } : {}),
    agoMs: Math.max(0, now - entry.at),
  }));
}

function mediaMatches(query: string): boolean | undefined {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return undefined;
  try {
    return window.matchMedia(query).matches;
  } catch {
    return undefined;
  }
}

function capturePlatform(): string | undefined {
  try {
    const uaData = (navigator as Navigator & { userAgentData?: { platform?: string } }).userAgentData;
    const fromUa = uaData?.platform?.trim();
    if (fromUa) return trim(fromUa, 80);
  } catch {
    /* ignore */
  }
  try {
    const legacy = navigator.platform?.trim();
    if (legacy) return trim(legacy, 80);
  } catch {
    /* ignore */
  }
  return undefined;
}

function captureConnection(): string | undefined {
  try {
    const connection = (
      navigator as Navigator & {
        connection?: { effectiveType?: string; type?: string };
      }
    ).connection;
    const effective = connection?.effectiveType?.trim();
    if (effective) return trim(effective, 40);
    const type = connection?.type?.trim();
    if (type) return trim(type, 40);
  } catch {
    /* ignore */
  }
  return undefined;
}

/**
 * Reads the browser environment. Every lookup is defensive: this runs inside a
 * bug report, so a throwing API must not be the reason the report fails to send.
 */
export function captureDiagnostics(now = Date.now()): FeedbackDiagnostics {
  if (typeof window === 'undefined') return {};
  const out: FeedbackDiagnostics = {};

  try {
    out.viewport = `${window.innerWidth}×${window.innerHeight}`;
    if (window.screen) out.screen = `${window.screen.width}×${window.screen.height}`;
    if (window.devicePixelRatio) out.devicePixelRatio = Math.round(window.devicePixelRatio * 100) / 100;
  } catch {
    /* viewport is a nicety, not a requirement */
  }

  try {
    const hostname = window.location.hostname?.trim();
    if (hostname) out.hostname = trim(hostname, 120);
  } catch {
    /* ignore */
  }

  try {
    out.locale = navigator.language;
    out.online = navigator.onLine;
    const languages = Array.isArray(navigator.languages)
      ? navigator.languages.filter(Boolean).join(', ')
      : '';
    if (languages && languages !== out.locale) out.languages = trim(languages, 120);
  } catch {
    /* ignore */
  }

  const platform = capturePlatform();
  if (platform) out.platform = platform;

  const connection = captureConnection();
  if (connection) out.connection = connection;

  try {
    out.timezone = Intl.DateTimeFormat().resolvedOptions().timeZone;
  } catch {
    /* ignore */
  }

  const dark = mediaMatches('(prefers-color-scheme: dark)');
  if (dark !== undefined) out.colorScheme = dark ? 'dark' : 'light';
  const reduced = mediaMatches('(prefers-reduced-motion: reduce)');
  if (reduced !== undefined) out.reducedMotion = reduced;
  const coarse = mediaMatches('(pointer: coarse)');
  if (coarse !== undefined) out.pointer = coarse ? 'coarse' : 'fine';

  // Referrer is kept origin-only: which site sent them here is useful, which
  // page of it is not worth the privacy cost.
  try {
    if (document.referrer) out.referrer = new URL(document.referrer).origin;
  } catch {
    /* a malformed referrer is simply omitted */
  }

  out.sessionSeconds = Math.max(0, Math.round((now - bootedAt) / 1000));

  const errors = capturedClientErrors(now);
  if (errors.length > 0) out.errors = errors;

  return out;
}

/**
 * Derives the logical route from the URL when the host app has not supplied one:
 * the first meaningful path segment. The hash is never read — it carries
 * deep-link state and invite capability tokens (`#guestToken=…`), which a report
 * must not pick up — so a hash-routed host has to pass its route.
 */
export function inferRoute(href: string): string {
  try {
    const url = new URL(href);
    const segment = url.pathname.split('/').filter(Boolean)[0] ?? '';
    return segment || 'home';
  } catch {
    return '';
  }
}

export interface CapturePageContextOptions {
  app: FeedbackApp;
  /** Host-supplied logical route; falls back to inferRoute(location.href). */
  route?: string;
  appVersion?: string;
  /** Extra app-specific facts merged into diagnostics (e.g. active lesson id). */
  extra?: Record<string, unknown>;
  /** When false, only app/route/path are captured — no environment probing. */
  includeDiagnostics?: boolean;
}

/**
 * Snapshots where the reporter is standing. Called when the dialog opens, not
 * when it sends, so navigating behind the modal cannot rewrite the context.
 */
export function capturePageContext(options: CapturePageContextOptions): FeedbackPageContext {
  const { app, route, appVersion = '', extra, includeDiagnostics = true } = options;
  const hasWindow = typeof window !== 'undefined';
  const href = hasWindow ? window.location.href : '';

  // Query strings routinely carry tokens and search terms, and the hash is where
  // this app keeps deep-link state and invite tokens (`#guestToken=…`); the path
  // alone is enough to find the page.
  let path = '';
  try {
    path = hasWindow ? window.location.pathname : '';
  } catch {
    path = '';
  }

  const diagnostics: FeedbackDiagnostics = includeDiagnostics ? captureDiagnostics() : {};
  if (extra) Object.assign(diagnostics, extra);

  return {
    app,
    route: (route ?? inferRoute(href)).slice(0, 120),
    path: path.slice(0, 400),
    pageTitle: (hasWindow ? document.title : '').slice(0, 300),
    appVersion: appVersion.slice(0, 60),
    diagnostics,
  };
}

/** One-line human summary of the context, shown in the dialog's disclosure. */
export function describePageContext(context: FeedbackPageContext): string[] {
  const lines: string[] = [];
  lines.push(`Page: ${context.pageTitle || context.path || context.route || 'unknown'}`);
  if (context.path) lines.push(`Path: ${context.path}`);
  if (context.route) lines.push(`Route: ${context.route}`);
  const d = context.diagnostics;
  if (d.hostname) lines.push(`Host: ${d.hostname}`);
  if (d.viewport) lines.push(`Window: ${d.viewport}${d.screen ? ` (screen ${d.screen})` : ''}`);
  if (d.locale || d.timezone) lines.push(`Locale: ${[d.locale, d.timezone].filter(Boolean).join(' · ')}`);
  if (d.platform || d.pointer || d.connection) {
    lines.push(
      `Device: ${[d.platform, d.pointer ? `${d.pointer} pointer` : '', d.connection]
        .filter(Boolean)
        .join(' · ')}`,
    );
  }
  // This is the OS preference (prefers-color-scheme), not the app's own theme —
  // label it so nobody triages against the wrong signal.
  if (d.colorScheme) lines.push(`System theme: ${d.colorScheme}`);
  if (typeof d.theme === 'string' && d.theme) lines.push(`App theme: ${d.theme}`);
  if (typeof d.itemId === 'string' && d.itemId) lines.push(`Item: ${d.itemId}`);
  if (typeof d.hubPage === 'string' && d.hubPage) lines.push(`Hub: ${d.hubPage}`);
  if (typeof d.language === 'string' && d.language) lines.push(`Language: ${d.language}`);
  if (typeof d.mode === 'string' && d.mode) lines.push(`Mode: ${d.mode}`);
  if (context.appVersion) lines.push(`Build: ${context.appVersion}`);
  if (d.errors?.length) lines.push(`Recent errors: ${d.errors.length}`);
  return lines;
}
