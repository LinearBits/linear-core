import { useCallback, useEffect, useMemo, useRef, useState, type RefObject } from 'react';
import {
  captureViewportScreenshot,
  revokeScreenshot,
  screenshotCaptureSupported,
  ScreenshotError,
  type CapturedScreenshot,
} from './screenshot';

/**
 * The screen-capture half of a feedback dialog, extracted so the reporter form
 * and the operator form share one lifecycle rather than two that drift.
 *
 * Everything here exists because a capture is not a value — it is a live object
 * URL, a browser permission prompt, and a sharing indicator on someone's
 * screen. All three outlive the React state that started them, so the hook owns
 * the abort controller and the revoke, and the component owns nothing.
 */

/**
 * Capture failures the reporter can do something about. Every branch says what
 * happened AND what to do next — "screenshot failed" alone just strands them.
 */
const SCREENSHOT_ERRORS: Record<string, string> = {
  denied: 'No screenshot taken. You can send the report without one.',
  // The guard also trips on a browser that never reports which surface was
  // shared, so the copy has to work for "you picked the wrong thing" and for
  // "your browser cannot tell us" alike.
  'wrong-surface':
    'We only attach this tab — pick it in your browser’s prompt. If it keeps failing, send the report without one.',
  'too-large': 'This page is too heavy to capture. Send the report without a screenshot.',
  unsupported: 'This browser cannot capture the page.',
  failed: 'Could not capture the page. Try again, or send the report without one.',
};

/** Two frames is the cheapest reliable "the browser has actually painted this". */
function nextPaint(): Promise<void> {
  if (typeof requestAnimationFrame === 'undefined') return Promise.resolve();
  return new Promise((resolve) => {
    requestAnimationFrame(() => requestAnimationFrame(() => resolve()));
  });
}

export interface ScreenshotAttachment {
  /** True when the browser can capture at all. Resolved once per mount. */
  supported: boolean;
  shot: CapturedScreenshot | null;
  capturing: boolean;
  error: string;
  /** Takes (or retakes) a capture. */
  capture: () => void;
  /** Checkbox handler: true captures, false discards. */
  toggle: (wanted: boolean) => void;
  /** Drops the capture and any error — used when a form is reset for reuse. */
  reset: () => void;
}

/**
 * @param open     whether the host dialog is on screen. Closing is not
 *                 unmounting — the launcher keeps the dialog mounted between
 *                 openings — so the close transition is where a capture in
 *                 flight must be abandoned and its frame released.
 * @param panelRef the dialog panel, used to put focus back after a capture.
 */
export function useScreenshotAttachment(
  open: boolean,
  panelRef: RefObject<HTMLElement | null>,
): ScreenshotAttachment {
  const [shot, setShot] = useState<CapturedScreenshot | null>(null);
  const [capturing, setCapturing] = useState(false);
  const [error, setError] = useState('');

  // Resolved once: probing the capability on every render would run a feature
  // detection inside a hot path for an answer that cannot change mid-session.
  const supported = useMemo(() => screenshotCaptureSupported(), []);

  // The object URL behind the thumbnail outlives React state during a retake, so
  // the ref — not the state variable — is what the unmount cleanup can trust.
  const shotRef = useRef<CapturedScreenshot | null>(null);
  // A capture in flight when the widget goes away would otherwise resolve into a
  // ref nobody reads again, stranding both its object URL and — until the
  // module's own cleanup runs — the screen-share indicator.
  const captureRef = useRef<AbortController | null>(null);

  const release = useCallback(() => {
    revokeScreenshot(shotRef.current);
    shotRef.current = null;
    setShot(null);
  }, []);

  const abort = useCallback(() => {
    captureRef.current?.abort();
    captureRef.current = null;
  }, []);

  useEffect(
    () => () => {
      abort();
      release();
    },
    [abort, release],
  );

  // Dismissing the dialog mid-capture would otherwise leave the grab running and
  // the browser's sharing indicator lit over an app the reporter thinks they
  // left. The frame is released here rather than left for the next opening
  // (which discards it anyway): a decoded picture of somebody's screen, and a
  // live object URL for it, should not sit in memory for a dialog they have
  // already dismissed.
  useEffect(() => {
    if (open) return;
    abort();
    release();
    setCapturing(false);
    setError('');
  }, [open, abort, release]);

  /**
   * Takes the capture with the dialog hidden — a screenshot of the feedback form
   * covering the bug is the single most useless attachment we could store.
   * getDisplayMedia needs the click's transient activation, which survives the
   * two frames we wait for the hide to paint.
   */
  const capture = useCallback(() => {
    abort();
    const controller = new AbortController();
    captureRef.current = controller;
    setError('');
    setCapturing(true);
    void (async () => {
      await nextPaint();
      try {
        const next = await captureViewportScreenshot({ signal: controller.signal });
        if (controller.signal.aborted) {
          // Closed, reopened, or retaken while this one was still in the picker.
          // The frame is real but nothing will ever render it.
          revokeScreenshot(next);
          return;
        }
        revokeScreenshot(shotRef.current);
        shotRef.current = next;
        setShot(next);
      } catch (err) {
        if (controller.signal.aborted) return;
        const reason = err instanceof ScreenshotError ? err.reason : 'failed';
        setError(SCREENSHOT_ERRORS[reason] ?? SCREENSHOT_ERRORS.failed!);
        // Deliberately NOT releasing the existing capture. A failed Retake — the
        // reporter dismissed the picker on the second go — used to throw away
        // the good screenshot they already had and then tell them "no
        // screenshot taken", which was only true because of this line.
      } finally {
        if (captureRef.current === controller) {
          captureRef.current = null;
          setCapturing(false);
        }
      }
    })();
  }, [abort]);

  const toggle = useCallback(
    (wanted: boolean) => {
      if (!wanted) {
        setError('');
        abort();
        release();
        return;
      }
      capture();
    },
    [abort, capture, release],
  );

  const reset = useCallback(() => {
    abort();
    release();
    setError('');
    setCapturing(false);
  }, [abort, release]);

  // A capture unmounts or disables whatever the reporter pressed to start it, so
  // the browser drops focus to <body>; the next Tab then hits the trap's
  // out-of-panel guard and silently relocates them to the Close button. Put
  // focus back on the control they used.
  useEffect(() => {
    if (capturing) return;
    const panel = panelRef.current;
    if (!panel || panel.contains(document.activeElement)) return;
    panel.querySelector<HTMLElement>('[data-feedback-screenshot]')?.focus({ preventScroll: true });
  }, [capturing, panelRef]);

  return { supported, shot, capturing, error, capture, toggle, reset };
}
