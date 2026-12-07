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
  Check,
  ClipboardList,
  Copy,
  ExternalLink,
  HelpCircle,
  Lightbulb,
  ListChecks,
  Loader2,
  Sparkles,
  UserCheck,
  type LucideIcon,
} from 'lucide-react';
import { writeClipboardText } from '../browser/clipboard';
import { submitFeedback } from './feedbackApi';
import { describePageContext } from './pageContext';
import { createDraftStore, sendModifierKey } from './feedbackDraft';
import { useScreenshotAttachment } from './useScreenshotAttachment';
import {
  CharCounter,
  ContextDisclosure,
  ErrorNote,
  FeedbackPanel,
  ScreenshotField,
  TargetChip,
  Segment,
  useErrorVisible,
  useViewFocus,
} from './feedbackShell';
import {
  FEEDBACK_APPS,
  FEEDBACK_CAPTURE_STATUSES,
  FEEDBACK_PRIORITIES,
  FEEDBACK_SEVERITIES,
  feedbackSeverityLabel,
  feedbackStatusLabel,
  feedbackPriorityLabel,
  type FeedbackApp,
  type FeedbackCaptureStatus,
  type FeedbackKind,
  type FeedbackPageContext,
  type FeedbackTarget,
  type FeedbackPriority,
  type FeedbackSeverity,
} from './types';
import './feedbackLauncher.css';
import './feedback.css';

/**
 * The operator's own report form.
 *
 * Same dialog, different job. A customer is telling us something happened; an
 * operator is opening a piece of work — so this form asks the questions triage
 * would have asked anyway (how urgent, what state, whose is it) at the one
 * moment somebody actually knows the answers. Filing and then triaging as a
 * second pass is the motion this removes.
 *
 * Everything privileged here is enforced on the server: the priority, status,
 * assignment and internal flag are dropped unless the submitting session can
 * already manage feedback. Rendering this dialog is a convenience, never a
 * grant — a host that shows it to the wrong person gets an ordinary feedback
 * row, not an escalation.
 */

const MAX_MESSAGE = 8000;
const MAX_NOTE = 8000;
const MAX_TITLE = 160;
const COUNTER_VISIBLE_AT = Math.round(MAX_MESSAGE * 0.6);
const DRAFT_KEY = 'linear-pad:operator-task-draft';

/**
 * A reproduction skeleton, one keystroke away. Operators write the same three
 * headings by hand on every bug they file, and the ones written in a hurry are
 * the ones that come back a week later needing all three.
 */
const REPRO_TEMPLATE = `Steps
1.
2.

Expected

Actual

Scope (who is affected)
`;

type TypeOption = {
  readonly id: FeedbackKind;
  readonly label: string;
  readonly icon: LucideIcon;
  readonly tone: string;
  readonly placeholder: string;
};

/**
 * Six types, not the reporter form's five. `other` is offered here as "Chore"
 * because an operator genuinely has one — a dependency bump, a copy fix, a
 * cleanup — where a customer never does.
 */
const TYPE_OPTIONS: readonly TypeOption[] = [
  {
    id: 'bug',
    label: 'Bug',
    icon: Bug,
    tone: '#f87171',
    placeholder: 'What breaks, where, and what should happen instead.',
  },
  {
    id: 'improvement',
    label: 'Improvement',
    icon: Sparkles,
    tone: '#38bdf8',
    placeholder: 'What works but works badly, and what better looks like.',
  },
  {
    id: 'idea',
    label: 'Idea',
    icon: Lightbulb,
    tone: '#fbbf24',
    placeholder: 'What we cannot do today that we should be able to.',
  },
  {
    id: 'other',
    label: 'Chore',
    icon: ListChecks,
    tone: '#94a3b8',
    placeholder: 'The maintenance work — what needs doing and why now.',
  },
  {
    id: 'question',
    label: 'Question',
    icon: HelpCircle,
    tone: '#a78bfa',
    placeholder: 'What needs deciding, and who by.',
  },
];

type Draft = {
  kind: FeedbackKind;
  severity: FeedbackSeverity | '';
  priority: FeedbackPriority | '';
  status: FeedbackCaptureStatus;
  app: FeedbackApp | '';
  subject: string;
  message: string;
  adminNote: string;
  assignToMe: boolean;
  internal: boolean;
};

function emptyDraft(app: FeedbackApp): Draft {
  return {
    kind: 'bug',
    severity: '',
    priority: 'normal',
    status: 'triaged',
    // Defaults to where the operator is standing, but stays editable: a task
    // about Jobs is very often noticed while looking at something else.
    app,
    subject: '',
    message: '',
    adminNote: '',
    // On by default. An operator who files a task and walks away has still
    // taken it — pretending otherwise leaves an unowned row in the queue.
    assignToMe: true,
    internal: true,
  };
}

/**
 * Its own key, and a wider whitelist than the reporter form's.
 *
 * The words survive a close, as they do for a reporter. So do the triage
 * answers — an operator's priority and status habits are the same on the next
 * task, and re-picking them every time is the friction that stops people
 * filing at all. `app` is deliberately absent: it is re-seeded from wherever
 * the dialog was opened, not from where it was opened last time.
 */
const draftStore = createDraftStore<Draft>(DRAFT_KEY, emptyDraft('pad'), [
  'kind',
  'severity',
  'priority',
  'status',
  'subject',
  'message',
  'adminNote',
  'assignToMe',
  'internal',
]);

export interface OperatorReportDialogProps {
  open: boolean;
  onClose: () => void;
  context: FeedbackPageContext;
  initialKind?: FeedbackKind;
  initialMessage?: string;
  /** What the task is about, shown as a removable chip and sent as `target`. */
  initialTarget?: FeedbackTarget;
  /** The filing operator's address, shown on the identity line. */
  accountEmail?: string;
  accountName?: string;
  /**
   * Builds the triage-console link shown after a successful file, e.g.
   * `(id) => '/admin/feedback?open=' + id`. Omitted when the host has no
   * console to link into — the console itself passes {@link onFiled} instead,
   * since a link back to the page you are standing on is not a link.
   */
  inboxUrl?: (id: string) => string;
  /** Fires once per successful file, so a host inbox can refresh and select it. */
  onFiled?: (filed: { id: string; reference: string }) => void;
}

export function OperatorReportDialog({
  open,
  onClose,
  context,
  initialKind,
  initialMessage,
  initialTarget,
  accountEmail,
  accountName,
  inboxUrl,
  onFiled,
}: OperatorReportDialogProps) {
  const titleId = useId();
  const messageId = useId();
  const panelRef = useRef<HTMLDivElement | null>(null);
  const subjectRef = useRef<HTMLInputElement>(null);
  const messageRef = useRef<HTMLTextAreaElement>(null);

  const blank = useMemo(() => emptyDraft(context.app), [context.app]);
  const [draft, setDraft] = useState<Draft>(() => ({
    ...draftStore.read(),
    app: context.app,
    ...(initialKind ? { kind: initialKind } : {}),
    ...(initialMessage ? { message: initialMessage } : {}),
  }));
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');
  const [touched, setTouched] = useState(false);
  const [filed, setFiled] = useState<{ id: string; reference: string } | null>(null);
  const [copied, setCopied] = useState(false);
  const [contextOpen, setContextOpen] = useState(false);
  const [includeContext, setIncludeContext] = useState(true);
  const [target, setTarget] = useState<FeedbackTarget | null>(initialTarget ?? null);

  const capture = useScreenshotAttachment(open, panelRef);

  // A coalesced keystroke write must land while this dialog still owns it.
  useEffect(() => () => draftStore.flush(), []);

  // Bumped on every open/close: the launcher keeps this dialog mounted, so a
  // filing that settles after a close must not write into the next session.
  const sessionRef = useRef(0);
  const sendingRef = useRef(false);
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
    sessionRef.current += 1;
    sendingRef.current = false;
    if (copyTimerRef.current !== null) {
      window.clearTimeout(copyTimerRef.current);
      copyTimerRef.current = null;
    }
    if (!open) return;
    setDraft({
      ...draftStore.read(),
      app: context.app,
      ...(initialKind ? { kind: initialKind } : {}),
      ...(initialMessage ? { message: initialMessage } : {}),
    });
    setSending(false);
    setError('');
    setTouched(false);
    setFiled(null);
    setCopied(false);
    setContextOpen(false);
    setIncludeContext(true);
    setTarget(initialTarget ?? null);
  }, [open, context.app, initialKind, initialMessage, initialTarget]);

  useErrorVisible(error, panelRef);
  useViewFocus(Boolean(filed), '[data-feedback-done]', panelRef);

  const activeType = useMemo(
    () => TYPE_OPTIONS.find((option) => option.id === draft.kind) ?? TYPE_OPTIONS[0]!,
    [draft.kind],
  );
  const contextLines = useMemo(() => describePageContext(context), [context]);
  const trimmedLength = draft.message.trim().length;
  const tooLong = trimmedLength > MAX_MESSAGE;
  // A task with neither a title nor a body is a row nobody can act on. The
  // reporter form deliberately allows exactly that (page context is sometimes
  // the whole report); a task is not that.
  const titled = draft.subject.trim().length > 0;
  const empty = !titled && trimmedLength === 0;
  const canSend = !tooLong && !empty && !sending && !capture.capturing;

  const update = useCallback((patch: Partial<Draft>) => {
    setDraft((prev) => {
      const next = { ...prev, ...patch };
      draftStore.write(next);
      return next;
    });
  }, []);

  const insertTemplate = useCallback(() => {
    update({
      message: draft.message.trim()
        ? `${draft.message.trimEnd()}\n\n${REPRO_TEMPLATE}`
        : REPRO_TEMPLATE,
    });
    // Put the cursor in the body they just scaffolded rather than leaving focus
    // on a button whose job is finished.
    window.requestAnimationFrame?.(() => messageRef.current?.focus());
  }, [draft.message, update]);

  const file = useCallback(async () => {
    if (!canSend) {
      setTouched(true);
      if (empty) subjectRef.current?.focus();
      else if (tooLong) messageRef.current?.focus();
      return;
    }
    if (sendingRef.current) return;
    sendingRef.current = true;
    const session = sessionRef.current;
    setSending(true);
    setError('');
    const shot = capture.shot;
    const res = await submitFeedback({
      kind: draft.kind,
      severity: draft.kind === 'bug' ? draft.severity : '',
      subject: draft.subject.trim(),
      message: draft.message.trim(),
      app: (draft.app || context.app) as FeedbackApp,
      route: context.route,
      path: context.path,
      pageTitle: context.pageTitle,
      appVersion: context.appVersion,
      priority: draft.priority,
      status: draft.status,
      assignToMe: draft.assignToMe,
      adminNote: draft.adminNote.trim().slice(0, MAX_NOTE),
      internal: draft.internal,
      ...(target ? { target } : {}),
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
    if (sessionRef.current !== session) {
      if (!res.ok) return;
      // Closed while in flight: the task exists, so the host still hears about
      // it and the stored text is dropped rather than restored for a re-file.
      draftStore.write({ ...draftStore.read(), subject: '', message: '', adminNote: '' });
      draftStore.flush();
      onFiled?.({ id: res.data.id, reference: res.data.reference });
      return;
    }
    sendingRef.current = false;
    setSending(false);
    if (!res.ok) {
      setError(
        res.status === 429
          ? 'That is a lot of reports in a short window — give it a minute and try again.'
          : res.error,
      );
      return;
    }
    // Only the words are cleared. The triage habits — priority, status,
    // assignment, queue — are exactly what should carry to the next task.
    update({ subject: '', message: '', adminNote: '' });
    capture.reset();
    setFiled({ id: res.data.id, reference: res.data.reference });
    onFiled?.({ id: res.data.id, reference: res.data.reference });
  }, [canSend, capture, context, draft, empty, includeContext, onFiled, target, tooLong, update]);

  const onFormKeyDown = useCallback(
    (event: ReactKeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key === 'Enter') {
        event.preventDefault();
        void file();
      }
    },
    [file],
  );

  const onTypeKeyDown = useCallback(
    (event: ReactKeyboardEvent) => {
      const delta = event.key === 'ArrowRight' ? 1 : event.key === 'ArrowLeft' ? -1 : 0;
      if (delta === 0) return;
      event.preventDefault();
      const from = TYPE_OPTIONS.findIndex((option) => option.id === draft.kind);
      const next =
        TYPE_OPTIONS[((from < 0 ? 0 : from) + delta + TYPE_OPTIONS.length) % TYPE_OPTIONS.length]!;
      update({ kind: next.id, ...(next.id === 'bug' ? {} : { severity: '' }) });
      panelRef.current?.querySelector<HTMLElement>(`[data-kind="${next.id}"]`)?.focus();
    },
    [draft.kind, update],
  );

  const copyReference = useCallback(async () => {
    if (!filed) return;
    try {
      await writeClipboardText(filed.reference);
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
  }, [filed]);

  const queueLabel = draft.internal ? 'Team queue' : 'Customer feedback';

  return (
    <FeedbackPanel
      open={open}
      onClose={onClose}
      panelRef={panelRef}
      titleId={titleId}
      variant="operator"
      title={filed ? 'Task filed' : 'Report a task'}
      subtitle={
        filed
          ? 'It is in the inbox with the triage state you set.'
          : contextLines[0]?.replace(/^Page: /, '') ||
            'Open a piece of work from where you found it.'
      }
      capturing={capture.capturing}
      closeLabel="Close task report"
      onKeyDown={onFormKeyDown}
      mark={filed ? <Check size={15} /> : <ClipboardList size={15} />}
      headerAside={
        filed ? null : (
          <span className="lb-fb-queue" data-internal={draft.internal ? 'true' : undefined}>
            {queueLabel}
          </span>
        )
      }
    >
      {filed ? (
        <div className="lb-fb-success">
          <span className="lb-fb-success__mark" aria-hidden="true">
            <Check size={24} />
          </span>
          <p>
            Filed as {draft.internal ? 'a team task' : 'customer feedback'}
            {draft.assignToMe ? ', assigned to you' : ''}, at{' '}
            {feedbackPriorityLabel(draft.priority || 'normal').toLowerCase()} priority.
          </p>
          <span className="lb-fb-reference">
            {filed.reference}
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
            <button type="button" className="lb-fb-btn" onClick={() => setFiled(null)}>
              File another
            </button>
            {inboxUrl ? (
              <a
                className="lb-fb-btn"
                href={inboxUrl(filed.id)}
                target="_blank"
                rel="noopener noreferrer"
              >
                <ExternalLink size={13} aria-hidden="true" /> Open in inbox
              </a>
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
            {target ? <TargetChip target={target} onRemove={() => setTarget(null)} /> : null}
            <div className="lb-fb-kinds" role="radiogroup" aria-label="What kind of task?">
              {TYPE_OPTIONS.map((option) => {
                const Icon = option.icon;
                const selected = option.id === draft.kind;
                return (
                  <button
                    key={option.id}
                    type="button"
                    role="radio"
                    aria-checked={selected}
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
                    onKeyDown={onTypeKeyDown}
                  >
                    <Icon size={15} className="lb-fb-kind__icon" aria-hidden="true" />
                    <span className="lb-fb-kind__label">{option.label}</span>
                  </button>
                );
              })}
            </div>

            <div
              className="lb-fb-compose"
              data-invalid={touched && (tooLong || empty) ? 'true' : undefined}
            >
              <label className="lb-fb-sr" htmlFor={`${titleId}-subject`}>
                Task title
              </label>
              <input
                id={`${titleId}-subject`}
                ref={subjectRef}
                className="lb-fb-compose__subject"
                value={draft.subject}
                maxLength={MAX_TITLE}
                placeholder="Title — what needs doing"
                aria-invalid={touched && empty}
                onChange={(event) => update({ subject: event.target.value })}
              />
              <label className="lb-fb-sr" htmlFor={messageId}>
                Details
              </label>
              <textarea
                id={messageId}
                ref={messageRef}
                className="lb-fb-compose__message"
                rows={4}
                value={draft.message}
                placeholder={activeType.placeholder}
                aria-invalid={touched && tooLong}
                aria-describedby={`${messageId}-counter`}
                onChange={(event) => update({ message: event.target.value })}
                onBlur={() => setTouched(true)}
              />
              <div className="lb-fb-compose__tools">
                {draft.kind === 'bug' ? (
                  <button type="button" className="lb-fb-link" onClick={insertTemplate}>
                    Insert repro template
                  </button>
                ) : (
                  <span />
                )}
                <CharCounter
                  id={`${messageId}-counter`}
                  length={trimmedLength}
                  max={MAX_MESSAGE}
                  visibleAt={COUNTER_VISIBLE_AT}
                />
              </div>
            </div>

            {touched && empty ? (
              <p className="lb-fb-muted lb-fb-muted--tight lb-fb-muted--warn">
                Give it a title or a description — a task with neither is a row nobody can pick up.
              </p>
            ) : null}

            {/* The triage grid: the four answers that decide where this lands. */}
            <div className="lb-fb-grid">
              <Segment
                label="Priority"
                labelId={`${titleId}-priority`}
                value={draft.priority}
                clearable={false}
                options={FEEDBACK_PRIORITIES.map((priority) => ({
                  value: priority,
                  label: feedbackPriorityLabel(priority),
                  tone: priority,
                }))}
                onChange={(next) => next && update({ priority: next })}
              />
              <Segment
                label="File as"
                labelId={`${titleId}-status`}
                value={draft.status}
                clearable={false}
                options={FEEDBACK_CAPTURE_STATUSES.map((status) => ({
                  value: status,
                  label: feedbackStatusLabel(status),
                }))}
                onChange={(next) => next && update({ status: next })}
              />
              {draft.kind === 'bug' ? (
                <Segment
                  label="Severity"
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
              <div className="lb-fb-field">
                <label className="lb-fb-label" htmlFor={`${titleId}-app`}>
                  Area
                </label>
                <select
                  id={`${titleId}-app`}
                  className="lb-fb-input lb-fb-input--sm"
                  value={draft.app || context.app}
                  onChange={(event) => update({ app: event.target.value as FeedbackApp })}
                >
                  {FEEDBACK_APPS.map((app) => (
                    <option key={app} value={app}>
                      {app}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="lb-fb-attach">
              <div className="lb-fb-attach__row lb-fb-attach__row--stack">
                <label className="lb-fb-check">
                  <input
                    type="checkbox"
                    checked={draft.internal}
                    onChange={(event) => update({ internal: event.target.checked })}
                  />
                  <span>
                    File in the team queue — kept out of the customer inbox, and no notification
                    mail.
                  </span>
                </label>
                <label className="lb-fb-check">
                  <input
                    type="checkbox"
                    checked={draft.assignToMe}
                    onChange={(event) => update({ assignToMe: event.target.checked })}
                  />
                  <span>
                    <UserCheck size={13} aria-hidden="true" className="lb-fb-check__icon" />
                    Assign it to me
                    {accountEmail ? (
                      <span className="lb-fb-identity__email">
                        {' '}
                        · {accountName?.trim() || accountEmail}
                      </span>
                    ) : null}
                  </span>
                </label>
              </div>

              <div className="lb-fb-attach__row lb-fb-attach__row--stack">
                <label className="lb-fb-sr" htmlFor={`${titleId}-note`}>
                  Internal note
                </label>
                <textarea
                  id={`${titleId}-note`}
                  className="lb-fb-input lb-fb-input--sm"
                  rows={2}
                  maxLength={MAX_NOTE}
                  value={draft.adminNote}
                  placeholder="Internal note — context for whoever picks this up. Never shown to a reporter."
                  onChange={(event) => update({ adminNote: event.target.value })}
                />
              </div>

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
              <button
                type="button"
                className="lb-fb-link"
                onClick={() => {
                  update({ ...blank, app: draft.app });
                  setTouched(false);
                }}
              >
                Reset
              </button>
              <span className="lb-fb-footer__chord">
                <kbd>{sendModifierKey()}</kbd>
                {' + '}
                <kbd>Enter</kbd>
              </span>
            </span>
            <button type="button" className="lb-fb-btn" onClick={onClose}>
              Cancel
            </button>
            <button
              type="button"
              className="lb-fb-btn lb-fb-btn--primary"
              onClick={() => void file()}
              disabled={sending || capture.capturing}
            >
              {sending ? (
                <>
                  <Loader2 size={14} className="lb-fb-spin" aria-hidden="true" /> Filing…
                </>
              ) : (
                'File task'
              )}
            </button>
          </footer>
        </>
      )}
    </FeedbackPanel>
  );
}
