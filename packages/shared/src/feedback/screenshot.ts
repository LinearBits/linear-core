import { policyAllows } from '../browser/permissionsPolicy';
import { FEEDBACK_SCREENSHOT_MAX_BYTES, type FeedbackScreenshotMime } from './types';

/**
 * Viewport capture for the feedback widget.
 *
 * The rule this file exists to enforce: nothing outside a browser tab is ever
 * captured. Browsers only hand out a screen-share stream, never a "screenshot
 * of you"; the picker they show can always offer a whole monitor or somebody
 * else's window. So the surface check below is not a nicety — it is the
 * feature. A frame that came from a desktop share may hold a password manager,
 * a private inbox, an unrelated employer's code, and it must never reach our
 * servers, our operators, or even the preview thumbnail.
 *
 * Be precise about the strength of that guarantee. `displaySurface: 'browser'`
 * proves the frame came from *a tab*, not that it came from *this* tab —
 * `preferCurrentTab` only preselects one, and only on Chromium. The last mile is
 * the dialog's thumbnail: the reporter sees the exact frame before it is sent,
 * and can drop it. Monitors and windows are refused outright and never read.
 *
 * Everything here is browser-only and guarded behind typeof checks so the module
 * imports cleanly under SSR and in a bare node test environment.
 */

export type ScreenshotFailure =
  /** The browser has no getDisplayMedia at all (older Safari, most in-app webviews). */
  | 'unsupported'
  /** The picker was dismissed — the reporter changed their mind, not an error. */
  | 'denied'
  /** They shared a monitor or another window; we threw the stream away unread. */
  | 'wrong-surface'
  /** Even the lowest-quality encode stayed above the byte cap. */
  | 'too-large'
  | 'failed';

export class ScreenshotError extends Error {
  readonly reason: ScreenshotFailure;

  constructor(reason: ScreenshotFailure, message?: string) {
    super(message ?? reason);
    this.name = 'ScreenshotError';
    this.reason = reason;
    // Subclassing a built-in loses the prototype link when this is transpiled
    // down; without this, `err instanceof ScreenshotError` silently goes false.
    Object.setPrototypeOf(this, ScreenshotError.prototype);
  }
}

export interface CapturedScreenshot {
  /** Base64 payload with no `data:` prefix — drops straight into FeedbackScreenshot. */
  readonly data: string;
  readonly mime: FeedbackScreenshotMime;
  readonly width: number;
  readonly height: number;
  /** Encoded image bytes, i.e. what the byte cap is measured against. */
  readonly bytes: number;
  /** Object URL for the dialog thumbnail. The caller must revokeScreenshot(). */
  readonly previewUrl: string;
}

/** Long edge of the stored capture. 1600 reads fine on a retina thumbnail and keeps webp well under the cap. */
const DEFAULT_MAX_EDGE = 1600;

/**
 * Working byte target, well under the 3 MB the API will store. Encoding to the
 * hard cap would let a pathological page ship a 4 MB base64 body for a picture
 * that is worth a few hundred KB; the ladder steps down instead.
 */
const DEFAULT_MAX_BYTES = Math.min(FEEDBACK_SCREENSHOT_MAX_BYTES, 1_200_000);

/** Quality ladder, cheapest-to-store first. PNG is the last resort, never a preference. */
const ENCODE_ATTEMPTS: { type: Exclude<FeedbackScreenshotMime, 'image/png'>; quality: number }[] = [
  { type: 'image/webp', quality: 0.82 },
  { type: 'image/webp', quality: 0.6 },
  { type: 'image/jpeg', quality: 0.75 },
];

/** A frame that has not arrived in five seconds is never arriving; fail rather than hang the dialog. */
const FRAME_TIMEOUT_MS = 5000;

/** 8 KB keeps the argument list far below the engine's apply() limit. */
const BASE64_CHUNK = 8 * 1024;

/**
 * getDisplayMedia members that pin the picker to the current tab. None of these
 * are in lib.dom's DisplayMediaStreamOptions yet, and they are exactly the ones
 * we cannot afford to drop, so they get a real local type instead of `as any`.
 */
interface CurrentTabDisplayMediaOptions {
  video: { displaySurface: 'browser' };
  audio: false;
  preferCurrentTab: true;
  selfBrowserSurface: 'include';
  surfaceSwitching: 'exclude';
  monitorTypeSurfaces: 'exclude';
}

const CURRENT_TAB_REQUEST: CurrentTabDisplayMediaOptions = {
  video: { displaySurface: 'browser' },
  audio: false,
  preferCurrentTab: true,
  selfBrowserSurface: 'include',
  surfaceSwitching: 'exclude',
  monitorTypeSurfaces: 'exclude',
};

type GrabbableTrack = MediaStreamTrack & {
  getSettings?: () => MediaTrackSettings & { displaySurface?: string };
};

type ImageCaptureLike = { grabFrame: () => Promise<ImageBitmap> };

type CanvasLike = HTMLCanvasElement | OffscreenCanvas;

function globalOf<T>(name: string): T | undefined {
  return (globalThis as unknown as Record<string, T | undefined>)[name];
}

/**
 * True when this browser can be asked for a tab capture at all.
 *
 * The policy check belongs here rather than at the call site. Where
 * `display-capture` is off, getDisplayMedia rejects with NotAllowedError — the
 * same name a dismissed picker throws — so offering the button anyway would end
 * in "the capture was cancelled" for a reporter who was never shown a picker to
 * cancel. Saying "not supported here" up front is the honest answer, and the
 * dialog simply drops the attach-a-screenshot control.
 */
export function screenshotCaptureSupported(): boolean {
  try {
    if (typeof navigator === 'undefined') return false;
    const devices = navigator.mediaDevices as MediaDevices | undefined;
    if (typeof devices?.getDisplayMedia !== 'function') return false;
    return policyAllows('display-capture');
  } catch {
    return false;
  }
}

function throwIfAborted(signal?: AbortSignal): void {
  if (signal?.aborted) throw new ScreenshotError('failed', 'Screenshot capture was cancelled.');
}

/** Stops every track. Called on every exit path — a share indicator left burning after the dialog closes reads as spyware. */
function stopStream(stream: MediaStream | null): void {
  if (!stream) return;
  try {
    for (const track of stream.getTracks()) {
      try {
        track.stop();
      } catch {
        /* a track that refuses to stop must not mask the real outcome */
      }
    }
  } catch {
    /* ignore */
  }
}

/** getDisplayMedia's rejection is the only signal for "user said no" vs "browser can't". */
function pickerFailure(err: unknown): ScreenshotFailure {
  const name = err instanceof Error ? err.name : '';
  if (name === 'NotAllowedError') return 'denied';
  if (name === 'NotSupportedError') return 'unsupported';
  return 'failed';
}

/**
 * The privacy gate. Anything that is not a browser tab — a monitor, a window,
 * or a browser that will not say what it handed us — is treated as a refusal.
 * Failing closed can cost a screenshot on an old browser; failing open costs
 * somebody their desktop.
 */
function isCurrentTabSurface(track: GrabbableTrack): boolean {
  try {
    return typeof track.getSettings === 'function' && track.getSettings().displaySurface === 'browser';
  } catch {
    return false;
  }
}

function waitForEvent(target: EventTarget, type: string, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const done = (fn: () => void) => {
      if (timer !== undefined) clearTimeout(timer);
      target.removeEventListener(type, onEvent);
      signal?.removeEventListener('abort', onAbort);
      fn();
    };
    const onEvent = () => done(resolve);
    const onAbort = () => done(() => reject(new ScreenshotError('failed', 'Screenshot capture was cancelled.')));
    timer = setTimeout(
      () => done(() => reject(new ScreenshotError('failed', `Timed out waiting for ${type}.`))),
      FRAME_TIMEOUT_MS,
    );
    target.addEventListener(type, onEvent, { once: true });
    signal?.addEventListener('abort', onAbort, { once: true });
  });
}

/**
 * Waits until the video has actually painted something. A freshly attached
 * screen-share paints black for a frame or two, so metadata alone is not enough.
 */
function waitForPaintedFrame(video: HTMLVideoElement, signal?: AbortSignal): Promise<void> {
  const withCallback = video as HTMLVideoElement & {
    requestVideoFrameCallback?: (cb: () => void) => number;
  };
  const raf = globalOf<(cb: () => void) => number>('requestAnimationFrame');
  const hasRvfc = typeof withCallback.requestVideoFrameCallback === 'function';
  if (!hasRvfc && typeof raf !== 'function') {
    return new Promise((resolve) => setTimeout(resolve, 100));
  }

  return new Promise((resolve, reject) => {
    let settled = false;
    const done = (fn: () => void) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      signal?.removeEventListener('abort', onAbort);
      fn();
    };
    const onAbort = () =>
      done(() => reject(new ScreenshotError('failed', 'Screenshot capture was cancelled.')));
    // Timing out has to REJECT, not resolve. Resolving would hand the encoder a
    // <video> that has painted nothing and quietly upload a black rectangle as
    // the reporter's bug report. The rAF branch needs this even more than the
    // rVFC one: requestAnimationFrame is paused in a background tab, so a
    // reporter who switches away after the picker would otherwise leave this
    // promise pending forever — with the screen-share indicator still lit,
    // because the caller's `finally` never runs.
    const timer = setTimeout(
      () => done(() => reject(new ScreenshotError('failed', 'The shared tab never painted a frame.'))),
      FRAME_TIMEOUT_MS,
    );
    signal?.addEventListener('abort', onAbort, { once: true });

    if (hasRvfc) {
      withCallback.requestVideoFrameCallback!(() => done(resolve));
      return;
    }
    // Two frames: the first lands mid-composite, the second is guaranteed to be
    // after a real paint of the stream.
    raf!(() => raf!(() => done(resolve)));
  });
}

type FrameSource = {
  source: CanvasImageSource;
  width: number;
  height: number;
  release: () => void;
};

/**
 * Chromium gates ImageCapture on the `camera` permissions policy even when the
 * track came from a screen share, and the constructor reports the violation to
 * the console before it throws. Wherever that policy is off — an iframe with no
 * allow="camera", a host sending `Permissions-Policy: camera=()` — the throw was
 * already handled below, but the reporter still saw a scary "camera is not
 * allowed in this document" line in a feature that never touches the camera.
 * Asking first skips straight to the <video> path, which yields the same frame.
 */
/** The preferred path: one frame, no DOM, no playback. */
async function grabViaImageCapture(track: GrabbableTrack): Promise<FrameSource | null> {
  const Ctor = globalOf<new (track: MediaStreamTrack) => ImageCaptureLike>('ImageCapture');
  if (typeof Ctor !== 'function' || !policyAllows('camera')) return null;
  try {
    const bitmap = await new Ctor(track).grabFrame();
    if (!bitmap?.width || !bitmap.height) {
      // Bail out through the same door every other path uses; returning early
      // without closing leaks the bitmap's backing store into the fallback path.
      bitmap?.close?.();
      return null;
    }
    return {
      source: bitmap,
      width: bitmap.width,
      height: bitmap.height,
      release: () => bitmap.close?.(),
    };
  } catch {
    // Firefox and Safari have no ImageCapture, and Chrome occasionally rejects
    // on the very first frame; the video path below covers both.
    return null;
  }
}

async function grabViaVideoElement(stream: MediaStream, signal?: AbortSignal): Promise<FrameSource> {
  if (typeof document === 'undefined') {
    throw new ScreenshotError('failed', 'No document available to read a frame from.');
  }
  const video = document.createElement('video');
  const release = () => {
    try {
      video.pause();
      video.srcObject = null;
    } catch {
      /* ignore */
    }
  };
  try {
    video.muted = true;
    (video as HTMLVideoElement & { playsInline?: boolean }).playsInline = true;
    video.srcObject = stream;
    await waitForEvent(video, 'loadedmetadata', signal);
    throwIfAborted(signal);
    // A detached muted video is allowed to autoplay; if a policy still blocks
    // it, the frame callback below will simply time out into 'failed'.
    await video.play().catch(() => {});
    await waitForPaintedFrame(video, signal);
    throwIfAborted(signal);
    if (!video.videoWidth || !video.videoHeight) {
      throw new ScreenshotError('failed', 'The shared tab produced an empty frame.');
    }
    return { source: video, width: video.videoWidth, height: video.videoHeight, release };
  } catch (err) {
    release();
    throw err;
  }
}

function createCanvas(width: number, height: number): CanvasLike | null {
  const Offscreen = globalOf<new (w: number, h: number) => OffscreenCanvas>('OffscreenCanvas');
  if (typeof Offscreen === 'function') return new Offscreen(width, height);
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  return canvas;
}

/** The high-quality downscale. Falls back to a plain drawImage scale when the browser cannot resize a bitmap. */
async function resizeBitmap(
  source: CanvasImageSource,
  width: number,
  height: number,
): Promise<ImageBitmap | null> {
  const create = globalOf<
    (
      source: CanvasImageSource,
      options: { resizeWidth: number; resizeHeight: number; resizeQuality: 'high' },
    ) => Promise<ImageBitmap>
  >('createImageBitmap');
  if (typeof create !== 'function') return null;
  try {
    return await create(source, { resizeWidth: width, resizeHeight: height, resizeQuality: 'high' });
  } catch {
    return null;
  }
}

async function encodeCanvas(canvas: CanvasLike, type: string, quality?: number): Promise<Blob | null> {
  const offscreen = canvas as OffscreenCanvas;
  if (typeof offscreen.convertToBlob === 'function') {
    try {
      return await offscreen.convertToBlob(quality === undefined ? { type } : { type, quality });
    } catch {
      // convertToBlob rejects outright on a codec it does not have — that is how
      // we learn webp is unavailable here.
      return null;
    }
  }
  const element = canvas as HTMLCanvasElement;
  if (typeof element.toBlob !== 'function') return null;
  return new Promise<Blob | null>((resolve) => {
    try {
      element.toBlob((blob) => resolve(blob), type, quality);
    } catch {
      resolve(null);
    }
  });
}

function blobMime(blob: Blob): string {
  return (blob.type || '').split(';')[0]?.trim().toLowerCase() ?? '';
}

/**
 * Walks the quality ladder and takes the first encode that fits. A blob whose
 * type came back different from the one we asked for means the encoder is
 * missing (toBlob quietly substitutes PNG), so that rung does not count as a
 * real attempt.
 */
async function encodeUnderCap(
  canvas: CanvasLike,
  maxBytes: number,
  signal?: AbortSignal,
): Promise<{ blob: Blob; mime: FeedbackScreenshotMime }> {
  let anyCodecWorked = false;
  for (const attempt of ENCODE_ATTEMPTS) {
    throwIfAborted(signal);
    const blob = await encodeCanvas(canvas, attempt.type, attempt.quality);
    if (!blob || blobMime(blob) !== attempt.type) continue;
    anyCodecWorked = true;
    if (blob.size > 0 && blob.size <= maxBytes) return { blob, mime: attempt.type };
  }

  if (!anyCodecWorked) {
    throwIfAborted(signal);
    const png = await encodeCanvas(canvas, 'image/png');
    if (png && png.size > 0 && png.size <= maxBytes) return { blob: png, mime: 'image/png' };
    if (!png || png.size === 0) {
      // No encoder produced anything at all. Reporting that as 'too-large' would
      // tell the reporter to make the page smaller, which cannot possibly help.
      throw new ScreenshotError('failed', 'This browser produced no image from the capture.');
    }
  }

  throw new ScreenshotError('too-large', 'The capture stayed above the size limit at every quality.');
}

function bytesToBase64(bytes: Uint8Array): string {
  const encode = globalOf<(input: string) => string>('btoa');
  if (typeof encode !== 'function') {
    throw new ScreenshotError('failed', 'No base64 encoder available.');
  }
  // Chunked on purpose: spreading a multi-megabyte array into fromCharCode
  // overflows the argument stack and takes the tab with it.
  let binary = '';
  for (let offset = 0; offset < bytes.length; offset += BASE64_CHUNK) {
    binary += String.fromCharCode(...bytes.subarray(offset, offset + BASE64_CHUNK));
  }
  return encode(binary);
}

async function blobToBase64(blob: Blob, signal?: AbortSignal): Promise<string> {
  if (typeof blob.arrayBuffer === 'function') {
    const buffer = await blob.arrayBuffer();
    throwIfAborted(signal);
    return bytesToBase64(new Uint8Array(buffer));
  }
  const Reader = globalOf<new () => FileReader>('FileReader');
  if (typeof Reader !== 'function') {
    throw new ScreenshotError('failed', 'No way to read the encoded image.');
  }
  const dataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new Reader();
    reader.onload = () => resolve(String(reader.result ?? ''));
    reader.onerror = () => reject(new ScreenshotError('failed', 'Could not read the encoded image.'));
    reader.readAsDataURL(blob);
  });
  throwIfAborted(signal);
  // The contract is base64 only; the server would just have to strip this header.
  return dataUrl.slice(dataUrl.indexOf(',') + 1);
}

function objectUrlFor(blob: Blob): string {
  try {
    if (typeof URL === 'undefined' || typeof URL.createObjectURL !== 'function') return '';
    return URL.createObjectURL(blob);
  } catch {
    return '';
  }
}

/**
 * Asks the reporter to share this tab, takes exactly one frame, downscales it
 * and returns it ready for FeedbackScreenshot. Rejects with a ScreenshotError
 * whose `reason` is what the dialog should say out loud.
 */
export async function captureViewportScreenshot(options?: {
  /** Cap on the frame's LONG edge, not specifically its width. Defaults to 1600. */
  maxEdge?: number;
  maxBytes?: number;
  signal?: AbortSignal;
}): Promise<CapturedScreenshot> {
  const maxEdge = Math.max(1, Math.round(options?.maxEdge ?? DEFAULT_MAX_EDGE));
  const maxBytes = Math.max(
    1,
    Math.min(
      FEEDBACK_SCREENSHOT_MAX_BYTES,
      Math.round(options?.maxBytes ?? DEFAULT_MAX_BYTES),
    ),
  );
  const signal = options?.signal;

  throwIfAborted(signal);
  if (!screenshotCaptureSupported()) {
    throw new ScreenshotError('unsupported', 'This browser cannot capture the current tab.');
  }

  let stream: MediaStream;
  try {
    stream = await navigator.mediaDevices.getDisplayMedia(
      CURRENT_TAB_REQUEST as unknown as DisplayMediaStreamOptions,
    );
  } catch (err) {
    throw new ScreenshotError(pickerFailure(err), 'The tab capture was not started.');
  }

  let frame: FrameSource | null = null;
  let resized: ImageBitmap | null = null;
  try {
    throwIfAborted(signal);
    const track = stream.getVideoTracks()[0] as GrabbableTrack | undefined;
    if (!track) throw new ScreenshotError('failed', 'The capture returned no video track.');

    if (!isCurrentTabSurface(track)) {
      // Stop here rather than leaning on the finally below: nothing after this
      // line is allowed to touch the stream, not even to measure it.
      stopStream(stream);
      throw new ScreenshotError('wrong-surface', 'Only a capture of this tab can be attached.');
    }

    frame = (await grabViaImageCapture(track)) ?? (await grabViaVideoElement(stream, signal));
    throwIfAborted(signal);

    const scale = Math.min(1, maxEdge / Math.max(frame.width, frame.height));
    const width = Math.max(1, Math.round(frame.width * scale));
    const height = Math.max(1, Math.round(frame.height * scale));

    resized = scale < 1 ? await resizeBitmap(frame.source, width, height) : null;
    throwIfAborted(signal);

    const canvas = createCanvas(width, height);
    if (!canvas) throw new ScreenshotError('failed', 'No canvas available to encode the capture.');
    const context = (canvas as HTMLCanvasElement).getContext('2d') as CanvasRenderingContext2D | null;
    if (!context) throw new ScreenshotError('failed', 'No 2d context available to encode the capture.');
    context.drawImage(resized ?? frame.source, 0, 0, width, height);
    // The outer finally covers the exits between the resize and here (an
    // abort, no canvas, no 2d context), which used to leak the bitmap.
    resized?.close?.();
    resized = null;

    const { blob, mime } = await encodeUnderCap(canvas, maxBytes, signal);
    const data = await blobToBase64(blob, signal);

    return { data, mime, width, height, bytes: blob.size, previewUrl: objectUrlFor(blob) };
  } catch (err) {
    throw err instanceof ScreenshotError
      ? err
      : new ScreenshotError('failed', err instanceof Error ? err.message : 'Screenshot capture failed.');
  } finally {
    resized?.close?.();
    frame?.release();
    stopStream(stream);
  }
}

/** Releases the thumbnail's object URL. Safe to call twice, or with null. */
export function revokeScreenshot(shot: CapturedScreenshot | null | undefined): void {
  const url = shot?.previewUrl;
  if (!url || !url.startsWith('blob:')) return;
  try {
    if (typeof URL !== 'undefined' && typeof URL.revokeObjectURL === 'function') URL.revokeObjectURL(url);
  } catch {
    /* ignore */
  }
}
