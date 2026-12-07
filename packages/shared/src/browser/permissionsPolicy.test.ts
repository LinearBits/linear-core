import { afterEach, describe, expect, it, vi } from 'vitest';
import { policyAllows } from './permissionsPolicy';

afterEach(() => {
  vi.unstubAllGlobals();
});

/** The shared package tests run under node, so `document` is whatever we stub. */
function stubPolicy(policy: unknown): void {
  vi.stubGlobal('document', policy === undefined ? {} : { featurePolicy: policy });
}

describe('policyAllows', () => {
  it('says yes under SSR, where there is no document to ask', () => {
    vi.stubGlobal('document', undefined);
    expect(policyAllows('camera')).toBe(true);
  });

  it('says yes on an engine with no policy object (Firefox, Safari)', () => {
    stubPolicy(undefined);
    expect(policyAllows('fullscreen')).toBe(true);
  });

  it('reports a feature the document actually forbids', () => {
    stubPolicy({
      features: () => ['camera', 'microphone'],
      allowsFeature: (feature: string) => feature !== 'camera',
    });
    expect(policyAllows('camera')).toBe(false);
    expect(policyAllows('microphone')).toBe(true);
  });

  // allowsFeature() answers `false` for any name it has never heard of, so a
  // feature this engine simply predates would otherwise read as "blocked" and
  // we would disable a capability that works perfectly well.
  it('does not read an unknown feature name as a denial', () => {
    stubPolicy({
      features: () => ['camera'],
      allowsFeature: () => false,
    });
    expect(policyAllows('display-capture')).toBe(true);
  });

  it('prefers the newer permissionsPolicy spelling when both exist', () => {
    vi.stubGlobal('document', {
      permissionsPolicy: { allowsFeature: () => false },
      featurePolicy: { allowsFeature: () => true },
    });
    expect(policyAllows('clipboard-write')).toBe(false);
  });

  it('falls open when introspection throws', () => {
    vi.stubGlobal('document', {
      get featurePolicy(): never {
        throw new Error('nope');
      },
    });
    expect(policyAllows('geolocation')).toBe(true);
  });
});
