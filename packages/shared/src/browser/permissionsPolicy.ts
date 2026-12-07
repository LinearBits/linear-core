/**
 * "Is this browser feature actually permitted in this document?"
 *
 * Features like camera, microphone, fullscreen and clipboard-write default to
 * `self`, so a top-level page has them and an embedded one — an iframe with no
 * matching `allow=`, or a host sending a restrictive `Permissions-Policy`
 * header — does not. Calling into a blocked feature does not just fail: Chromium
 * REPORTS it, printing "[Violation] Permissions policy violation: camera is not
 * allowed in this document" to the console before the call rejects. For a
 * feature that has a perfectly good fallback (or is optional altogether) that
 * line is pure alarm — it names a capability the product never wanted.
 *
 * So ask first. The answer is only ever used to skip work that cannot succeed;
 * every caller still has to handle a live rejection, because a policy that
 * allows a feature says nothing about whether the user will permit it.
 */

/** The features this codebase actually gates on. Narrow on purpose — a typo'd name reads as "denied". */
export type PolicyFeature =
  | 'camera'
  | 'microphone'
  | 'display-capture'
  | 'fullscreen'
  | 'clipboard-read'
  | 'clipboard-write'
  | 'geolocation'
  | 'autoplay';

/** Chromium exposes `featurePolicy`; the rename to `permissionsPolicy` is still landing. */
type PolicyDocument = Document & {
  permissionsPolicy?: PolicyIntrospection;
  featurePolicy?: PolicyIntrospection;
};

interface PolicyIntrospection {
  allowsFeature: (feature: string) => boolean;
  /** Every feature name this engine understands. */
  features?: () => string[];
}

function introspection(): PolicyIntrospection | null {
  if (typeof document === 'undefined') return null;
  const doc = document as PolicyDocument;
  const policy = doc.permissionsPolicy ?? doc.featurePolicy;
  return typeof policy?.allowsFeature === 'function' ? policy : null;
}

/**
 * False only when the document can be asked AND it says no. Firefox and Safari
 * expose no policy object at all, and an engine that has never heard of a
 * feature answers `false` for it — both are "we cannot tell", which must read as
 * allowed, or the fallback would swallow features that work fine.
 */
export function policyAllows(feature: PolicyFeature): boolean {
  try {
    const policy = introspection();
    if (!policy) return true;
    if (typeof policy.features === 'function' && !policy.features().includes(feature)) return true;
    return policy.allowsFeature(feature);
  } catch {
    return true;
  }
}
