import type { FeedbackKind, FeedbackTarget } from './types';

/**
 * Module-level channel so any surface — a menu item, an error boundary, a
 * keyboard shortcut — can raise the feedback dialog without the launcher having
 * to be threaded through React context in five separate apps.
 */

export interface OpenFeedbackOptions {
  /** Preselect a kind, e.g. an error boundary opening it as a bug report. */
  kind?: FeedbackKind;
  /** Seed the message, e.g. with the error the boundary caught. */
  message?: string;
  /** Extra app-specific facts merged into the diagnostics envelope. */
  extra?: Record<string, unknown>;
  /**
   * The one thing this feedback is about (a problem, a lesson, an article). The
   * dialog shows it as a removable chip; a malformed target is dropped.
   */
  target?: FeedbackTarget;
}

type Listener = (options: OpenFeedbackOptions) => void;
type AvailabilityListener = (available: boolean) => void;

const listeners = new Set<Listener>();
const availabilityListeners = new Set<AvailabilityListener>();
let announced = false;

function announceAvailability(): void {
  const available = listeners.size > 0;
  if (available === announced) return;
  announced = available;
  for (const listener of availabilityListeners) listener(available);
}

/** Subscribes the mounted launcher. Returns an unsubscribe function. */
export function onOpenFeedback(listener: Listener): () => void {
  listeners.add(listener);
  announceAvailability();
  return () => {
    if (listeners.delete(listener)) announceAvailability();
  };
}

/**
 * Whether a call to {@link openFeedbackDialog} would actually reach a dialog.
 *
 * The listener count is the honest signal, not a weaker stand-in for the flag:
 * the ONLY subscriber is `FeedbackLauncher`, which is only rendered by
 * `FeedbackHost`, which the app mounts only inside
 * `<FeatureGate flags={['feedback']}>`. So a listener exists exactly when the
 * `feedback` flag is on AND the surface actually hosts the dialog — an operator
 * flipping the flag off unmounts the gate's subtree and drops the listener,
 * and routes that deliberately omit the host (admin) read as unavailable too,
 * which is the truth for a button that would otherwise do nothing there.
 *
 * Prefer gating on the flag directly. Read this where a flag read is not safe
 * or not possible: `ErrorBoundary`, a class component that renders precisely
 * when the tree below it has failed, and `FeedbackPrompt`, which lives in this
 * package and has no flag API — shell hosts still wrap it in the flag gate;
 * layers that cannot import the shell (`src/modules`) rely on this signal.
 *
 * Pair it with {@link subscribeFeedbackAvailability}: the host is `lazy()`, so
 * the listener registers ticks after a caller's first render and a one-shot
 * read taken at render time would be stale at exactly the wrong moment.
 */
export function isFeedbackAvailable(): boolean {
  return listeners.size > 0;
}

/**
 * Notifies when {@link isFeedbackAvailable} flips, so a non-hook caller can
 * re-render instead of trusting a value it read too early. Fires on change
 * only; call `isFeedbackAvailable()` for the current value when subscribing.
 * Returns an unsubscribe function.
 */
export function subscribeFeedbackAvailability(listener: AvailabilityListener): () => void {
  availabilityListeners.add(listener);
  return () => {
    availabilityListeners.delete(listener);
  };
}

/**
 * Requests the feedback dialog. A no-op when no launcher is mounted — callers
 * are UI affordances, not workflows, so a missing widget must not throw.
 *
 * That tolerance is NOT a substitute for gating the entry point: whether a
 * launcher exists is decided by the `feedback` flag, so every control that calls
 * this must sit behind the same flag (`FeatureGate flags={['feedback']}` /
 * `useFeatureGate()`), or an operator turning feedback off leaves a button that
 * silently does nothing. The one caller that cannot read the flag —
 * `ErrorBoundary`, a class component rendering over a failed subtree — uses
 * {@link isFeedbackAvailable} + {@link subscribeFeedbackAvailability} instead;
 * subscribing is what makes that safe despite the host being `lazy()`.
 */
export function openFeedbackDialog(options: OpenFeedbackOptions = {}): void {
  for (const listener of listeners) listener(options);
}

/** What a surface hears when a report it may be listing has just been filed. */
export interface FeedbackSubmitted {
  /** The reference the reporter was shown, e.g. `FB-7K2QMX`. */
  reference: string;
}

type SubmittedListener = (submitted: FeedbackSubmitted) => void;

const submittedListeners = new Set<SubmittedListener>();

/**
 * Subscribes to reports the feedback dialog has filed. A list of the
 * reporter's own requests refetches on it, so "New request" shows up without a
 * reload. Returns an unsubscribe function.
 */
export function onFeedbackSubmitted(listener: SubmittedListener): () => void {
  submittedListeners.add(listener);
  return () => {
    submittedListeners.delete(listener);
  };
}

/** Called by the dialog once the server has accepted a report. */
export function announceFeedbackSubmitted(submitted: FeedbackSubmitted): void {
  for (const listener of [...submittedListeners]) {
    try {
      listener(submitted);
    } catch {
      // A listener's failure must not reach the dialog that just sent.
    }
  }
}
