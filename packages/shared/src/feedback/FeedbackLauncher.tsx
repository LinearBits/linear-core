import {
  lazy,
  Suspense,
  useCallback,
  useEffect,
  useMemo,
  useState,
  type ComponentType,
} from 'react';
import { ClipboardList, MessageSquarePlus } from 'lucide-react';
import { onOpenFeedback, type OpenFeedbackOptions } from './feedbackBus';
import { normalizeFeedbackTarget } from './feedbackTarget';
import { capturePageContext, installFeedbackErrorCapture } from './pageContext';
import type { FeedbackApp, FeedbackKind, FeedbackPageContext, FeedbackTarget } from './types';
import type { FeedbackDialogProps } from './FeedbackDialog';
import type { OperatorReportDialogProps } from './OperatorReportDialog';
import './feedbackLauncher.css';

// The dialogs, their screenshot capture and their stylesheet are most of this
// widget's weight and are rarely opened: load them on first intent, not with
// the trigger that every page mounts.
const loadFeedbackDialog = () => import('./FeedbackDialog');
const loadOperatorReportDialog = () => import('./OperatorReportDialog');

/**
 * Stand-in when a dialog chunk fails to load (offline, or a deploy replaced the
 * hashed chunk mid-session). A rejected lazy() import throws during render, and
 * with only a Suspense above it that took the host's whole tree down to its
 * error boundary — from a feedback button. Closing quietly is the honest
 * fallback; the next page load fetches the current chunk.
 */
function DialogUnavailable({ open, onClose }: { open: boolean; onClose: () => void }) {
  useEffect(() => {
    if (open) onClose();
  }, [open, onClose]);
  return null;
}

const FeedbackDialog = lazy<ComponentType<FeedbackDialogProps>>(() =>
  loadFeedbackDialog().then(
    (m) => ({ default: m.FeedbackDialog }),
    () => ({ default: DialogUnavailable }),
  ),
);
const OperatorReportDialog = lazy<ComponentType<OperatorReportDialogProps>>(() =>
  loadOperatorReportDialog().then(
    (m) => ({ default: m.OperatorReportDialog }),
    () => ({ default: DialogUnavailable }),
  ),
);

export interface FeedbackLauncherProps {
  /** Which surface is reporting. Drives the `app` column and admin filters. */
  app: FeedbackApp;
  /**
   * Logical route for the current view. Pass the host router's route id — the
   * URL alone cannot distinguish, say, a studio mode from a lesson.
   */
  route?: string;
  /** Build identifier, surfaced to triage (e.g. import.meta.env.VITE_BUILD_ID). */
  appVersion?: string;
  /** Signed-in reporter's address — replaces the email + consent fields with an identity line. */
  accountEmail?: string;
  /** Signed-in reporter's display name, shown beside the address on that line. */
  accountName?: string;
  /** App-specific facts merged into the diagnostics envelope. */
  extraContext?: Record<string, unknown>;
  /** Viewport edge. Defaults to bottom-right. */
  placement?: 'middle-right' | 'bottom-right' | 'bottom-left';
  /**
   * Hides the floating button while keeping the dialog reachable through
   * openFeedbackDialog() — for surfaces (a full-screen canvas, a game) where a
   * persistent pill would be in the way.
   */
  triggerHidden?: boolean;
  /**
   * Keeps the trigger a round icon that never reveals its label. The default
   * trigger already rests as that icon and opens the label on hover or keyboard
   * focus; pass this where even that reveal would cover the content. The
   * accessible name and the tooltip still read the trigger label.
   */
  compact?: boolean;
  label?: string;
  /**
   * Swaps the reporter form for the operator "Report a task" form.
   *
   * This is a UI affordance, not an access decision. Every privileged field the
   * operator form sends — priority, status, assignment, the internal flag — is
   * dropped server-side unless the session can already manage feedback, so a
   * host that passes this wrongly gets an ordinary feedback row rather than an
   * escalation. Hosts should still gate it on the same predicate the server
   * uses (`profileCanAccessModule(profile, 'feedback')`) so that nobody is
   * shown a form whose answers would be silently discarded.
   */
  operator?: boolean;
  /** Operator form only: builds the triage-console deep link shown after filing. */
  inboxUrl?: (id: string) => string;
  /** Operator form only: fires once per filed task, for a host inbox to refresh. */
  onFiled?: (filed: { id: string; reference: string }) => void;
}

/**
 * Mounts the feedback entry point: a floating trigger, the dialog, and the
 * global open channel. One per app, high in the tree.
 *
 * The page context is snapshotted when the dialog opens rather than when it
 * sends, so a reporter who navigates behind the modal still reports the page
 * they were complaining about.
 */
export function FeedbackLauncher({
  app,
  route,
  appVersion,
  accountEmail,
  accountName,
  extraContext,
  placement = 'bottom-right',
  triggerHidden = false,
  compact = false,
  operator = false,
  inboxUrl,
  onFiled,
  label,
}: FeedbackLauncherProps) {
  // An operator pressing a button marked "Feedback" and getting a triage form
  // is a small lie every single time; the trigger has to say which form it is.
  const triggerLabel = label ?? (operator ? 'Report a task' : 'Feedback');
  const [open, setOpen] = useState(false);
  const [context, setContext] = useState<FeedbackPageContext | null>(null);
  const [seed, setSeed] = useState<{
    kind?: FeedbackKind;
    message?: string;
    target?: FeedbackTarget;
  }>({});

  // Start recording client errors as soon as the app mounts, not when the dialog
  // opens — by then the error that prompted the report has already happened.
  useEffect(() => installFeedbackErrorCapture(), []);

  const openWith = useCallback(
    (options: OpenFeedbackOptions = {}) => {
      setContext(
        capturePageContext({
          app,
          ...(route === undefined ? {} : { route }),
          ...(appVersion === undefined ? {} : { appVersion }),
          extra: { ...extraContext, ...options.extra },
        }),
      );
      const target = normalizeFeedbackTarget(options.target);
      setSeed({
        ...(options.kind ? { kind: options.kind } : {}),
        ...(options.message ? { message: options.message } : {}),
        ...(target ? { target } : {}),
      });
      setOpen(true);
    },
    [app, route, appVersion, extraContext],
  );

  useEffect(() => onOpenFeedback(openWith), [openWith]);

  const close = useCallback(() => setOpen(false), []);

  const prefetch = useCallback(() => {
    void (operator ? loadOperatorReportDialog() : loadFeedbackDialog()).catch(() => {});
  }, [operator]);

  const trigger = useMemo(
    () =>
      triggerHidden ? null : (
        <button
          type="button"
          className="lb-fb lb-fb-launcher"
          data-placement={placement}
          data-compact={compact ? 'true' : undefined}
          data-operator={operator ? 'true' : undefined}
          aria-haspopup="dialog"
          aria-expanded={open}
          aria-label={triggerLabel}
          title={
            operator
              ? 'Report a task — file it with its triage state already set'
              : 'Send feedback — report a bug or share an idea'
          }
          onPointerEnter={prefetch}
          onFocus={prefetch}
          onClick={() => openWith()}
        >
          <span className="lb-fb-launcher__icon" aria-hidden="true">
            {operator ? <ClipboardList size={16} /> : <MessageSquarePlus size={16} />}
          </span>
          {compact ? null : (
            <span className="lb-fb-launcher__label">
              <span>{triggerLabel}</span>
            </span>
          )}
        </button>
      ),
    [compact, operator, open, openWith, placement, prefetch, triggerHidden, triggerLabel],
  );

  return (
    <>
      {trigger}
      {context ? (
        <Suspense fallback={null}>
          {operator ? (
            <OperatorReportDialog
              open={open}
              onClose={close}
              context={context}
              {...(seed.kind ? { initialKind: seed.kind } : {})}
              {...(seed.message ? { initialMessage: seed.message } : {})}
              {...(seed.target ? { initialTarget: seed.target } : {})}
              {...(accountEmail ? { accountEmail } : {})}
              {...(accountName ? { accountName } : {})}
              {...(inboxUrl ? { inboxUrl } : {})}
              {...(onFiled ? { onFiled } : {})}
            />
          ) : (
            <FeedbackDialog
              open={open}
              onClose={close}
              context={context}
              {...(seed.kind ? { initialKind: seed.kind } : {})}
              {...(seed.message ? { initialMessage: seed.message } : {})}
              {...(seed.target ? { initialTarget: seed.target } : {})}
              {...(accountEmail ? { accountEmail } : {})}
              {...(accountName ? { accountName } : {})}
            />
          )}
        </Suspense>
      ) : null}
    </>
  );
}
