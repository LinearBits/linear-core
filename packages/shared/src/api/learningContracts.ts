import type * as Wire from './_generated/learning';
import type { AssertWire, SameFields } from './wireParity';

export const LEARNING_CONTRACT_VERSION = 1 as const;
export const LEARNING_AI_POLICY_VERSION = 'learning-ai-v1' as const;

export type LearningContractVersion = typeof LEARNING_CONTRACT_VERSION;
export type CurriculumRole = 'core' | 'practice' | 'reference' | 'assessment';

export interface Assignment {
  contractVersion: LearningContractVersion;
  id: string;
  learnerId: string;
  title: string;
  itemIds: string[];
  assignedAt: string;
  dueAt?: string;
  status: 'assigned' | 'in_progress' | 'completed' | 'cancelled';
  createdBy: string;
  createdByName?: string;
  updatedAt: string;
}

export type CoachingScope = 'progress' | 'assessments' | 'reviews' | 'assignments' | 'notes';

export interface LearnerSnapshot {
  contractVersion: LearningContractVersion;
  learnerId: string;
  learnerName: string;
  generatedAt: string;
  sharing: {
    educatorId: string;
    educatorName?: string;
    grantedAt?: string;
    updatedAt?: string;
    scopes: CoachingScope[];
  };
  completedItemIds: string[];
  reviewBacklog: number;
  skills: Array<{
    skillId: string;
    masteryPct: number;
    evidenceCount: number;
    lastPracticedAt?: string;
  }>;
  evidenceTimeline: LearningEvidence[];
}

export interface LearningEvidence {
  id: string;
  kind: 'lesson_read' | 'practice' | 'assessment' | 'review';
  itemId: string;
  occurredAt: string;
  scorePct?: number;
  mastered?: boolean;
  dueAt?: string;
}

export interface LearnerSharingGrant {
  educatorId: string;
  educatorName?: string;
  grantedAt?: string;
  updatedAt?: string;
  scopes: CoachingScope[];
}

export interface EligibleEducator {
  id: string;
  displayName: string;
}

export interface EducatorLearner {
  id: string;
  displayName: string;
  sharingScopes: CoachingScope[];
}

export interface CoachingNote {
  contractVersion: LearningContractVersion;
  id: string;
  learnerId: string;
  educatorId: string;
  body: string;
  createdAt: string;
  updatedAt: string;
}

export interface EducatorLearnerDetail {
  contractVersion: LearningContractVersion;
  learner: EducatorLearner;
  sharing: LearnerSharingGrant;
  assignments: Assignment[];
  assignmentsNextCursor?: string;
  snapshot?: LearnerSnapshot;
  coachingNotes: CoachingNote[];
  coachingNotesNextCursor?: string;
}

export interface TopicInsight {
  contractVersion: LearningContractVersion;
  courseId: string;
  topicId: string;
  generatedAt: string;
  learnerCount: number;
  completionPct: number;
  checkpointPassPct?: number;
  weakSkillIds: string[];
}

export type ContentValidationCode =
  | 'missing_foundation_lesson'
  | 'missing_core_practice'
  | 'missing_checkpoint'
  | 'missing_learning_objectives'
  | 'broken_prerequisite'
  | 'missing_skill_binding'
  | 'invalid_pass_threshold'
  | 'unpublished_required_item';

export interface ContentValidationIssue {
  code: ContentValidationCode;
  severity: 'error' | 'warning';
  courseId: string;
  topicId?: string;
  itemId?: string;
  message: string;
}

export interface ContentValidationResult {
  contractVersion: LearningContractVersion;
  generatedAt: string;
  courseId: string;
  status: 'healthy' | 'needs_attention' | 'blocked';
  requiredItems: number;
  issues: ContentValidationIssue[];
}

export type LearningEventSource =
  'lesson' | 'practice' | 'quiz' | 'run' | 'reflect' | 'review' | 'checkpoint' | 'recommendation';

/**
 * Privacy-safe telemetry envelope. Identity is intentionally absent: the
 * server derives it from the authenticated session. Free-form text, source
 * code, notes, reflections, keystrokes, and clipboard contents are not fields.
 */
export interface LearningEvent {
  contractVersion: LearningContractVersion;
  eventId: string;
  sessionId: string;
  occurredAt: string;
  itemId: string;
  skillIds: string[];
  source: LearningEventSource;
  contentVersion: string;
  /** Required by POST /api/progress/attempts; false = non-success / non-graded. */
  correct: boolean;
  scorePct?: number;
  durationMs?: number;
  confidence?: 1 | 2 | 3 | 4 | 5;
  hintCount?: number;
  /** Highest Socratic hint level reached during the attempt (1-3). */
  hintLevelReached?: number;
  /** Number of canonical test runs executed during the attempt. */
  testRunCount?: number;
  /** Idle time (ms) observed before completion; a struggle signal. */
  idleMs?: number;
  recommendationId?: string;
  recommendationAction?: 'impression' | 'started' | 'dismissed' | 'feedback';
  recommendationFeedback?: RecommendationFeedback;
  policyVersion: string;
}

/** Per-skill mastery estimate. `source` records how masteryPct was derived. */
export interface SkillMastery {
  skillId: string;
  masteryPct: number;
  evidenceCount: number;
  source: 'statistical' | 'ml_difficulty' | 'blended';
}

export interface SkillMasteryResponse {
  contractVersion: LearningContractVersion;
  generatedAt: string;
  policyVersion: string;
  skills: SkillMastery[];
}

/** One semantic "learn next" neighbor from content embeddings. */
export interface SimilarItem {
  itemId: string;
  title: string;
  score: number;
}

/** Server emits overdue_review | weak_skill | coverage; guest/local may still use the others. */
export type RecommendationReasonCode =
  'overdue_review' | 'weak_skill' | 'coverage' | 'prerequisite_repair' | 'next_core_activity';

export type RecommendationFeedback = 'helpful' | 'not_helpful' | 'too_easy' | 'too_hard';

export interface LearningRecommendation {
  contractVersion: LearningContractVersion;
  id: string;
  itemId: string;
  title: string;
  reasonCode: RecommendationReasonCode;
  reason: string;
  policyVersion: string;
  dismissible: true;
  feedbackOptions: RecommendationFeedback[];
}

/**
 * Session generation wire contract — shared by the Go server (authoritative)
 * and the TS guest fallback. Both runtimes implement the same deterministic
 * algorithm; identical inputs must produce identical drafts.
 */
export type SessionReasonCode = 'warmup' | 'overdue_review' | 'weak_skill' | 'coverage' | 'stretch';

export interface SessionRequest {
  /** Clamped to [15, 120]; out-of-range values warn 'budget_clamped'. */
  budgetMinutes: number;
  /** Canonical category ids; unknown ids are dropped ('focus_unknown' when none survive). */
  focusCategories?: string[];
  /** Required determinism seed, e.g. `${userId}:${yyyy-mm-dd}:${regen}`. */
  seed: string;
  /** Epoch ms — generators never read a clock. */
  now: number;
}

export interface SessionCandidate {
  itemId: string;
  categoryId: string;
  difficulty?: 'Easy' | 'Medium' | 'Hard';
  estimatedMinutes?: number;
  skillIds: string[];
  prereqItemIds: string[];
  sortOrder: number;
}

export interface SessionItemProgress {
  attempts: number;
  mastered: boolean;
  /** Epoch ms of the most recent attempt. */
  lastAttemptAt?: number;
  lastCorrect?: boolean;
}

export interface SessionSignals {
  /** Ascending due order. */
  dueReviewItemIds: string[];
  /** Integer 0..100 per skill id. */
  masteryBySkill: Record<string, number>;
  progressByItem: Record<string, SessionItemProgress>;
}

export type SessionWarning =
  | 'budget_clamped'
  | 'focus_unknown'
  | 'relaxed_recent'
  | 'relaxed_locked'
  | 'relaxed_mastered'
  | 'focus_relaxed'
  | 'underfilled'
  | 'overflow'
  | 'pool_exhausted';

export interface SessionDraftItem {
  itemId: string;
  categoryId: string;
  difficulty: 'Easy' | 'Medium' | 'Hard';
  estimatedMinutes: number;
  reason: SessionReasonCode;
}

export interface SessionDraft {
  policyVersion: 'session-deterministic-v1' | 'session-learned-rank-v1';
  seed: string;
  budgetMinutes: number;
  totalMinutes: number;
  items: SessionDraftItem[];
  /** First-appearance order over `items`. */
  categoryCoverage: Array<{ categoryId: string; count: number }>;
  warnings: SessionWarning[];
}

export type LearningAIMode =
  | 'socratic_hint'
  | 'wrong_answer_explanation'
  | 'quiz_me'
  | 'test_feedback'
  | 'review_brief'
  | 'concept_explanation'
  | 'worked_example'
  | 'invariant_check'
  | 'edge_case_probe'
  | 'complexity_coach'
  | 'approach_compare'
  | 'debug_strategy'
  | 'recall_drill'
  | 'teach_back'
  | 'study_plan'
  | 'solution_review'
  | 'lesson_draft'
  | 'quiz_draft'
  | 'curriculum_gap'
  | 'assignment_draft'
  | 'misconception_summary';

export interface LearningAIRequest {
  requestId: string;
  optIn: boolean;
  mode: LearningAIMode;
  itemId: string;
  prompt?: string;
  hintLevel?: number;
  forceRefresh?: boolean;
}

export interface LearningAICitation {
  id: string;
  title: string;
  url?: string;
}

export interface LearningAIResponse {
  contractVersion: LearningContractVersion;
  requestId: string;
  mode: LearningAIMode;
  text: string;
  citations: LearningAICitation[];
  fallback: boolean;
  fallbackReason?:
    'not_opted_in' | 'not_grounded' | 'quota_exceeded' | 'solution_leakage' | 'unavailable';
  policyVersion: typeof LEARNING_AI_POLICY_VERSION;
  canPublish: false;
  canCertifyMastery: false;
  canGradeHighStakes: false;
  quotaRemaining: number;
  historyId?: string;
  cacheSource?: 'account' | 'shared';
  audit: {
    policyVersion: typeof LEARNING_AI_POLICY_VERSION;
    provider: string;
    requestedAt: string;
  };
}

export interface LearningAIHistoryEntry {
  id: string;
  itemId: string;
  mode: LearningAIMode;
  hintLevel?: number;
  text: string;
  citations: LearningAICitation[];
  policyVersion: typeof LEARNING_AI_POLICY_VERSION;
  provider: string;
  createdAt: string;
}

export interface LearningAIHistoryResponse {
  entries: LearningAIHistoryEntry[];
}

export type LearningEvaluationMetric =
  | 'delayed_recall'
  | 'checkpoint_lift'
  | 'time_to_mastery'
  | 'review_completion'
  | 'calibration'
  | 'accessibility_group_parity'
  | 'latency'
  | 'cost'
  | 'grounding'
  | 'solution_leakage';

export interface StatisticalPersonalizationPolicy {
  policyVersion: string;
  skillMastery: {
    minScoredEventsPerSkill: number;
    minLearnersPerSkill: number;
  };
  itemCalibration: {
    minAttemptsPerItem: number;
    minLearnersPerItem: number;
  };
  contextualRecommendations: {
    minImpressions: number;
    requireAdequatePower: boolean;
  };
  fineTuning: {
    minPrivacyClearedTeacherReviewedExamples: number;
  };
  evaluationMetrics: readonly LearningEvaluationMetric[];
  prohibitedOptimizationMetrics: readonly ['session_length'];
}

export const STATISTICAL_PERSONALIZATION_POLICY = {
  policyVersion: 'statistical-personalization-v1',
  skillMastery: {
    minScoredEventsPerSkill: 500,
    minLearnersPerSkill: 100,
  },
  itemCalibration: {
    minAttemptsPerItem: 200,
    minLearnersPerItem: 50,
  },
  contextualRecommendations: {
    minImpressions: 10_000,
    requireAdequatePower: true,
  },
  fineTuning: {
    minPrivacyClearedTeacherReviewedExamples: 5_000,
  },
  evaluationMetrics: [
    'delayed_recall',
    'checkpoint_lift',
    'time_to_mastery',
    'review_completion',
    'calibration',
    'accessibility_group_parity',
    'latency',
    'cost',
    'grounding',
    'solution_leakage',
  ],
  prohibitedOptimizationMetrics: ['session_length'],
} as const satisfies StatisticalPersonalizationPolicy;

/**
 * Fails to compile when a type above and the Go struct it restates
 * (backend/internal/domains/learning/learning/contracts.go, generated into ./_generated/learning)
 * stop naming the same fields, or when Go emits a reason code this union lacks.
 */
export type LearningWireParity = AssertWire<
  [
    SameFields<Assignment, Wire.Assignment>,
    SameFields<LearnerSnapshot, Wire.LearnerSnapshot>,
    SameFields<LearnerSnapshot['sharing'], Wire.LearnerSharing>,
    SameFields<LearnerSnapshot['skills'][number], Wire.LearnerSkillSnapshot>,
    SameFields<LearningEvidence, Wire.LearningEvidence>,
    SameFields<LearnerSharingGrant, Wire.LearnerSharing>,
    SameFields<EducatorLearner, Wire.CoachingPeer>,
    SameFields<CoachingNote, Wire.CoachingNote>,
    SameFields<EducatorLearnerDetail, Wire.EducatorLearnerDetail>,
    SameFields<LearningEvent, Wire.LearningEvent>,
    SameFields<LearningRecommendation, Wire.LearningRecommendation>,
    Wire.RecommendationReasonCode extends RecommendationReasonCode ? true : never,
  ]
>;
