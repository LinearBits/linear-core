import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  enterFullscreen,
  exitFullscreen,
  fullscreenAvailable,
  fullscreenElement,
} from './fullscreen';

afterEach(() => {
  vi.unstubAllGlobals();
});

function stubDocument(extra: Record<string, unknown>): void {
  vi.stubGlobal('document', { documentElement: { requestFullscreen: () => {} }, ...extra });
}

describe('fullscreenAvailable', () => {
  it('is false under SSR', () => {
    vi.stubGlobal('document', undefined);
    expect(fullscreenAvailable()).toBe(false);
  });

  it('trusts document.fullscreenEnabled, which already folds in the policy', () => {
    stubDocument({ fullscreenEnabled: false });
    expect(fullscreenAvailable()).toBe(false);
    vi.unstubAllGlobals();
    stubDocument({ fullscreenEnabled: true });
    expect(fullscreenAvailable()).toBe(true);
  });

  it('asks the permissions policy when the document does not say', () => {
    stubDocument({
      featurePolicy: {
        features: () => ['fullscreen'],
        allowsFeature: () => false,
      },
    });
    expect(fullscreenAvailable()).toBe(false);
  });

  it('is false for an element whose engine has no request method', () => {
    stubDocument({ fullscreenEnabled: true });
    expect(fullscreenAvailable({} as Element)).toBe(false);
  });

  it('accepts the old WebKit spelling', () => {
    stubDocument({ webkitFullscreenEnabled: true });
    expect(fullscreenAvailable({ webkitRequestFullscreen: () => {} } as unknown as Element)).toBe(
      true,
    );
  });
});

describe('fullscreenElement', () => {
  it('is null under SSR and reads the standard spelling before WebKit', () => {
    vi.stubGlobal('document', undefined);
    expect(fullscreenElement()).toBeNull();
    vi.unstubAllGlobals();
    const standard = {};
    const webkit = {};
    stubDocument({ fullscreenElement: standard, webkitFullscreenElement: webkit });
    expect(fullscreenElement()).toBe(standard);
    vi.unstubAllGlobals();
    stubDocument({ webkitFullscreenElement: webkit });
    expect(fullscreenElement()).toBe(webkit);
  });
});

describe('enterFullscreen / exitFullscreen', () => {
  it('answers null when the engine offers no method', () => {
    stubDocument({});
    expect(enterFullscreen({} as Element)).toBeNull();
    expect(exitFullscreen()).toBeNull();
  });

  it('binds the request to the element and the exit to the document', async () => {
    const requestFullscreen = vi.fn(function (this: unknown) {
      return this;
    });
    const exit = vi.fn(function (this: unknown) {
      return this;
    });
    stubDocument({ exitFullscreen: exit });
    const element = { requestFullscreen } as unknown as Element;
    await expect(enterFullscreen(element)).resolves.toBe(element);
    await expect(exitFullscreen()).resolves.toBe(document);
  });

  it('falls back to the WebKit spellings', async () => {
    const webkitExitFullscreen = vi.fn();
    stubDocument({ webkitExitFullscreen });
    const webkitRequestFullscreen = vi.fn();
    await enterFullscreen({ webkitRequestFullscreen } as unknown as Element);
    await exitFullscreen();
    expect(webkitRequestFullscreen).toHaveBeenCalledTimes(1);
    expect(webkitExitFullscreen).toHaveBeenCalledTimes(1);
  });
});
