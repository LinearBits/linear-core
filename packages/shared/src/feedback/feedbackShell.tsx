import { useEffect, type MutableRefObject, type ReactNode, type RefObject } from 'react';
import { createPortal } from 'react-dom';
import { Camera, ChevronRight, Loader2, RefreshCw, TriangleAlert, X } from 'lucide-react';
import { useFocusTrap } from '../ui/useFocusTrap';
import type { ScreenshotAttachment } from './useScreenshotAttachment';
import { feedbackTargetLabel } from './feedbackTarget';
import type { FeedbackTarget } from './types';

/**
 * The chrome and the field types both feedback dialogs are built from.
 *
 * The reporter form and the operator form ask different questions, but they are
 * the same object: a modal over the page you were standing on, with the same
 * scrim, the same capture behaviour, the same page-context disclosure and the
 * same escape hatches. Those parts live here so that fixing one — the scrim
 * that must not close mid-capture, the counter that must stay mounted to stay
 * announced — fixes both.
 */

/* ------------------------------------------------------------------ shell */

export interface FeedbackPanelProps {
  open: boolean;
  onClose: () => void;
  /**
   * Mutable rather than RefObject so the same ref can be both handed to JSX
   * `ref=` and read by the focus/scroll hooks — React 18's RefObject is not
   * assignable to `ref` once its type parameter admits null.
   */
  panelRef: MutableRefObject<HTMLDivElement | null>;
  titleId: string;
  title: string;
  /** One line under the title. Truncated to a single line by the stylesheet. */
  subtitle?: string;
  /** Small square glyph at the leading edge. */
  mark: ReactNode;
  /** True while a screen capture is in flight — the panel steps out of frame. */
  capturing: boolean;
  /** Distinguishes the reporter dialog from the operator one, for styling. */
  variant?: 'reporter' | 'operator';
  /** Right-aligned strip in the header, before the close button. */
  headerAside?: ReactNode;
  closeLabel: string;
  onKeyDown?: (event: React.KeyboardEvent) => void;
  children: ReactNode;
}

export function FeedbackPanel({
  open,
  onClose,
  panelRef,
  titleId,
  title,
  subtitle,
  mark,
  capturing,
  variant = 'reporter',
  headerAside,
  closeLabel,
  onKeyDown,
  children,
}: FeedbackPanelProps) {
  // One trap for the whole dialog: splitting it per view would run the restore
  // cleanup mid-flow and throw focus back to the launcher behind the modal.
  useFocusTrap(open, panelRef, {
    onEscape: onClose,
    initialFocusSelector: '[data-feedback-initial-focus]',
  });

  if (!open || typeof document === 'undefined') return null;

  return createPortal(
    <div
      className="lb-fb lb-fb-scrim"
      data-capturing={capturing ? 'true' : undefined}
      // Invisible, but still a shield: swallowing the click is the whole reason
      // it stays in the tree, and closing mid-grab would strand the capture.
      onPointerDown={capturing ? undefined : onClose}
      data-testid="feedback-dialog"
    >
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className="lb-fb-panel"
        data-variant={variant}
        onPointerDown={(event) => event.stopPropagation()}
        {...(onKeyDown ? { onKeyDown } : {})}
      >
        <header className="lb-fb-header">
          <span className="lb-fb-header__mark" aria-hidden="true">
            {mark}
          </span>
          <div className="lb-fb-header__identity">
            <h2 id={titleId}>{title}</h2>
            {subtitle ? <p>{subtitle}</p> : null}
          </div>
          {headerAside}
          <button type="button" className="lb-fb-close" aria-label={closeLabel} onClick={onClose}>
            <X size={14} aria-hidden="true" />
          </button>
        </header>
        {children}
      </div>
    </div>,
    document.body,
  );
}

/* ----------------------------------------------------------------- fields */

export interface SegmentOption<T extends string> {
  value: T;
  label: string;
  /** Drives the selected colour via `[data-tone]`. */
  tone?: string;
  title?: string;
}

/**
 * A row of mutually exclusive buttons. `aria-pressed` rather than a radiogroup:
 * every one of these is optional and re-clickable to clear (when `clearable`),
 * which is not a thing a radio group can express.
 */
export function Segment<T extends string>({
  label,
  labelId,
  value,
  options,
  onChange,
  clearable = true,
  disabled = false,
  stacked = false,
}: {
  label: string;
  labelId: string;
  value: T | '';
  options: readonly SegmentOption<T>[];
  onChange: (next: T | '') => void;
  clearable?: boolean;
  disabled?: boolean;
  /**
   * Puts the label on its own line. The inline column is sized for one-word
   * labels (Priority, Severity, Area); a full question wraps to three cramped
   * lines beside the control it is asking about.
   */
  stacked?: boolean;
}) {
  return (
    <div className="lb-fb-field" data-stacked={stacked ? 'true' : undefined}>
      <span className="lb-fb-label" id={labelId}>
        {label}
      </span>
      <div className="lb-fb-segment" role="group" aria-labelledby={labelId}>
        {options.map((option) => (
          <button
            key={option.value}
            type="button"
            disabled={disabled}
            {...(option.tone ? { 'data-tone': option.tone } : {})}
            {...(option.title ? { title: option.title } : {})}
            aria-pressed={value === option.value}
            onClick={() => onChange(clearable && value === option.value ? '' : option.value)}
          >
            {option.label}
          </button>
        ))}
      </div>
    </div>
  );
}

/**
 * The message budget. Always mounted, never unmounted below the threshold: a
 * live region inserted already populated announces nothing, so hiding it by
 * unmounting left an over-limit paste silent to a screen reader. It is only
 * hidden from sight.
 */
export function CharCounter({
  id,
  length,
  max,
  visibleAt,
}: {
  id: string;
  length: number;
  max: number;
  visibleAt: number;
}) {
  const over = length > max;
  return (
    <span
      className="lb-fb-counter"
      id={id}
      data-over={over}
      data-quiet={over || length >= visibleAt ? undefined : 'true'}
      aria-live="polite"
    >
      {over ? `${length - max} over the limit` : `${length} / ${max}`}
    </span>
  );
}

export function ErrorNote({ children }: { children: ReactNode }) {
  return (
    <p className="lb-fb-error" role="alert">
      <TriangleAlert size={15} aria-hidden="true" className="lb-fb-error__icon" />
      {children}
    </p>
  );
}

/**
 * What the report is about, when it was raised from that thing's own control.
 * Removable: someone who clicked "Was this helpful?" under a lesson and then
 * writes about billing should not have their words filed against the lesson.
 */
export function TargetChip({ target, onRemove }: { target: FeedbackTarget; onRemove: () => void }) {
  const label = feedbackTargetLabel(target);
  return (
    <p className="lb-fb-target" data-target-type={target.type}>
      <span className="lb-fb-target__type">About</span>
      <span className="lb-fb-target__label" title={label}>
        {label}
      </span>
      <button
        type="button"
        className="lb-fb-target__remove"
        aria-label={`Not about ${label} — remove`}
        title="Not about this — remove"
        onClick={onRemove}
      >
        <X size={12} aria-hidden="true" />
      </button>
    </p>
  );
}

/**
 * The screen-capture opt-in, its preview, and every failure it can produce.
 *
 * Rendered by both dialogs from one {@link ScreenshotAttachment}. The copy is
 * written for whoever is attaching — an operator filing a task is capturing
 * their own screen for the same reason a reporter is.
 */
export function ScreenshotField({ capture }: { capture: ScreenshotAttachment }) {
  const { shot, capturing, error } = capture;
  if (!capture.supported) return null;

  return (
    <div className="lb-fb-attach__row">
      <label className="lb-fb-check">
        <input
          type="checkbox"
          data-feedback-screenshot
          checked={Boolean(shot)}
          // Not `disabled` while capturing: the browser blurs a control the
          // moment it is disabled, and this one is the reporter's place in the
          // form. The handler guards instead.
          onChange={(event) => {
            if (capturing) return;
            capture.toggle(event.target.checked);
          }}
        />
        <span>
          <Camera size={13} aria-hidden="true" className="lb-fb-check__icon" />
          Attach a screenshot of this page
        </span>
      </label>
      {/* Said before the grab, not during it. The dialog goes invisible for the
          capture, so anything rendered while `capturing` is true is rendered
          into an element at opacity 0 — including the one instruction that
          stops someone sharing their whole desktop and being refused. */}
      {!shot && !capturing ? (
        <p className="lb-fb-muted lb-fb-muted--tight">
          Your browser will ask which surface to share — choose this tab. We never attach anything
          else.
        </p>
      ) : null}
      {capturing ? (
        <p className="lb-fb-muted lb-fb-muted--tight" role="status">
          <Loader2 size={13} className="lb-fb-spin" aria-hidden="true" /> Capturing…
        </p>
      ) : shot ? (
        <div className="lb-fb-shot">
          {/* createObjectURL can be unavailable or blocked; an empty src
              re-requests the current document, so the preview is dropped rather
              than rendered as a broken image. The capture is still attached. */}
          {shot.previewUrl ? (
            <button
              type="button"
              className="lb-fb-shot__frame"
              title="Open this screenshot full size"
              onClick={() => window.open(shot.previewUrl, '_blank', 'noopener,noreferrer')}
            >
              <img
                className="lb-fb-shot__thumb"
                src={shot.previewUrl}
                alt={`Screenshot of this page, ${shot.width} by ${shot.height} pixels`}
              />
            </button>
          ) : null}
          <div className="lb-fb-shot__row">
            <span className="lb-fb-shot__meta">
              {shot.width}×{shot.height} · {Math.max(1, Math.round(shot.bytes / 1024))} KB · check
              it before you send
            </span>
            <button type="button" className="lb-fb-link" onClick={() => capture.capture()}>
              <RefreshCw size={12} aria-hidden="true" /> Retake
            </button>
          </div>
        </div>
      ) : null}
      {error ? (
        <p className="lb-fb-muted lb-fb-muted--tight lb-fb-muted--warn" role="alert">
          {error}
        </p>
      ) : null}
    </div>
  );
}

/**
 * The page-context disclosure: what we would attach, and the switch that stops
 * us. Collapsed by default — it is an answer to a question most people never
 * ask, and expanding it by default would push the actual form below the fold.
 */
export function ContextDisclosure({
  lines,
  open,
  onToggle,
  included,
  onIncludedChange,
}: {
  lines: readonly string[];
  open: boolean;
  onToggle: () => void;
  included: boolean;
  onIncludedChange: (next: boolean) => void;
}) {
  return (
    <div className="lb-fb-attach__row lb-fb-context">
      <button type="button" className="lb-fb-context__head" aria-expanded={open} onClick={onToggle}>
        <ChevronRight size={13} className="lb-fb-context__chevron" aria-hidden="true" />
        <span className="lb-fb-context__summary">
          {included
            ? `Attaching ${lines.length} page details`
            : 'Page details will not be attached'}
        </span>
      </button>
      {open ? (
        <>
          <div className="lb-fb-context__detail">
            {lines.map((line) => (
              <span key={line}>{line}</span>
            ))}
          </div>
          <label className="lb-fb-context__toggle lb-fb-check">
            <input
              type="checkbox"
              checked={included}
              onChange={(event) => onIncludedChange(event.target.checked)}
            />
            <span>Attach these details — they make the report far easier to act on</span>
          </label>
        </>
      ) : null}
    </div>
  );
}

/**
 * Scrolls a freshly-rendered error banner into view. A failed send whose reason
 * sits below the fold on a scrolled form reads as a dead button.
 */
export function useErrorVisible(error: string, panelRef: RefObject<HTMLElement | null>): void {
  useEffect(() => {
    if (!error) return;
    panelRef.current?.querySelector('.lb-fb-error')?.scrollIntoView({ block: 'nearest' });
  }, [error, panelRef]);
}

/**
 * Moves focus onto a view's primary action after the body swaps. Without it,
 * focus falls to <body> when the previous view unmounts and the first Tab does
 * nothing visible.
 */
export function useViewFocus(
  active: boolean,
  selector: string,
  panelRef: RefObject<HTMLElement | null>,
): void {
  useEffect(() => {
    if (!active) return;
    panelRef.current?.querySelector<HTMLElement>(selector)?.focus({ preventScroll: true });
  }, [active, selector, panelRef]);
}
