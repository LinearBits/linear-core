import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  ScreenshotError,
  captureViewportScreenshot,
  revokeScreenshot,
  screenshotCaptureSupported,
} from './screenshot';

/**
 * The shared package runs vitest under the node environment, so each test
 * installs the handful of browser globals the capture path actually touches.
 * That is also the point: if the module ever reaches for an unguarded API these
 * tests are where it explodes.
 */

class FakeTrack {
  stopped = 0;
  constructor(private readonly settings: { displaySurface?: string }) {}
  getSettings() {
    return this.settings;
  }
  stop() {
    this.stopped += 1;
  }
}

class FakeStream {
  constructor(readonly tracks: FakeTrack[]) {}
  getVideoTracks() {
    return this.tracks;
  }
  getTracks() {
    return this.tracks;
  }
}

type EncodeCall = { type: string; quality?: number };

interface Harness {
  tracks: FakeTrack[];
  encodeCalls: EncodeCall[];
  drawCalls: { width: number; height: number }[];
  imageCaptures: number;
  framesGrabbed: number;
}

/**
 * Installs a browser that shares one tab and encodes whatever the encoder
 * callback returns. `displaySurface` and the encoder are what each test varies.
 */
function installBrowser(options: {
  displaySurface?: string;
  frame?: { width: number; height: number };
  encode?: (call: EncodeCall) => Blob | null;
  getDisplayMedia?: () => Promise<unknown>;
}): Harness {
  const frame = options.frame ?? { width: 3200, height: 1800 };
  const harness: Harness = {
    tracks: [new FakeTrack({ displaySurface: options.displaySurface ?? 'browser' })],
    encodeCalls: [],
    drawCalls: [],
    imageCaptures: 0,
    framesGrabbed: 0,
  };
  const stream = new FakeStream(harness.tracks);

  vi.stubGlobal('navigator', {
    mediaDevices: {
      getDisplayMedia: options.getDisplayMedia ?? (async () => stream),
    },
  });

  vi.stubGlobal(
    'ImageCapture',
    class {
      constructor(_track: unknown) {
        harness.imageCaptures += 1;
      }
      async grabFrame() {
        harness.framesGrabbed += 1;
        return { width: frame.width, height: frame.height, close: () => {} };
      }
    },
  );

  vi.stubGlobal(
    'createImageBitmap',
    async (_source: unknown, opts: { resizeWidth: number; resizeHeight: number }) => ({
      width: opts.resizeWidth,
      height: opts.resizeHeight,
      close: () => {},
    }),
  );

  const encode = options.encode ?? (({ type }) => new Blob([new Uint8Array([1, 2, 3, 4])], { type }));
  vi.stubGlobal(
    'OffscreenCanvas',
    class {
      constructor(
        public width: number,
        public height: number,
      ) {}
      getContext(kind: string) {
        if (kind !== '2d') return null;
        return {
          drawImage: (_source: unknown, _x: number, _y: number, w: number, h: number) => {
            harness.drawCalls.push({ width: w, height: h });
          },
        };
      }
      async convertToBlob(call: EncodeCall) {
        harness.encodeCalls.push(call);
        const blob = encode(call);
        // A missing codec rejects rather than returning a substitute.
        if (!blob) throw new Error('unsupported codec');
        return blob;
      }
    },
  );

  return harness;
}

/**
 * A browser with no ImageCapture, which is what Firefox and Safari actually are.
 * That forces the `<video>` fallback — the path where a stalled stream or a
 * backgrounded tab used to hang the capture forever with the share indicator
 * still lit, so it needs its own harness rather than being assumed equivalent.
 */
function installVideoBrowser(options: {
  displaySurface?: string;
  frame?: { width: number; height: number };
  /** Which paint signal this fake engine offers. */
  paint?: 'rvfc' | 'raf';
  /** false = the frame callback never fires (stalled stream, background tab). */
  paints?: boolean;
  /** false = loadedmetadata never arrives. */
  metadata?: boolean;
}): Harness {
  const harness = installBrowser({
    ...(options.displaySurface === undefined ? {} : { displaySurface: options.displaySurface }),
    ...(options.frame ? { frame: options.frame } : {}),
  });
  const frame = options.frame ?? { width: 3200, height: 1800 };
  const paints = options.paints !== false;
  const metadata = options.metadata !== false;

  // The whole point of this harness: no ImageCapture to grab through.
  vi.stubGlobal('ImageCapture', undefined);

  const video = {
    muted: false,
    playsInline: false,
    videoWidth: 0,
    videoHeight: 0,
    listeners: new Map<string, Set<() => void>>(),
    _srcObject: null as unknown,
    get srcObject() {
      return this._srcObject;
    },
    set srcObject(value: unknown) {
      this._srcObject = value;
      if (!value || !metadata) return;
      queueMicrotask(() => {
        video.videoWidth = frame.width;
        video.videoHeight = frame.height;
        for (const fn of video.listeners.get('loadedmetadata') ?? []) fn();
      });
    },
    addEventListener(type: string, fn: () => void) {
      const set = video.listeners.get(type) ?? new Set();
      set.add(fn);
      video.listeners.set(type, set);
    },
    removeEventListener(type: string, fn: () => void) {
      video.listeners.get(type)?.delete(fn);
    },
    play: async () => {},
    pause: () => {},
    ...(options.paint === 'raf'
      ? {}
      : {
          requestVideoFrameCallback(cb: () => void) {
            if (paints) queueMicrotask(cb);
            return 1;
          },
        }),
  };

  vi.stubGlobal('document', { createElement: () => video });
  if (options.paint === 'raf') {
    vi.stubGlobal('requestAnimationFrame', (cb: () => void) => {
      if (paints) queueMicrotask(cb as () => void);
      return 1;
    });
  }
  return harness;
}

function namedError(name: string): Error {
  const err = new Error(name);
  err.name = name;
  return err;
}

async function captureFailure(
  promise: Promise<unknown>,
): Promise<{ reason: string; error: ScreenshotError }> {
  try {
    await promise;
  } catch (err) {
    expect(err).toBeInstanceOf(ScreenshotError);
    const error = err as ScreenshotError;
    return { reason: error.reason, error };
  }
  throw new Error('expected the capture to reject');
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('screenshotCaptureSupported', () => {
  it('is false when the browser has no getDisplayMedia', () => {
    vi.stubGlobal('navigator', { mediaDevices: {} });
    expect(screenshotCaptureSupported()).toBe(false);
  });

  it('is false when there is no navigator at all (SSR)', () => {
    vi.stubGlobal('navigator', undefined);
    expect(screenshotCaptureSupported()).toBe(false);
  });

  it('is true once getDisplayMedia exists', () => {
    installBrowser({});
    expect(screenshotCaptureSupported()).toBe(true);
  });

  // An embedded document with no allow="display-capture" rejects the picker
  // with NotAllowedError — indistinguishable from "the reporter cancelled". The
  // dialog has to learn it is unavailable BEFORE it offers the button.
  it('is false when the document forbids display-capture', () => {
    installBrowser({});
    vi.stubGlobal('document', {
      featurePolicy: {
        features: () => ['display-capture'],
        allowsFeature: (feature: string) => feature !== 'display-capture',
      },
    });
    expect(screenshotCaptureSupported()).toBe(false);
  });
});

describe('captureViewportScreenshot', () => {
  it('rejects with "unsupported" when the browser cannot share a tab', async () => {
    vi.stubGlobal('navigator', { mediaDevices: {} });
    const { reason } = await captureFailure(captureViewportScreenshot());
    expect(reason).toBe('unsupported');
  });

  it('maps a dismissed picker (NotAllowedError) to "denied"', async () => {
    installBrowser({
      getDisplayMedia: async () => {
        throw namedError('NotAllowedError');
      },
    });
    const { reason } = await captureFailure(captureViewportScreenshot());
    expect(reason).toBe('denied');
  });

  it('maps a browser that refuses the request outright to "unsupported"', async () => {
    installBrowser({
      getDisplayMedia: async () => {
        throw namedError('NotSupportedError');
      },
    });
    expect((await captureFailure(captureViewportScreenshot())).reason).toBe('unsupported');
  });

  it('maps an unrecognised picker failure to "failed", not to a guess', async () => {
    installBrowser({
      getDisplayMedia: async () => {
        throw new Error('something went sideways');
      },
    });
    expect((await captureFailure(captureViewportScreenshot())).reason).toBe('failed');
  });

  it('refuses a monitor share without reading a frame, and stops every track', async () => {
    const harness = installBrowser({ displaySurface: 'monitor' });
    const { reason } = await captureFailure(captureViewportScreenshot());
    expect(reason).toBe('wrong-surface');
    expect(harness.framesGrabbed).toBe(0);
    expect(harness.imageCaptures).toBe(0);
    expect(harness.drawCalls).toEqual([]);
    expect(harness.encodeCalls).toEqual([]);
    for (const track of harness.tracks) expect(track.stopped).toBeGreaterThan(0);
  });

  it('refuses a share whose surface the browser will not name', async () => {
    const harness = installBrowser({ displaySurface: undefined });
    harness.tracks[0]!.getSettings = () => ({});
    const { reason } = await captureFailure(captureViewportScreenshot());
    expect(reason).toBe('wrong-surface');
    expect(harness.framesGrabbed).toBe(0);
  });

  it('returns bare base64 at the downscaled size and stops the stream', async () => {
    const harness = installBrowser({ frame: { width: 3200, height: 1800 } });
    const shot = await captureViewportScreenshot();

    expect(shot.data).toBe('AQIDBA==');
    expect(shot.data.startsWith('data:')).toBe(false);
    expect(shot.mime).toBe('image/webp');
    expect(shot.width).toBe(1600);
    expect(shot.height).toBe(900);
    expect(shot.bytes).toBe(4);
    expect(shot.previewUrl.startsWith('blob:')).toBe(true);
    expect(harness.framesGrabbed).toBe(1);
    expect(harness.drawCalls).toEqual([{ width: 1600, height: 900 }]);
    expect(harness.encodeCalls[0]).toEqual({ type: 'image/webp', quality: 0.82 });
    for (const track of harness.tracks) expect(track.stopped).toBeGreaterThan(0);

    revokeScreenshot(shot);
  });

  it('leaves a frame that is already small enough alone', async () => {
    installBrowser({ frame: { width: 900, height: 600 } });
    const shot = await captureViewportScreenshot();
    expect([shot.width, shot.height]).toEqual([900, 600]);
  });

  it('walks down the quality ladder until an encode fits', async () => {
    const harness = installBrowser({
      encode: ({ quality }) =>
        new Blob([new Uint8Array(quality === 0.82 ? 4096 : 8)], { type: 'image/webp' }),
    });
    const shot = await captureViewportScreenshot({ maxBytes: 64 });
    expect(shot.bytes).toBe(8);
    expect(harness.encodeCalls.map((call) => call.quality)).toEqual([0.82, 0.6]);
  });

  it('rejects with "too-large" when nothing gets under the cap', async () => {
    const harness = installBrowser({
      encode: ({ type }) => new Blob([new Uint8Array(4096)], { type }),
    });
    const { reason } = await captureFailure(captureViewportScreenshot({ maxBytes: 64 }));
    expect(reason).toBe('too-large');
    // Every rung was tried, and PNG was not used as an escape hatch from the cap.
    expect(harness.encodeCalls).toEqual([
      { type: 'image/webp', quality: 0.82 },
      { type: 'image/webp', quality: 0.6 },
      { type: 'image/jpeg', quality: 0.75 },
    ]);
    for (const track of harness.tracks) expect(track.stopped).toBeGreaterThan(0);
  });

  it('falls back to PNG only when webp and jpeg are both missing', async () => {
    const harness = installBrowser({
      encode: ({ type }) => (type === 'image/png' ? new Blob([new Uint8Array([9])], { type }) : null),
    });
    const shot = await captureViewportScreenshot();
    expect(shot.mime).toBe('image/png');
    expect(harness.encodeCalls[harness.encodeCalls.length - 1]).toEqual({ type: 'image/png' });
  });

  it('honours an already-aborted signal without opening the picker', async () => {
    const picker = vi.fn(async () => new FakeStream([new FakeTrack({ displaySurface: 'browser' })]));
    const harness = installBrowser({ getDisplayMedia: picker });
    const controller = new AbortController();
    controller.abort();
    const { reason } = await captureFailure(captureViewportScreenshot({ signal: controller.signal }));
    expect(reason).toBe('failed');
    // The claim in the name is about the picker, so assert on the picker.
    expect(picker).not.toHaveBeenCalled();
    expect(harness.imageCaptures).toBe(0);
  });

  it('never asks for more bytes than the API will store', async () => {
    const harness = installBrowser({
      encode: ({ type }) => new Blob([new Uint8Array(8)], { type }),
    });
    // A caller asking for 50 MB is clamped to the contract, not obeyed.
    await captureViewportScreenshot({ maxBytes: 50 * 1024 * 1024 });
    expect(harness.encodeCalls[0]).toEqual({ type: 'image/webp', quality: 0.82 });
  });

  it('says "failed", not "too-large", when no encoder produces anything', async () => {
    installBrowser({ encode: () => null });
    const { reason } = await captureFailure(captureViewportScreenshot());
    // "This page is too heavy to capture" would send the reporter chasing a
    // problem that is not theirs.
    expect(reason).toBe('failed');
  });

  describe('without ImageCapture (the <video> fallback)', () => {
    it('reads one painted frame and stops the stream', async () => {
      const harness = installVideoBrowser({ frame: { width: 2400, height: 1200 } });
      const shot = await captureViewportScreenshot();

      expect(shot.mime).toBe('image/webp');
      expect([shot.width, shot.height]).toEqual([1600, 800]);
      expect(harness.drawCalls).toEqual([{ width: 1600, height: 800 }]);
      for (const track of harness.tracks) expect(track.stopped).toBeGreaterThan(0);
      revokeScreenshot(shot);
    });

    // Chromium checks the `camera` permissions policy inside the ImageCapture
    // constructor and prints a console violation on the way to throwing, so a
    // page in an iframe with no allow="camera" used to scare the reporter with
    // "camera is not allowed in this document" from a feature that never asks
    // for a camera. The frame still has to come back, via <video>.
    it('never touches ImageCapture when the camera policy is off', async () => {
      const harness = installVideoBrowser({ frame: { width: 2400, height: 1200 } });
      const doc = globalThis.document as unknown as Record<string, unknown>;
      vi.stubGlobal('document', {
        ...doc,
        permissionsPolicy: { allowsFeature: (feature: string) => feature !== 'camera' },
      });
      vi.stubGlobal(
        'ImageCapture',
        class {
          constructor() {
            harness.imageCaptures += 1;
          }
        },
      );

      const shot = await captureViewportScreenshot();

      expect(harness.imageCaptures).toBe(0);
      expect([shot.width, shot.height]).toEqual([1600, 800]);
      revokeScreenshot(shot);
    });

    it('works on an engine with only requestAnimationFrame', async () => {
      const harness = installVideoBrowser({ paint: 'raf' });
      const shot = await captureViewportScreenshot();
      expect(shot.mime).toBe('image/webp');
      for (const track of harness.tracks) expect(track.stopped).toBeGreaterThan(0);
      revokeScreenshot(shot);
    });

    it('fails rather than uploading a black frame when the stream never paints', async () => {
      vi.useFakeTimers();
      try {
        const harness = installVideoBrowser({ paints: false });
        const pending = captureFailure(captureViewportScreenshot());
        await vi.advanceTimersByTimeAsync(6000);
        const { reason } = await pending;

        expect(reason).toBe('failed');
        expect(harness.encodeCalls).toEqual([]);
        // The share indicator must not be left burning after the timeout.
        for (const track of harness.tracks) expect(track.stopped).toBeGreaterThan(0);
      } finally {
        vi.useRealTimers();
      }
    });

    it('does not hang forever when requestAnimationFrame is paused in a background tab', async () => {
      vi.useFakeTimers();
      try {
        const harness = installVideoBrowser({ paint: 'raf', paints: false });
        const pending = captureFailure(captureViewportScreenshot());
        await vi.advanceTimersByTimeAsync(6000);
        const { reason } = await pending;

        expect(reason).toBe('failed');
        for (const track of harness.tracks) expect(track.stopped).toBeGreaterThan(0);
      } finally {
        vi.useRealTimers();
      }
    });

    it('gives up when the stream never reports its dimensions', async () => {
      vi.useFakeTimers();
      try {
        const harness = installVideoBrowser({ metadata: false });
        const pending = captureFailure(captureViewportScreenshot());
        await vi.advanceTimersByTimeAsync(6000);
        expect((await pending).reason).toBe('failed');
        for (const track of harness.tracks) expect(track.stopped).toBeGreaterThan(0);
      } finally {
        vi.useRealTimers();
      }
    });
  });
});

describe('revokeScreenshot', () => {
  it('releases the thumbnail\u2019s object URL', async () => {
    installBrowser({});
    const shot = await captureViewportScreenshot();
    const revoke = vi.spyOn(URL, 'revokeObjectURL');
    try {
      revokeScreenshot(shot);
      expect(revoke).toHaveBeenCalledWith(shot.previewUrl);
    } finally {
      revoke.mockRestore();
    }
  });

  it('ignores null and non-blob URLs', () => {
    expect(() => revokeScreenshot(null)).not.toThrow();
    expect(() =>
      revokeScreenshot({
        data: '',
        mime: 'image/webp',
        width: 1,
        height: 1,
        bytes: 0,
        previewUrl: '',
      }),
    ).not.toThrow();
  });
});
