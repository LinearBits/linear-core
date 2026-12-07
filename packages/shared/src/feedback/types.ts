/** Feedback capture contracts — mirrors internal/feedback on the Go side. */

/** Surfaces that can raise feedback. Matches the `app` CHECK in migration 103. */
export type FeedbackApp = 'pad' | 'jobs' | 'games' | 'company' | 'admin';

/** Matches the `kind` CHECK after migration 290 (`refund` joined in 290). */
export type FeedbackKind =
  'bug' | 'idea' | 'improvement' | 'praise' | 'question' | 'refund' | 'other';

export type FeedbackSeverity = 'low' | 'medium' | 'high' | 'critical';

export type FeedbackStatus =
  'new' | 'triaged' | 'planned' | 'in_progress' | 'resolved' | 'declined' | 'duplicate';

export type FeedbackPriority = 'low' | 'normal' | 'high' | 'urgent';

/**
 * The statuses a report may be *filed at* by an operator. The closed three are
 * excluded deliberately: they carry a `resolved_at` only the update path
 * derives, and a task that arrives already resolved is a row nobody will look
 * at again. Mirrors `captureStatuses` in internal/feedback/models.go.
 */
export type FeedbackCaptureStatus = 'new' | 'triaged' | 'planned' | 'in_progress';

/** One captured client error, newest last. */
export interface FeedbackClientError {
  readonly message: string;
  readonly source?: string;
  /** Milliseconds before submission that the error fired. */
  readonly agoMs: number;
}

/**
 * Everything the widget knows about where the reporter was standing. Kept
 * deliberately small and non-identifying: no cookies, no storage contents, no
 * form values — only what an operator needs to reproduce the report.
 */
export interface FeedbackDiagnostics {
  viewport?: string;
  screen?: string;
  devicePixelRatio?: number;
  locale?: string;
  /** navigator.languages joined, when richer than locale alone. */
  languages?: string;
  timezone?: string;
  /** Deploy hostname (e.g. linearbits.com) — not a full URL. */
  hostname?: string;
  /** Short OS/platform label from userAgentData or navigator.platform. */
  platform?: string;
  /** Primary pointer kind — useful for touch-only layout bugs. */
  pointer?: 'fine' | 'coarse';
  /** Network Information API effectiveType when the browser exposes it. */
  connection?: string;
  colorScheme?: 'light' | 'dark';
  reducedMotion?: boolean;
  online?: boolean;
  referrer?: string;
  /** Seconds the tab has been open, rounded — distinguishes "just landed" from "an hour in". */
  sessionSeconds?: number;
  errors?: FeedbackClientError[];
  [key: string]: unknown;
}

/**
 * A screenshot the reporter chose to attach, already downscaled and encoded by
 * the client. Sent as base64 (not a data URL) so the server never has to parse
 * a header it would only throw away, and capped well below the column limit.
 */
export interface FeedbackScreenshot {
  /** Base64 payload, no `data:` prefix. */
  data: string;
  mime: FeedbackScreenshotMime;
  width: number;
  height: number;
}

/** Encodings the server accepts. WebP first — it is a third the size of PNG. */
export type FeedbackScreenshotMime = 'image/webp' | 'image/png' | 'image/jpeg';

/** Hard ceiling on an attached capture, mirrored by the CHECK in migration 197. */
export const FEEDBACK_SCREENSHOT_MAX_BYTES = 3 * 1024 * 1024;

/** The page the reporter was on, resolved at the moment the dialog opened. */
export interface FeedbackPageContext {
  app: FeedbackApp;
  /** Logical in-app route (workspace route id / page key), not the raw URL. */
  route: string;
  path: string;
  pageTitle: string;
  appVersion: string;
  diagnostics: FeedbackDiagnostics;
}

export interface FeedbackSubmitInput {
  kind: FeedbackKind;
  severity?: FeedbackSeverity | '';
  rating?: number;
  subject?: string;
  /** Optional — empty is fine when page context alone is enough. */
  message: string;
  contactEmail?: string;
  allowContact?: boolean;
  app: FeedbackApp;
  route?: string;
  path?: string;
  pageTitle?: string;
  appVersion?: string;
  context?: FeedbackDiagnostics;
  /** Optional viewport capture — attached only when the reporter asked for one. */
  screenshot?: FeedbackScreenshot;

  /* ---------------------------------------------------------------- *
   * Operator capture — the "Report a task" form's extra fields.
   *
   * Every one of these is honoured ONLY for a submitter the server has
   * already checked can manage feedback (`CanManageFeedback`). Sending them
   * from a user client is not an error and not an escalation: they are
   * dropped before the row is written. Do not treat the presence of these
   * fields on the client as an access decision — the server owns that.
   * ---------------------------------------------------------------- */

  /** Queue position chosen by the operator. Empty falls back to entitlement. */
  priority?: FeedbackPriority | '';
  /** Status to file at. Empty means `new`. */
  status?: FeedbackCaptureStatus | '';
  /** Claim the task while filing it. */
  assignToMe?: boolean;
  /** Operator-only context, never shown to a reporter. */
  adminNote?: string;
  /** Marks a team task rather than customer feedback. */
  internal?: boolean;

  /** The one thing this feedback is about, when raised from that thing's own control. */
  target?: FeedbackTarget;
}

/**
 * What a piece of feedback is about (migration 302): a problem, a lesson, an
 * article… `type` is a lowercase slug, `id` the stable id within that type,
 * `label` the human name at the time of reporting.
 */
export interface FeedbackTarget {
  type: string;
  id: string;
  label?: string;
}

export interface FeedbackSubmitResult {
  ok: boolean;
  id: string;
  /** Short human-quotable code shown back to the reporter, e.g. "FB-7K2QMX". */
  reference: string;
  status: FeedbackStatus;
  createdAt: string;
  /** Echoed back so the operator dialog can link straight into the right queue. */
  isInternal?: boolean;
}

/** One operator who may own a report, from GET /api/admin/feedback/assignees. */
export interface FeedbackAssignee {
  id: string;
  name?: string;
  email?: string;
  role?: string;
}

/**
 * One message in a support thread (migration 158). `authorRole` is what the UI
 * aligns on: 'operator' is us, 'reporter' is the person who filed the ticket.
 */
export interface FeedbackReply {
  id: string;
  feedbackId: string;
  authorRole: 'operator' | 'reporter';
  authorName?: string;
  body: string;
  createdAt: string;
  /** Operator-only: whether the reply reached an inbox. Absent on reporter views. */
  emailSent?: boolean;
  emailError?: string;
}

/** A submission as the reporter sees it (operator-only fields stripped server-side). */
export interface FeedbackRecord {
  id: string;
  reference: string;
  kind: FeedbackKind;
  severity?: FeedbackSeverity | '';
  rating?: number;
  subject?: string;
  message: string;
  status: FeedbackStatus;
  app: FeedbackApp;
  route?: string;
  path?: string;
  pageTitle?: string;
  resolution?: string;
  resolvedAt?: string;
  createdAt: string;
  updatedAt: string;
  /** The conversation. Present on detail and "my tickets" reads. */
  replies?: FeedbackReply[];
  replyCount?: number;
  /** Who spoke last — 'reporter' (or empty) means the ball is with us. */
  lastReplyRole?: 'operator' | 'reporter' | '';
  /** True when a capture is stored for this report. The bytes are fetched separately. */
  hasScreenshot?: boolean;
  /** True for a task an operator filed through the internal form. */
  isInternal?: boolean;
  /** What the report is about; empty when it is about the page in general. */
  targetType?: string;
  targetId?: string;
  targetLabel?: string;
  /** Set when this report was merged into another: that report's reference. */
  duplicateOfReference?: string;
  /** The reporter's 1-5 rating of how the closed ticket was handled. */
  csat?: number;
  csatComment?: string;
  csatAt?: string;
}

/** A submission as an operator sees it, including reporter and diagnostics. */
export interface AdminFeedbackRecord extends FeedbackRecord {
  profileId?: string;
  profileEmail?: string;
  profileName?: string;
  contactEmail?: string;
  allowContact: boolean;
  priority: FeedbackPriority;
  appVersion?: string;
  context?: FeedbackDiagnostics;
  userAgent?: string;
  clientIp?: string;
  assigneeProfileId?: string;
  adminNote?: string;
  /**
   * Raw plan + subscription status of the reporter, for the inbox's paying-
   * customer badge. Sent only to operators; a reporter already knows what they
   * pay for.
   */
  reporterPlan?: string;
  reporterStatus?: string;
  /** Operator tags (lowercase slugs). Always present, possibly empty. */
  tags: string[];
  /** Id of the report this one was merged into. */
  duplicateOf?: string;
  /** How many other reports were merged into this one. */
  duplicateCount: number;
}

export interface AdminFeedbackListParams {
  start?: number;
  end?: number;
  status?: FeedbackStatus;
  kind?: FeedbackKind;
  app?: FeedbackApp;
  priority?: FeedbackPriority;
  q?: string;
  unresolved?: boolean;
  /** Only threads whose last reply came from the reporter — the ball is with us. */
  awaiting?: boolean;
  /**
   * Splits the queue: `true` is the team's own tasks, `false` is customer
   * feedback only, omitted is everything. Tri-state on purpose — a boolean
   * with a default would make "show me both" unreachable.
   */
  internal?: boolean;
  /** Assigned operator's profile id, or `me` for the caller. */
  assignee?: string;
  /** One operator tag. */
  tag?: string;
  /** `type:id`, e.g. `problem:two-sum` — feedback about one thing. `type:` alone matches the whole type. */
  target?: string;
  /** Inclusive YYYY-MM-DD bounds on the filing date. */
  since?: string;
  until?: string;
}

export interface AdminFeedbackPatch {
  status?: FeedbackStatus;
  priority?: FeedbackPriority;
  /**
   * Re-classification. A reporter picks the closest chip to what they felt,
   * which is often not the one triage would pick. Patching `kind` away from
   * `bug` clears the severity server-side.
   */
  kind?: FeedbackKind;
  severity?: FeedbackSeverity | '';
  /** Empty string clears the assignment. */
  assigneeProfileId?: string;
  adminNote?: string;
  resolution?: string;
  /** Moves a row between the customer and internal queues. */
  isInternal?: boolean;
  /** Replaces the whole tag set; the server slugs and dedupes it. */
  tags?: string[];
  /**
   * Email the reporter when this patch moves the ticket to planned, in
   * progress, or a closed status. Not stored. Internal tasks never mail.
   */
  notifyReporter?: boolean;
}

/** POST /api/admin/feedback/bulk result. */
export interface AdminFeedbackBulkResult {
  updated: AdminFeedbackRecord[];
  missing: string[];
  failed: string[];
}

/** One entry of GET /api/admin/feedback/{id}/activity, oldest first. */
export interface FeedbackActivity {
  at: string;
  /** created | update | merge | reply | rated | delete | … */
  kind: string;
  actor?: string;
  summary: string;
  changes?: { field: string; from: string; to: string }[];
}

/** A canned answer for the reply composer. `{{name}}` and `{{reference}}` are filled in client-side. */
export interface FeedbackSavedReply {
  id: string;
  title: string;
  body: string;
  useCount: number;
  updatedAt: string;
}

export interface FeedbackTagCount {
  tag: string;
  /** Open reports carrying the tag. */
  count: number;
}

export interface FeedbackTargetCount {
  type: string;
  id: string;
  label: string;
  open: number;
  total: number;
}

export interface FeedbackDailyCount {
  day: string;
  count: number;
}

export interface AdminFeedbackStats {
  total: number;
  open: number;
  last7Days: number;
  byStatus: Record<string, number>;
  byKind: Record<string, number>;
  byApp: Record<string, number>;
  byPriority: Record<string, number>;
  /** How many of `total` came from the team's own task form. */
  internal?: number;
  /** 14 points, newest last, dense (days with no submissions are zeros). */
  daily: FeedbackDailyCount[];
  /** Reporter satisfaction over the last 90 days; `average` is null with no ratings. */
  csat?: { count: number; average: number | null; positive: number };
  /** Content with the most open feedback. */
  topTargets?: FeedbackTargetCount[];
  /** Busiest operator tags on open reports. */
  topTags?: FeedbackTagCount[];
}

export const FEEDBACK_STATUSES: readonly FeedbackStatus[] = [
  'new',
  'triaged',
  'planned',
  'in_progress',
  'resolved',
  'declined',
  'duplicate',
];

export const FEEDBACK_PRIORITIES: readonly FeedbackPriority[] = ['low', 'normal', 'high', 'urgent'];

export const FEEDBACK_APPS: readonly FeedbackApp[] = ['pad', 'jobs', 'games', 'company', 'admin'];

export const FEEDBACK_KINDS: readonly FeedbackKind[] = [
  'bug',
  'idea',
  'improvement',
  'praise',
  'question',
  'refund',
  'other',
];

export const FEEDBACK_SEVERITIES: readonly FeedbackSeverity[] = [
  'low',
  'medium',
  'high',
  'critical',
];

export const FEEDBACK_CAPTURE_STATUSES: readonly FeedbackCaptureStatus[] = [
  'new',
  'triaged',
  'planned',
  'in_progress',
];

const STATUS_LABELS: Record<FeedbackStatus, string> = {
  new: 'New',
  triaged: 'Triaged',
  planned: 'Planned',
  in_progress: 'In progress',
  resolved: 'Resolved',
  declined: 'Declined',
  duplicate: 'Duplicate',
};

const KIND_LABELS: Record<FeedbackKind, string> = {
  bug: 'Bug',
  idea: 'Idea',
  improvement: 'Improvement',
  praise: 'Praise',
  question: 'Question',
  refund: 'Refund request',
  other: 'Other',
};

export function feedbackStatusLabel(status: string): string {
  return STATUS_LABELS[status as FeedbackStatus] ?? status;
}

export function feedbackKindLabel(kind: string): string {
  return KIND_LABELS[kind as FeedbackKind] ?? kind;
}

/**
 * Severity in the words a person would use, not the enum. Shared by the report
 * form and the triage console so the same value never reads as "Blocking" in
 * one place and "high" in the other.
 */
const SEVERITY_LABELS: Record<FeedbackSeverity, string> = {
  low: 'Minor',
  medium: 'Annoying',
  high: 'Blocking',
  critical: 'Data loss',
};

export function feedbackSeverityLabel(severity: string): string {
  return SEVERITY_LABELS[severity as FeedbackSeverity] ?? severity;
}

const PRIORITY_LABELS: Record<FeedbackPriority, string> = {
  low: 'Low',
  normal: 'Normal',
  high: 'High',
  urgent: 'Urgent',
};

export function feedbackPriorityLabel(priority: string): string {
  return PRIORITY_LABELS[priority as FeedbackPriority] ?? priority;
}

/** Statuses that still need someone to act. Mirrors the Go `closedStatuses` set. */
export function isFeedbackOpen(status: string): boolean {
  return status !== 'resolved' && status !== 'declined' && status !== 'duplicate';
}
