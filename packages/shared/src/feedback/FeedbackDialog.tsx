import {
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent as ReactKeyboardEvent,
} from 'react';
import {
  Bug,
  Camera,
  Check,
  Copy,
  HelpCircle,
  Heart,
  History,
  Lightbulb,
  Loader2,
  MessageSquarePlus,
  Receipt,
  Send,
  Sparkles,
  Star,
  TriangleAlert,
  type LucideIcon,
} from 'lucide-react';
import { writeClipboardText } from '../browser/clipboard';
import {
  feedbackScreenshotUrl,
  listMyFeedback,
  replyToMyFeedback,
  submitFeedback,
} from './feedbackApi';
import { announceFeedbackSubmitted } from './feedbackBus';
import { describePageContext } from './pageContext';
import { createDraftStore, sendModifierKey } from './feedbackDraft';
import { feedbackTargetKey, feedbackTargetLabel } from './feedbackTarget';
import { useScreenshotAttachment } from './useScreenshotAttachment';
import {
  CharCounter,
  ContextDisclosure,
  ErrorNote,
  FeedbackPanel,
  ScreenshotField,
  Segment,
  TargetChip,
  useErrorVisible,
  useViewFocus,
} from './feedbackShell';
import {
  FEEDBACK_SEVERITIES,
  feedbackKindLabel,
  feedbackSeverityLabel,
  feedbackStatusLabel,
  isFeedbackOpen,
  type FeedbackKind,
  type FeedbackPageContext,
  type FeedbackRecord,
  type FeedbackReply,
  type FeedbackSeverity,
  type FeedbackTarget,
} from './types';
import './feedbackLauncher.css';
import './feedback.css';

const MAX_MESSAGE = 8000;
/** Mirrors maxReplyLen in internal/feedback/replies.go — the server truncates
 * silently above it, so a smaller client cap would drop words for no reason. */
const MAX_REPLY = 8000;
const DRAFT_KEY = 'linear-pad:feedback-draft';

/** Below this the counter is noise; a reporter writing three lines does not need a budget. */
const COUNTER_VISIBLE_AT = Math.round(MAX_MESSAGE * 0.6);

type KindOption = {
  readonly id: FeedbackKind;
  readonly label: string;
  readonly icon: LucideIcon;
  readonly tone: string;
  readonly placeholder: string;
};

/**
 * The six kinds a person actually has in mind when they reach for a feedback
 * button. "Other" exists in the data model but is not offered here — asking
 * someone to self-classify into a nothing-bucket produces worse reports than
 * letting them pick the closest real one.
 */
const KIND_OPTIONS: readonly KindOption[] = [
  {
    id: 'bug',
    label: 'Bug',
    icon: Bug,
    tone: '#f87171',
    placeholder:
      'What did you do, what did you expect, and what happened instead?\n\nSteps help enormously — even rough ones.',
  },
  {
    id: 'idea',
    label: 'Idea',
    icon: Lightbulb,
    tone: '#fbbf24',
    placeholder: "What would you like to be able to do that you can't today?",
  },
  {
    id: 'improvement',
    label: 'Improvement',
    icon: Sparkles,
    tone: '#38bdf8',
    placeholder: 'What works, but works badly? Tell us where it slows you down.',
  },
  {
    id: 'praise',
    label: 'Praise',
    icon: Heart,
    tone: '#f472b6',
    placeholder: 'What clicked for you? Knowing what to keep is as useful as knowing what to fix.',
  },
  {
    id: 'question',
    label: 'Question',
    icon: HelpCircle,
    tone: '#a78bfa',
    placeholder: 'What are you trying to figure out?',
  },
  {
    // Money is waiting on this one, so it is routed at high priority and
    // labelled as a request, not an opinion.
    id: 'refund',
    label: 'Refund',
    icon: Receipt,
    tone: '#34d399',
    placeholder:
      'Which charge would you like refunded, and why? The date or the amount is enough to find it.',
  },
];

type Draft = {
  kind: FeedbackKind;
  severity: FeedbackSeverity | '';
  subject: string;
  message: string;
  rating: number;
  contactEmail: string;
  allowContact: boolean;
  /** Which target the words were written about (`type:id`, '' for none). */
  targetKey: string;
};

const EMPTY_DRAFT: Draft = {
  kind: 'bug',
  severity: '',
  subject: '',
  message: '',
  rating: 0,
  contactEmail: '',
  allowContact: false,
  targetKey: '',
};

/**
 * The words survive a close; the address and the consent flag never do. A draft
 * restored on a shared machine must not carry someone else's contact details.
 */
const draftStore = createDraftStore<Draft>(DRAFT_KEY, EMPTY_DRAFT, [
  'kind',
  'severity',
  'subject',
  'message',
  'targetKey',
]);

/**
 * The saved draft, but only when it was written about the same thing this
 * opening is about. Words about one lesson must not reappear under another
 * lesson's chip — or under no chip at all, filed as general feedback.
 */
function seedDraft(
  target: FeedbackTarget | undefined,
  initialKind: FeedbackKind | undefined,
  initialMessage: string | undefined,
): Draft {
  const targetKey = feedbackTargetKey(target);
  const stored = draftStore.read();
  const base =
    stored.targetKey === targetKey && (!initialKind || stored.kind === initialKind)
      ? stored
      : { ...EMPTY_DRAFT, targetKey };
  return {
    ...base,
    ...(initialKind ? { kind: initialKind } : {}),
    ...(initialMessage ? { message: initialMessage } : {}),
  };
}

type SendResult = Awaited<ReturnType<typeof submitFeedback>>;

/**
 * The report on its way to the server, shared across openings: each opening resets
 * its own sending state, and a reopened dialog must not send the same words again.
 * Keyed by account, so someone who signs in next starts clean.
 */
let sendInFlight: { account: string; request: Promise<SendResult> } | null = null;

/** Which half of their history a reporter is looking at. */
type HistoryScope = 'open' | 'closed' | 'all';

/**
 * `all` leads and is the default: someone opening their history has usually come
 * back to see what we did about a report, and the answer to that lives on a
 * closed one. Narrowing to the open half is the deliberate act, not the
 * starting position.
 */
const HISTORY_SCOPES: readonly { value: HistoryScope; label: string }[] = [
  { value: 'all', label: 'All' },
  { value: 'open', label: 'Open' },
  { value: 'closed', label: 'Closed' },
];

export interface FeedbackDialogProps {
  open: boolean;
  onClose: () => void;
  /** Snapshot of where the reporter is standing, taken when the dialog opened. */
  context: FeedbackPageContext;
  /** Preselected kind (e.g. an error boundary opening a bug report). */
  initialKind?: FeedbackKind;
  /** Prefilled message (e.g. the error a boundary caught). */
  initialMessage?: string;
  /** What the report is about, shown as a removable chip and sent as `target`. */
  initialTarget?: FeedbackTarget;
  /** Signed-in reporter's address — replaces the email field with an identity line. */
  accountEmail?: string;
  /** Signed-in reporter's display name, shown alongside the address. */
  accountName?: string;
}

export function FeedbackDialog({
  open,
  onClose,
  context,
  initialKind,
  initialMessage,
  initialTarget,
  accountEmail,
  accountName,
}: FeedbackDialogProps) {
  const titleId = useId();
  const messageId = useId();
  const panelRef = useRef<HTMLDivElement | null>(null);
  const messageRef = useRef<HTMLTextAreaElement>(null);

  // Read synchronously rather than in the open effect: the focus trap runs against
  // the FIRST committed DOM, so a kind restored one render later would leave
  // initial focus on a chip the reporter did not choose.
  const [draft, setDraft] = useState<Draft>(() =>
    seedDraft(initialTarget, initialKind, initialMessage),
  );
  const [target, setTarget] = useState<FeedbackTarget | null>(initialTarget ?? null);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');
  const [reference, setReference] = useState('');
  const [copied, setCopied] = useState(false);
  const [contextOpen, setContextOpen] = useState(false);
  const [includeContext, setIncludeContext] = useState(true);
  const [touched, setTouched] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [history, setHistory] = useState<FeedbackRecord[] | null>(null);
  const [historyError, setHistoryError] = useState('');
  const [scope, setScope] = useState<HistoryScope>('all');
  const [expandedId, setExpandedId] = useState('');

  const capture = useScreenshotAttachment(open, panelRef);

  // Only a signed-in reporter has a server-side history to show; anonymous
  // submissions are deliberately not linkable back to a visitor.
  const signedIn = Boolean(accountEmail);

  // A coalesced keystroke write must land while this dialog still owns it.
  useEffect(() => () => draftStore.flush(), []);

  // Reset per opening: a fresh dialog restores the saved words but never the
  // previous submission's success state, error, or capture.
  // Bumped on every open/close. The launcher keeps this dialog mounted, so a
  // send or history read that settles after a close (or a reopen) belongs to a
  // session the reporter already left and must not write into the new one.
  const sessionRef = useRef(0);
  const historyRequestRef = useRef(0);
  const sendingRef = useRef(false);
  const accountRef = useRef(accountEmail ?? '');
  accountRef.current = accountEmail ?? '';
  const finishSendRef = useRef<(res: SendResult) => void>(() => {});
  const copyTimerRef = useRef<number | null>(null);

  useEffect(
    () => () => {
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
      }
    },
    [],
  );

  useEffect(() => {
    historyRequestRef.current += 1;
    setHistory(null);
    setHistoryOpen(false);
    setHistoryError('');
    setExpandedId('');
  }, [accountEmail]);

  useEffect(() => {
    sessionRef.current += 1;
    historyRequestRef.current += 1;
    sendingRef.current = false;
    if (copyTimerRef.current !== null) {
      window.clearTimeout(copyTimerRef.current);
      copyTimerRef.current = null;
    }
    if (!open) return;
    setDraft(seedDraft(initialTarget, initialKind, initialMessage));
    setTarget(initialTarget ?? null);
    setSending(false);
    setError('');
    setReference('');
    setCopied(false);
    setContextOpen(false);
    setIncludeContext(true);
    setTouched(false);
    setHistoryOpen(false);
    setHistory(null);
    setHistoryError('');
    setScope('all');
    setExpandedId('');
    const inFlight = sendInFlight?.account === accountRef.current ? sendInFlight.request : null;
    if (inFlight) {
      // Show the outcome of the report sent before the last close.
      sendingRef.current = true;
      setSending(true);
      const session = sessionRef.current;
      void inFlight.then((res) => {
        if (sessionRef.current === session) finishSendRef.current(res);
      });
    }
  }, [open, initialKind, initialMessage, initialTarget]);

  const loadHistory = useCallback(async () => {
    const request = ++historyRequestRef.current;
    setHistoryError('');
    const res = await listMyFeedback();
    // A retry (or a close) superseded this read; its answer is stale.
    if (historyRequestRef.current !== request) return;
    if (!res.ok) {
      setHistoryError(
        res.status === 401
          ? 'Sign in to see your reports.'
          : res.error || 'Could not load your reports.',
      );
      setHistory([]);
      return;
    }
    setHistory(res.data.rows ?? []);
  }, []);

  // Loaded on demand, then cached for the life of the mount — the reporter is
  // here to write, not to wait on a list they may never open.
  const openHistory = useCallback(async () => {
    setHistoryOpen(true);
    if (history !== null) return;
    await loadHistory();
  }, [history, loadHistory]);

  const retryHistory = useCallback(async () => {
    setHistory(null);
    setHistoryError('');
    setHistoryOpen(true);
    await loadHistory();
  }, [loadHistory]);

  /**
   * Folds a posted reply into the loaded list rather than refetching it. The
   * thread is open under the reporter's cursor; replacing the whole list would
   * collapse it and scroll them back to the top to see their own sentence.
   */
  const appendReply = useCallback((id: string, reply: FeedbackReply) => {
    setHistory((prev) =>
      prev
        ? prev.map((row) => {
            if (row.id !== id) return row;
            const next: FeedbackRecord = {
              ...row,
              replies: [...(row.replies ?? []), reply],
              replyCount: (row.replyCount ?? row.replies?.length ?? 0) + 1,
              lastReplyRole: 'reporter',
            };
            // A follow-up on a closed ticket reopens it — the server moves it to
            // in_progress and clears resolved_at (ReopenForReporterReply).
            // Mirroring that is not cosmetic: without it the row keeps a
            // "Resolved" chip on a ticket the reporter just reopened, and stays
            // listed under the Closed filter it no longer belongs to.
            if (!isFeedbackOpen(next.status)) {
              next.status = 'in_progress';
              delete next.resolvedAt;
            }
            return next;
          })
        : prev,
    );
  }, []);

  useErrorVisible(error, panelRef);
  // Swapping the body (sent confirmation, report history) unmounts whatever had
  // focus. Move it to the new view's primary action.
  useViewFocus(historyOpen, '[data-feedback-history-back]', panelRef);
  useViewFocus(Boolean(reference) && !historyOpen, '[data-feedback-done]', panelRef);

  const activeKind = useMemo(
    () => KIND_OPTIONS.find((k) => k.id === draft.kind) ?? KIND_OPTIONS[0]!,
    [draft.kind],
  );
  const contextLines = useMemo(() => describePageContext(context), [context]);
  const trimmedLength = draft.message.trim().length;
  const tooLong = trimmedLength > MAX_MESSAGE;
  const refundMissingDetails =
    draft.kind === 'refund' && !draft.subject.trim() && !draft.message.trim();
  const canSend = !tooLong && !refundMissingDetails && !sending && !capture.capturing;

  const visibleHistory = useMemo(() => {
    if (!history) return history;
    if (scope === 'all') return history;
    const wantOpen = scope === 'open';
    return history.filter((row) => isFeedbackOpen(row.status) === wantOpen);
  }, [history, scope]);

  const update = useCallback((patch: Partial<Draft>) => {
    setDraft((prev) => {
      const next = { ...prev, ...patch };
      draftStore.write(next);
      return next;
    });
  }, []);

  const send = useCallback(async () => {
    if (!canSend) {
      setTouched(true);
      if (tooLong || refundMissingDetails) messageRef.current?.focus();
      return;
    }
    if (sendingRef.current || sendInFlight?.account === accountRef.current) return;
    sendingRef.current = true;
    const session = sessionRef.current;
    setSending(true);
    setError('');
    const shot = capture.shot;
    const request = submitFeedback({
      kind: draft.kind,
      severity: draft.kind === 'bug' ? draft.severity : '',
      subject: draft.subject.trim(),
      message: draft.message.trim(),
      contactEmail: draft.contactEmail.trim(),
      allowContact: draft.allowContact,
      app: context.app,
      route: context.route,
      path: context.path,
      pageTitle: context.pageTitle,
      appVersion: context.appVersion,
      ...(target ? { target } : {}),
      // Only meaningful on praise, and only when they actually picked one — a
      // zero would store "rated one star" for everyone who never looked at it.
      ...(draft.kind === 'praise' && draft.rating > 0 ? { rating: draft.rating } : {}),
      ...(includeContext ? { context: context.diagnostics } : {}),
      ...(shot
        ? {
            screenshot: {
              data: shot.data,
              mime: shot.mime,
              width: shot.width,
              height: shot.height,
            },
          }
        : {}),
    });
    sendInFlight = { account: accountRef.current, request };
    const res = await request.finally(() => {
      if (sendInFlight?.request === request) sendInFlight = null;
    });
    // Lists of the reporter's own requests refetch on this, whether or not the
    // dialog is still open to show the reference.
    if (res.ok) announceFeedbackSubmitted({ reference: res.data.reference });
    if (sessionRef.current !== session) {
      // Closed (or reopened) while in flight. The report still landed, so the
      // stored draft must not be restored and sent a second time.
      if (res.ok) draftStore.clear();
      return;
    }
    finishSendRef.current(res);
  }, [canSend, capture, context, draft, includeContext, refundMissingDetails, target, tooLong]);

  finishSendRef.current = (res: SendResult) => {
    sendingRef.current = false;
    setSending(false);
    if (!res.ok) {
      setError(
        res.status === 429
          ? "That's a lot of feedback in a short window — give it a minute and try again."
          : res.error,
      );
      return;
    }
    draftStore.clear();
    capture.reset();
    // A report just sent is one the history view no longer has. Dropping the
    // cache means the next visit fetches it rather than showing a list that is
    // missing the very thing they came back to check on.
    setHistory(null);
    setReference(res.data.reference);
  };

  // Ctrl/Cmd+Enter sends from anywhere in the form — the expected shortcut for a
  // compose surface, and the only way to send without leaving the textarea.
  const onFormKeyDown = useCallback(
    (event: ReactKeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key === 'Enter') {
        event.preventDefault();
        void send();
      }
    },
    [send],
  );

  const onKindKeyDown = useCallback(
    (event: ReactKeyboardEvent) => {
      const delta = event.key === 'ArrowRight' ? 1 : event.key === 'ArrowLeft' ? -1 : 0;
      if (delta === 0) return;
      event.preventDefault();
      // Relative to the SELECTED chip, not to whichever one happens to hold
      // focus. If the two ever disagree — an error boundary reopening the dialog
      // with a different kind, say — moving from the focused chip would jump the
      // reporter's answer two places instead of one.
      const from = KIND_OPTIONS.findIndex((option) => option.id === draft.kind);
      const next =
        KIND_OPTIONS[((from < 0 ? 0 : from) + delta + KIND_OPTIONS.length) % KIND_OPTIONS.length]!;
      update({ kind: next.id, ...(next.id === 'bug' ? {} : { severity: '' }) });
      panelRef.current?.querySelector<HTMLElement>(`[data-kind="${next.id}"]`)?.focus();
    },
    [draft.kind, update],
  );

  const copyReference = useCallback(async () => {
    try {
      await writeClipboardText(reference);
      setCopied(true);
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
      }
      copyTimerRef.current = window.setTimeout(() => {
        copyTimerRef.current = null;
        setCopied(false);
      }, 1800);
    } catch {
      /* clipboard permission is optional — the code is on screen either way */
    }
  }, [reference]);

  const title = historyOpen ? 'Your reports' : reference ? 'Thank you' : 'Send feedback';
  const subtitle = historyOpen
    ? 'Everything you have sent us, and where it stands.'
    : reference
      ? 'Your report is with the team.'
      : contextLines[0]?.replace(/^Page: /, '') || 'Tell us what you found.';

  return (
    <FeedbackPanel
      open={open}
      onClose={onClose}
      panelRef={panelRef}
      titleId={titleId}
      title={title}
      subtitle={subtitle}
      capturing={capture.capturing}
      closeLabel="Close feedback"
      onKeyDown={onFormKeyDown}
      mark={reference ? <Check size={15} /> : <MessageSquarePlus size={15} />}
    >
      {historyOpen ? (
        <>
          <div className="lb-fb-body">
            {history === null ? (
              <p className="lb-fb-muted" role="status">
                <Loader2 size={14} className="lb-fb-spin" aria-hidden="true" /> Loading your
                reports…
              </p>
            ) : historyError ? (
              <div className="lb-fb-error" role="alert">
                <TriangleAlert size={14} className="lb-fb-error__icon" aria-hidden="true" />
                <div>
                  <p>{historyError}</p>
                  <button type="button" className="lb-fb-link" onClick={() => void retryHistory()}>
                    Try again
                  </button>
                </div>
              </div>
            ) : history.length === 0 ? (
              <p className="lb-fb-muted">
                You have not sent us anything yet. Anything you report while signed in shows up
                here.
              </p>
            ) : (
              <>
                {/* Deliberately labelled Open / Closed / All rather than by
                    status name: a reporter cares whether we are still on it,
                    not whether we called it declined or duplicate. */}
                <Segment
                  label="Show"
                  labelId={`${titleId}-scope`}
                  value={scope}
                  clearable={false}
                  options={HISTORY_SCOPES}
                  onChange={(next) => next && setScope(next)}
                />
                {visibleHistory && visibleHistory.length === 0 ? (
                  <p className="lb-fb-muted">
                    {scope === 'open'
                      ? 'Nothing open — every report you sent has been closed out.'
                      : 'Nothing closed yet — everything you sent is still with us.'}
                  </p>
                ) : (
                  <ul className="lb-fb-history">
                    {(visibleHistory ?? []).map((item) => (
                      <HistoryRow
                        key={item.id}
                        item={item}
                        expanded={expandedId === item.id}
                        onToggle={() => setExpandedId((cur) => (cur === item.id ? '' : item.id))}
                        onReplied={(reply) => appendReply(item.id, reply)}
                      />
                    ))}
                  </ul>
                )}
              </>
            )}
          </div>
          <footer className="lb-fb-footer">
            <span className="lb-fb-footer__hint" />
            <button
              type="button"
              className="lb-fb-btn lb-fb-btn--primary"
              onClick={() => setHistoryOpen(false)}
              data-feedback-history-back
            >
              Back to feedback
            </button>
          </footer>
        </>
      ) : reference ? (
        <div className="lb-fb-success">
          <span className="lb-fb-success__mark" aria-hidden="true">
            <Check size={24} />
          </span>
          {/* The header already says "Thank you / Your report is with the team".
              A second, larger headline underneath it said the same thing twice
              and outranked the real one. */}
          <p>
            We read every report. Quote this reference if you follow up — it takes us straight to
            what you sent.
          </p>
          <span className="lb-fb-reference">
            {reference}
            <button
              type="button"
              onClick={() => void copyReference()}
              aria-label={copied ? 'Reference copied' : 'Copy reference'}
              title={copied ? 'Copied' : 'Copy reference'}
            >
              {copied ? (
                <Check size={13} aria-hidden="true" />
              ) : (
                <Copy size={13} aria-hidden="true" />
              )}
            </button>
          </span>
          <div className="lb-fb-success__actions">
            <button
              type="button"
              className="lb-fb-btn"
              onClick={() => {
                // A blank form must be blank: the leftover capture error and the
                // leftover disclosure state describe a report already sent.
                setReference('');
                setDraft({ ...EMPTY_DRAFT, kind: draft.kind, targetKey: draft.targetKey });
                capture.reset();
                setTouched(false);
                setContextOpen(false);
              }}
            >
              Send another
            </button>
            {signedIn ? (
              <button type="button" className="lb-fb-btn" onClick={() => void openHistory()}>
                <History size={13} aria-hidden="true" /> Track it
              </button>
            ) : null}
            <button
              type="button"
              className="lb-fb-btn lb-fb-btn--primary"
              onClick={onClose}
              data-feedback-done
            >
              Done
            </button>
          </div>
        </div>
      ) : (
        <>
          <div className="lb-fb-body">
            {target ? (
              <TargetChip
                target={target}
                onRemove={() => {
                  setTarget(null);
                  update({ targetKey: '' });
                  panelRef.current
                    ?.querySelector<HTMLElement>('.lb-fb-kind[aria-checked="true"]')
                    ?.focus();
                }}
              />
            ) : null}
            <div className="lb-fb-kinds" role="radiogroup" aria-label="What kind of feedback?">
              {KIND_OPTIONS.map((option) => {
                const Icon = option.icon;
                const selected = option.id === draft.kind;
                return (
                  <button
                    key={option.id}
                    type="button"
                    role="radio"
                    aria-checked={selected}
                    // The label is hidden on narrow viewports; naming the chip
                    // explicitly keeps it announced (and testable) either way.
                    aria-label={option.label}
                    title={option.label}
                    tabIndex={selected ? 0 : -1}
                    data-kind={option.id}
                    {...(selected ? { 'data-feedback-initial-focus': '' } : {})}
                    className="lb-fb-kind"
                    style={{ '--lb-fb-kind-tone': option.tone } as CSSProperties}
                    onClick={() =>
                      update({ kind: option.id, ...(option.id === 'bug' ? {} : { severity: '' }) })
                    }
                    onKeyDown={onKindKeyDown}
                  >
                    <Icon size={15} className="lb-fb-kind__icon" aria-hidden="true" />
                    <span className="lb-fb-kind__label">{option.label}</span>
                  </button>
                );
              })}
            </div>

            {/* Summary and details are one thought, so they read as one control —
                a titled composer, the way every issue tracker frames it. */}
            <div
              className="lb-fb-compose"
              data-invalid={touched && (tooLong || refundMissingDetails) ? 'true' : undefined}
            >
              <label className="lb-fb-sr" htmlFor={`${titleId}-subject`}>
                Summary (optional)
              </label>
              <input
                id={`${titleId}-subject`}
                className="lb-fb-compose__subject"
                value={draft.subject}
                maxLength={160}
                placeholder="One line — we'll write one for you if you skip it"
                onChange={(event) => update({ subject: event.target.value })}
              />
              <label className="lb-fb-sr" htmlFor={messageId}>
                Details (optional)
              </label>
              <textarea
                id={messageId}
                ref={messageRef}
                className="lb-fb-compose__message"
                rows={4}
                value={draft.message}
                placeholder={activeKind.placeholder}
                aria-invalid={touched && (tooLong || refundMissingDetails)}
                aria-describedby={`${messageId}-counter${touched && refundMissingDetails ? ` ${messageId}-refund-error` : ''}`}
                onChange={(event) => update({ message: event.target.value })}
                onBlur={() => setTouched(true)}
              />
              <CharCounter
                id={`${messageId}-counter`}
                length={trimmedLength}
                max={MAX_MESSAGE}
                visibleAt={COUNTER_VISIBLE_AT}
              />
              {touched && refundMissingDetails ? (
                <p
                  id={`${messageId}-refund-error`}
                  className="lb-fb-muted lb-fb-muted--tight lb-fb-muted--warn"
                  role="alert"
                >
                  Add a charge date, amount, or reason in the subject or details.
                </p>
              ) : null}
            </div>

            {draft.kind === 'bug' ? (
              <Segment
                stacked
                label="How badly does it hurt?"
                labelId={`${titleId}-severity`}
                value={draft.severity}
                options={FEEDBACK_SEVERITIES.map((severity) => ({
                  value: severity,
                  label: feedbackSeverityLabel(severity),
                  tone: severity,
                }))}
                onChange={(next) => update({ severity: next })}
              />
            ) : null}

            {/* Praise is the one kind where a number adds something the words do
                not: it is the only signal we can trend. Asked nowhere else —
                scoring a bug report tells us nothing we cannot read. */}
            {draft.kind === 'praise' ? (
              <RatingField
                labelId={`${titleId}-rating`}
                value={draft.rating}
                onChange={(rating) => update({ rating })}
              />
            ) : null}

            {/* Everything that rides along with the words, in one strip: who is
                reporting, what we attach, and what the reporter can add. */}
            <div className="lb-fb-attach">
              {signedIn ? (
                <p className="lb-fb-attach__row lb-fb-identity">
                  <Check size={13} className="lb-fb-identity__mark" aria-hidden="true" />
                  <span>
                    Sending as <strong>{accountName?.trim() || accountEmail}</strong>
                    {accountName?.trim() ? (
                      <span className="lb-fb-identity__email"> · {accountEmail}</span>
                    ) : null}
                    . We reply here if we need more.
                  </span>
                </p>
              ) : (
                <div className="lb-fb-attach__row lb-fb-attach__row--stack">
                  <label className="lb-fb-sr" htmlFor={`${titleId}-email`}>
                    Email (optional)
                  </label>
                  <input
                    id={`${titleId}-email`}
                    className="lb-fb-input lb-fb-input--sm"
                    type="email"
                    value={draft.contactEmail}
                    placeholder="Email (optional) — so we can reply"
                    autoComplete="email"
                    onChange={(event) => update({ contactEmail: event.target.value })}
                  />
                  <label className="lb-fb-check">
                    <input
                      type="checkbox"
                      checked={draft.allowContact}
                      disabled={!draft.contactEmail.trim()}
                      onChange={(event) => update({ allowContact: event.target.checked })}
                    />
                    <span>
                      You can reply to me about this. We only use it for this report — nothing else.
                    </span>
                  </label>
                </div>
              )}

              <ScreenshotField capture={capture} />

              <ContextDisclosure
                lines={contextLines}
                open={contextOpen}
                onToggle={() => setContextOpen((v) => !v)}
                included={includeContext}
                onIncludedChange={setIncludeContext}
              />
            </div>

            {error ? <ErrorNote>{error}</ErrorNote> : null}
          </div>

          <footer className="lb-fb-footer">
            <span className="lb-fb-footer__hint">
              {signedIn ? (
                <button type="button" className="lb-fb-link" onClick={() => void openHistory()}>
                  <History size={12} aria-hidden="true" /> Your reports
                </button>
              ) : (
                <span className="lb-fb-footer__chord">
                  <kbd>{sendModifierKey()}</kbd>
                  {' + '}
                  <kbd>Enter</kbd> to send
                </span>
              )}
            </span>
            <button type="button" className="lb-fb-btn" onClick={onClose}>
              Cancel
            </button>
            <button
              type="button"
              className="lb-fb-btn lb-fb-btn--primary"
              onClick={() => void send()}
              disabled={sending || capture.capturing}
            >
              {sending ? (
                <>
                  <Loader2 size={14} className="lb-fb-spin" aria-hidden="true" /> Sending…
                </>
              ) : (
                'Send feedback'
              )}
            </button>
          </footer>
        </>
      )}
    </FeedbackPanel>
  );
}

/**
 * The 1–5 satisfaction score. Buttons rather than a range input: the value is
 * five discrete opinions, and a slider invites a precision nobody has about how
 * much they liked something.
 */
function RatingField({
  labelId,
  value,
  onChange,
}: {
  labelId: string;
  value: number;
  onChange: (next: number) => void;
}) {
  return (
    <div className="lb-fb-field" data-stacked="true">
      <span className="lb-fb-label" id={labelId}>
        How is it going? (optional)
      </span>
      <div className="lb-fb-rating" role="group" aria-labelledby={labelId}>
        {[1, 2, 3, 4, 5].map((score) => (
          <button
            key={score}
            type="button"
            className="lb-fb-rating__star"
            // Re-pressing the current score clears it: a rating you cannot take
            // back is a rating people stop giving.
            aria-pressed={value >= score}
            aria-label={`${score} out of 5`}
            onClick={() => onChange(value === score ? 0 : score)}
          >
            <Star size={16} aria-hidden="true" fill={value >= score ? 'currentColor' : 'none'} />
          </button>
        ))}
      </div>
    </div>
  );
}

/**
 * One report in the reporter's own history, with the conversation attached.
 *
 * The reply endpoint has existed since the support-thread migration and no
 * reporter-facing surface ever called it: an operator could answer a ticket and
 * the person who filed it could only read the answer in an email, with no way
 * back except starting a second report. This is the way back.
 */
function HistoryRow({
  item,
  expanded,
  onToggle,
  onReplied,
}: {
  item: FeedbackRecord;
  expanded: boolean;
  onToggle: () => void;
  onReplied: (reply: FeedbackReply) => void;
}) {
  const [reply, setReply] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');
  const sendingReplyRef = useRef(false);
  const mountedRef = useRef(true);

  useEffect(
    () => () => {
      mountedRef.current = false;
    },
    [],
  );

  const replies = item.replies ?? [];
  const count = item.replyCount ?? replies.length;
  const answered = item.lastReplyRole === 'operator';

  const send = useCallback(async () => {
    const body = reply.trim();
    if (!body || sending || sendingReplyRef.current) return;
    sendingReplyRef.current = true;
    setSending(true);
    setError('');
    try {
      const res = await replyToMyFeedback(item.id, body);
      if (!mountedRef.current) return;
      if (!res.ok) {
        setError(res.error || 'Could not send that reply.');
        return;
      }
      setReply('');
      onReplied(res.data);
    } finally {
      sendingReplyRef.current = false;
      if (mountedRef.current) {
        setSending(false);
      }
    }
  }, [item.id, onReplied, reply, sending]);

  return (
    <li className="lb-fb-history__row" data-expanded={expanded ? 'true' : undefined}>
      <div className="lb-fb-history__head">
        <span className="lb-fb-history__kind">{feedbackKindLabel(item.kind)}</span>
        <span className="lb-fb-history__status" data-open={isFeedbackOpen(item.status)}>
          {feedbackStatusLabel(item.status)}
        </span>
        {answered ? <span className="lb-fb-history__flag">Replied</span> : null}
        <span className="lb-fb-history__ref">{item.reference}</span>
      </div>
      <p className="lb-fb-history__subject">{item.subject || item.message}</p>
      {item.targetId ? (
        <p className="lb-fb-history__about">
          About {feedbackTargetLabel({ id: item.targetId, label: item.targetLabel ?? '' })}
        </p>
      ) : null}
      {/* The one place an operator's resolution reaches the person who reported it. */}
      {item.resolution ? <p className="lb-fb-history__resolution">{item.resolution}</p> : null}

      <div className="lb-fb-history__actions">
        <button type="button" className="lb-fb-link" aria-expanded={expanded} onClick={onToggle}>
          {expanded ? 'Hide conversation' : count > 0 ? `Conversation (${count})` : 'Add a note'}
        </button>
        {item.hasScreenshot ? (
          <a
            className="lb-fb-link"
            href={feedbackScreenshotUrl(item.id)}
            target="_blank"
            rel="noopener noreferrer"
          >
            <Camera size={12} aria-hidden="true" /> Your screenshot
          </a>
        ) : null}
      </div>

      {expanded ? (
        <div className="lb-fb-thread">
          {replies.length === 0 ? (
            <p className="lb-fb-muted lb-fb-muted--tight">
              No replies yet. Anything you add here reaches the same people.
            </p>
          ) : (
            replies.map((entry) => (
              <div
                key={entry.id}
                className="lb-fb-thread__msg"
                data-role={entry.authorRole === 'operator' ? 'operator' : 'reporter'}
              >
                <span className="lb-fb-thread__who">
                  {entry.authorRole === 'operator' ? entry.authorName || 'LinearBits' : 'You'}
                </span>
                <p>{entry.body}</p>
              </div>
            ))
          )}
          <div className="lb-fb-thread__compose">
            <label className="lb-fb-sr" htmlFor={`${item.id}-reply`}>
              Reply to {item.reference}
            </label>
            <textarea
              id={`${item.id}-reply`}
              className="lb-fb-input lb-fb-input--sm"
              rows={2}
              maxLength={MAX_REPLY}
              value={reply}
              placeholder="Add anything that would help…"
              onChange={(event) => setReply(event.target.value)}
            />
            <button
              type="button"
              className="lb-fb-btn lb-fb-btn--primary lb-fb-btn--sm"
              disabled={sending || reply.trim().length === 0}
              onClick={() => void send()}
            >
              {sending ? (
                <Loader2 size={13} className="lb-fb-spin" aria-hidden="true" />
              ) : (
                <Send size={13} aria-hidden="true" />
              )}
              Send
            </button>
          </div>
          {error ? (
            <p className="lb-fb-muted lb-fb-muted--tight lb-fb-muted--warn" role="alert">
              {error}
            </p>
          ) : null}
        </div>
      ) : null}
    </li>
  );
}
