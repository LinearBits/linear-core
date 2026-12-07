import { policyAllows } from './permissionsPolicy';

/**
 * "Can this document go fullscreen at all?"
 *
 * `requestFullscreen()` is gated on the `fullscreen` permissions policy, and a
 * blocked call reports a console violation on its way to rejecting — so an
 * embedded page (an iframe with no `allow="fullscreen"`) would light up the
 * console every time somebody pressed a Present button that could never work.
 *
 * The spec already answers this question: `document.fullscreenEnabled` is false
 * exactly when the API is missing OR the policy forbids it. Where that property
 * is missing we ask the policy directly, then fall back to feature-detecting the
 * method, so old WebKit still gets a straight answer.
 */

type FullscreenDocument = Document & {
  webkitFullscreenEnabled?: boolean;
  webkitExitFullscreen?: () => void | Promise<void>;
  webkitFullscreenElement?: Element | null;
};

type FullscreenElement = Element & {
  webkitRequestFullscreen?: () => void | Promise<void>;
};

/**
 * True when `target` (default: the page itself) could actually be taken
 * fullscreen. Callers must still handle a rejection — a document that permits
 * fullscreen can refuse a request that did not come from a user gesture.
 */
export function fullscreenAvailable(target?: Element | null): boolean {
  try {
    if (typeof document === 'undefined') return false;
    const element = (target ?? document.documentElement) as FullscreenElement | null;
    if (!element) return false;
    const hasApi =
      typeof element.requestFullscreen === 'function' ||
      typeof element.webkitRequestFullscreen === 'function';
    if (!hasApi) return false;

    const doc = document as FullscreenDocument;
    const enabled = doc.fullscreenEnabled ?? doc.webkitFullscreenEnabled;
    if (typeof enabled === 'boolean') return enabled;
    return policyAllows('fullscreen');
  } catch {
    return false;
  }
}

/** The element the document is showing fullscreen, under either spelling. */
export function fullscreenElement(): Element | null {
  if (typeof document === 'undefined') return null;
  const doc = document as FullscreenDocument;
  return doc.fullscreenElement ?? doc.webkitFullscreenElement ?? null;
}

/**
 * Ask the engine to show `target` fullscreen. Null when it offers no request
 * method; otherwise the request's promise, which rejects the way the browser
 * does (no user gesture, a policy refusal) and is the caller's to catch.
 */
export function enterFullscreen(target: Element): Promise<void> | null {
  const element = target as FullscreenElement;
  const request =
    element.requestFullscreen?.bind(element) ?? element.webkitRequestFullscreen?.bind(element);
  return request ? settle(request) : null;
}

/** Leave fullscreen under either spelling; null when the engine offers no exit. */
export function exitFullscreen(): Promise<void> | null {
  if (typeof document === 'undefined') return null;
  const doc = document as FullscreenDocument;
  const exit = doc.exitFullscreen?.bind(doc) ?? doc.webkitExitFullscreen?.bind(doc);
  return exit ? settle(exit) : null;
}

/**
 * Prefixed WebKit methods return nothing and can throw synchronously; fold that
 * throw into the returned promise so callers' `.catch` actually sees it.
 */
function settle(call: () => void | Promise<void>): Promise<void> {
  try {
    return Promise.resolve(call());
  } catch (error) {
    return Promise.reject(error);
  }
}
