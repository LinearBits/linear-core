/**
 * Client names for the Pad API wire types.
 *
 * The shapes are generated from the Go structs the server marshals
 * (`./_generated`, written by `npm --prefix web run build-api-types`).
 * This file renames them and states, field by field, where client code reads a
 * narrower or looser shape than the wire. Never re-declare a wire field here:
 * change the Go struct and regenerate.
 */
import type {
  ContentCheckpoint,
  ContentChoice,
  ContentCourse,
  ContentItem,
  ContentItemRevision,
  ContentProblem,
  ContentQuestion,
  ContentTopic,
} from './_generated/content';
import type { UnlockHint } from './_generated/entitlement';
import type { AssertWire, NeverNull } from './wireParity';
import type { Profile as WireProfile } from './_generated/profile';

/** `Omit` that rejects a key the wire type does not have, so a renamed Go field stops compiling. */
export type Without<Wire, Keys extends keyof Wire> = Omit<Wire, Keys>;

/**
 * Marks keys the Go struct sends on every response as optional for readers.
 * The readers of these types also take persisted snapshots and partial
 * payloads, and were written not to rely on the keys named.
 */
export type OptionalOnRead<Wire, Keys extends keyof Wire> = Omit<Wire, Keys> &
  Partial<Pick<Wire, Keys>>;

export type ProfileId = string;

export type PlanId = 'free' | 'starter' | 'pro';

/**
 * Go's profile.Profile sends these five keys on every response. They stay
 * optional because the session and admin readers were written to cope without
 * them (`account_status ?? 'active'`), and their tests pin that.
 */
export type Profile = OptionalOnRead<
  WireProfile,
  'personal_room_code' | 'is_admin' | 'plan_id' | 'subscription_status' | 'account_status'
>;

/** Go types `access` as a string; "read" (entitlement.AccessRead) is the only value it sets. */
export interface ApiContentUnlockHint extends Without<UnlockHint, 'access'> {
  access?: 'read';
}

export interface ApiContentItem extends OptionalOnRead<
  Without<ContentItem, 'unlock'>,
  | 'curriculumRole'
  | 'requiredForCompletion'
  | 'skillIds'
  | 'learningObjectives'
  | 'contentVersion'
  | 'published'
  | 'sortOrder'
> {
  unlock?: ApiContentUnlockHint;
}

/** `snapshot` is raw JSON on the wire; the server stores the item row, a JSON object. */
export interface ApiContentItemRevision extends Without<ContentItemRevision, 'snapshot'> {
  snapshot: Record<string, unknown>;
}

export interface ApiContentTopic extends OptionalOnRead<
  Without<ContentTopic, 'unlock' | 'items'>,
  'sortOrder'
> {
  unlock?: ApiContentUnlockHint;
  items: ApiContentItem[];
}

export interface ApiContentCourse extends OptionalOnRead<
  Without<ContentCourse, 'unlock' | 'topics' | 'unplacedItems'>,
  'sortOrder'
> {
  unlock?: ApiContentUnlockHint;
  topics: ApiContentTopic[];
  unplacedItems?: ApiContentItem[];
}

export interface ApiContentChoice extends OptionalOnRead<ContentChoice, 'sortOrder'> {
  /** Not on the Go struct, so the API never sends it; quizFromApi still reads it. */
  code?: string;
}

export interface ApiContentQuestion extends OptionalOnRead<
  Without<ContentQuestion, 'choices' | 'difficulty'>,
  'sortOrder'
> {
  choices: ApiContentChoice[];
  /** Go types this as a string and documents the three tiers. */
  difficulty?: 'Easy' | 'Medium' | 'Hard';
  /** Not on the Go struct, so the API never sends it; quizFromApi and the editor still read it. */
  promptCode?: string;
  /** Not on the Go struct, so the API never sends it; quizFromApi still reads it. */
  language?: string;
}

/**
 * A checkpoint the viewer cannot open is answered with its id, course, title,
 * `locked`, `unlock` and no questions (handleContentCheckpoint), so `passPct`
 * and `contentVersion` are absent on that response.
 */
export interface ApiContentCheckpoint extends OptionalOnRead<
  Without<ContentCheckpoint, 'questions'>,
  'passPct' | 'contentVersion'
> {
  questions: ApiContentQuestion[];
}

/** The four arrays re-declared above with client element types are never null on the wire. */
export type ContentWireArrays = AssertWire<
  [
    NeverNull<ContentTopic['items']>,
    NeverNull<ContentCourse['topics']>,
    NeverNull<ContentQuestion['choices']>,
    NeverNull<ContentCheckpoint['questions']>,
  ]
>;

/**
 * `tags`, `solutions`, `quiz` and `animations` are null, not empty, on a
 * problem the viewer cannot open (stripProblemGatedFields in
 * backend/internal/domains/learning/content/paywall_problem.go).
 */
export interface ApiContentProblem extends OptionalOnRead<
  Without<ContentProblem, 'unlock' | 'quiz'>,
  'animations'
> {
  unlock?: ApiContentUnlockHint;
  quiz: ApiContentQuestion[] | null;
}

export type {
  ContentPatternQuest as ApiContentPatternQuest,
  ContentSolution as ApiContentSolution,
  ProblemAnimation as ApiProblemAnimation,
} from './_generated/content';

export type ContentWriteResult<T> = { ok: true; data: T } | { ok: false; error: string };
