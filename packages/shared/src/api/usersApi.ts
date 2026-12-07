import type { PageDocument } from '../blocks/types';
import { platformFetchStatus, requireDocument } from './client';

/**
 * Curated free set, served alongside the feature flags so practice gates
 * resolve on first paint. Mirrors `freeaccess.Settings` in the Go service plus
 * the ordered item list; `enabled` is false whenever the list is empty, so a
 * config that arrives before the list is seeded never withholds practice.
 */
export type SiteFreeAccessConfig = {
  enabled?: boolean;
  guestTasteCount?: number;
  itemIds?: string[];
  /**
   * Whether the legacy first-problem-per-chapter allowance still applies under
   * the curated list and the rules. True makes a published policy a strict
   * widening of the free tier.
   */
  keepStarterProblems?: boolean;
  /** Category rules, unioned with the curated list. */
  rules?: SiteFreeAccessRules;
};

/**
 * Free-tier policy expressed by category rather than by id — "every Easy
 * problem", "the whole System Design chapter". Published as rules rather than
 * as an expanded id list because the app already holds the catalog, and a
 * materialized list would be stale the moment a problem is added or re-rated.
 */
export type SiteFreeAccessRules = {
  /** Difficulties free in every course. */
  difficulties?: string[];
  /** Courses free whole, at every difficulty. */
  courseIds?: string[];
  /** Single cells of the course × difficulty grid; unioned with `difficulties`. */
  courseDifficulties?: Record<string, string[]>;
  /** Whether rule matches are practiceable while signed out. */
  guestPreview?: boolean;
  /**
   * Display titles for `courseIds`, resolved by the server. They ride along
   * because the surfaces that state the policy in a sentence (/pricing, the
   * landing band) render without the catalog loaded.
   */
  courseTitles?: Record<string, string>;
};

export type SiteAnnouncementTone = 'info' | 'warning' | 'success';

/**
 * Operator banner across the learner shell. `id` keys the dismissal, so a new
 * announcement is seen even by a learner who dismissed the previous one.
 */
export type SiteAnnouncement = {
  enabled?: boolean;
  id?: string;
  message?: string;
  href?: string;
  tone?: SiteAnnouncementTone;
  dismissible?: boolean;
};

/** How the Jobs board lays out results for a viewer with no saved preference. */
export type JobsBoardView = 'list' | 'grid';

/** The Jobs board's opening sort for a viewer with no saved preference. */
export type JobsBoardSort = 'fresh' | 'relevance' | 'posted' | 'salary' | 'ghost' | 'company';

/**
 * Operator settings for the Jobs module (Site Config → Jobs). Every field is
 * optional on the wire; `normalizeJobsSiteConfig` in linear-learn fills the
 * defaults.
 */
export type SiteJobsConfig = {
  /** Linear Job Companion marketplace listings; https on that store's host, or empty. */
  extensionStores?: { chrome?: string; edge?: string; firefox?: string; safari?: string };
  defaultView?: JobsBoardView;
  defaultSort?: JobsBoardSort;
  /** Role-category ids shown as the Jobs Home "Browse" chips, in this order; `[]` shows all. */
  featuredRoles?: string[];
};

export type SiteConfig = {
  featureFlags?: Record<string, boolean>;
  learningReminders?: { available: boolean };
  homeHeroPageSlug?: string;
  hubDefaultTab?: string;
  maintenance?: { enabled?: boolean; message?: string };
  freeAccess?: SiteFreeAccessConfig;
  announcement?: SiteAnnouncement;
  /**
   * Solution languages every viewer reads (lowercase ids, e.g. `["go"]`). The
   * server strips the rest for viewers without `extra_solutions`; the client
   * reads this only to name what a plan adds.
   */
  freeSolutionLanguages?: string[];
  /**
   * Catalog item ids the Library lists first, in this order, ahead of its
   * Recommended order. Absent means the built-in default; `[]` means none.
   */
  libraryPins?: string[];
  /**
   * The counsel-reviewed terms stamp (migration 288). `version` is what a new
   * acceptance records; a member whose `terms_version` differs is re-prompted.
   */
  legalTerms?: { version?: string; reviewedAt?: string };
  jobs?: SiteJobsConfig;
};

export type PageRecord = {
  id: string;
  slug: string;
  title: string;
  summary: string;
  content: PageDocument;
  published: boolean;
  created_at?: string;
  updated_at?: string;
};

export type PageCreateInput = Pick<PageRecord, 'slug' | 'title' | 'content'> &
  Partial<Pick<PageRecord, 'summary'>>;

export type PageUpdateInput = Pick<PageRecord, 'slug' | 'title' | 'summary' | 'content'> & {
  updated_at: string;
};

export async function getPublicPage(slug: string): Promise<PageRecord | null> {
  const res = requireDocument(
    await platformFetchStatus<PageRecord>(`/api/pages/${encodeURIComponent(slug)}`),
    ['slug', 'title', 'content'],
  );
  if (res.ok) return res.data;
  if (res.status === 404) return null;
  throw new Error(res.error);
}
