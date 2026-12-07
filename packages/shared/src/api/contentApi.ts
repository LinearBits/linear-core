import type {
  ApiContentCourse,
  ApiContentItem,
  ApiContentProblem,
  ApiContentQuestion,
  ApiContentItemRevision,
  ApiContentTopic,
  ApiContentPatternQuest,
  ContentWriteResult,
} from './types';
import { platformAuthRequest, platformFetch, requireWriteDocument } from './client';
import { hasRequiredKeys } from './request';

export type {
  ApiContentChoice,
  ApiContentCheckpoint,
  ApiContentCourse,
  ApiContentItem,
  ApiContentProblem,
  ApiContentQuestion,
  ApiContentSolution,
  ApiContentTopic,
  ApiContentPatternQuest,
  ApiProblemAnimation,
  ContentWriteResult,
  Profile,
  PlanId,
} from './types';

export { apiServerHttpBase, publicAppUrl, adminAppUrl, gamesAppUrl } from './config';
export {
  platformFetch,
  platformAuthRequest,
  isArcadeConfigured,
  resetPlatformConfiguredCache,
} from './client';

export type ApiBrowseTrack = {
  id: string;
  title: string;
  summary: string;
  icon: string;
  sortOrder?: number;
  categoryIds: string[];
};

export type ApiBrowseCategory = {
  id: string;
  title: string;
  summary?: string;
  description?: string;
  icon?: string;
  sortOrder?: number;
  itemMode: 'problems' | 'curriculum';
  curriculumContract: 'teach-practice-assess' | 'lesson-only';
  sources: Array<{ courseId: string; topicIds?: string[] }>;
  archived?: boolean;
};

export type ApiBrowseTaxonomy = {
  tracks: ApiBrowseTrack[];
  categories: ApiBrowseCategory[];
};

export type ApiPatternCard = {
  id: string;
  title: string;
  idea: string;
  whenToUse: string;
  complexity: string;
  realWorld: string;
  interviewTip: string;
  pitfall?: string;
  tradeoff?: string;
  sortOrder?: number;
  archived?: boolean;
};

export type ApiContentCatalogSummary = {
  courses: number;
  problems: number;
};

export async function pullContentBrowse(): Promise<ApiBrowseTaxonomy | null> {
  return platformFetch('/api/content/browse', { cache: 'no-store' });
}

export async function pullAdminContentBrowse(): Promise<ApiBrowseTaxonomy | null> {
  return platformFetch('/api/content/admin/browse', { cache: 'no-store' });
}

export async function pullContentPatterns(): Promise<ApiPatternCard[] | null> {
  return platformFetch('/api/content/patterns', { cache: 'no-store' });
}

export async function pullAdminContentPatterns(): Promise<ApiPatternCard[] | null> {
  return platformFetch('/api/content/admin/patterns', { cache: 'no-store' });
}

export async function pullContentCatalog(): Promise<ApiContentCourse[] | null> {
  return platformFetch<ApiContentCourse[]>('/api/content/catalog');
}

export async function pullContentItem(id: string): Promise<ApiContentItem | null> {
  return platformFetch<ApiContentItem>(`/api/content/items/${encodeURIComponent(id)}`);
}

export async function pullContentPatternQuests(): Promise<ApiContentPatternQuest[] | null> {
  return platformFetch<ApiContentPatternQuest[]>('/api/content/pattern-quests');
}

export async function pullAdminContentCatalog(): Promise<ApiContentCourse[] | null> {
  return platformFetch<ApiContentCourse[]>('/api/content/admin/catalog');
}

export async function pullAdminContentCatalogSummary(): Promise<ApiContentCatalogSummary | null> {
  return platformFetch<ApiContentCatalogSummary>('/api/content/admin/catalog-summary');
}

/**
 * The handler always writes `solutions`, `quiz`, and `animations` on a 200
 * (empty arrays when there are none). A body missing one of them is a
 * dropped response, not a problem with no solutions — installing it would
 * seed the editor blank and mark it loaded, so the next save would delete
 * the solutions, quiz questions, and clips that are still stored server-side.
 * See Learn infra flaw audit items 197 and 200.
 */
const REQUIRED_PROBLEM_KEYS: (keyof ApiContentProblem)[] = ['solutions', 'quiz', 'animations'];

export async function pullAdminContentProblem(id: string): Promise<ApiContentProblem | null> {
  const data = await platformFetch<ApiContentProblem>(
    `/api/content/admin/problems/${encodeURIComponent(id)}`,
  );
  return hasRequiredKeys(data, REQUIRED_PROBLEM_KEYS) ? data : null;
}

/**
 * AdminContentItems (the catalog tree) omits `lessonBody` on purpose — it is
 * large and the tree does not need it. A reading/quiz item's editor must call
 * this per-item read and see it succeed before it seeds a lesson body draft
 * or allows Save; otherwise the tree's own missing field reads as "no lesson
 * yet" and an operator's next save overwrites real stored content with an
 * empty or from-scratch draft. `id` and `kind` are never omitted by the
 * handler, so their absence — unlike `lessonBody`, which is genuinely absent
 * for an unauthored item — means the response itself was dropped or truncated.
 * See Learn infra flaw audit item 198.
 */
const REQUIRED_ITEM_KEYS: (keyof ApiContentItem)[] = ['id', 'kind'];

export async function pullAdminContentItem(id: string): Promise<ApiContentItem | null> {
  const data = await platformFetch<ApiContentItem>(
    `/api/content/admin/items/${encodeURIComponent(id)}`,
  );
  return hasRequiredKeys(data, REQUIRED_ITEM_KEYS) ? data : null;
}

async function writeJson<T>(
  path: string,
  method: 'POST' | 'PUT' | 'DELETE',
  body?: unknown,
): Promise<ContentWriteResult<T>> {
  return platformAuthRequest<T>(path, {
    method,
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
  });
}

export async function createCourse(body: Record<string, unknown>) {
  return writeJson<ApiContentCourse>('/api/content/courses', 'POST', body);
}
export async function importContentRows<T extends { type: string; id: string; title: string }>(
  rows: T[],
) {
  return platformAuthRequest<{ created: number }>('/api/content/admin/import', {
    method: 'POST',
    body: JSON.stringify({ rows }),
  });
}
export async function updateCourse(id: string, body: Record<string, unknown>) {
  return writeJson<ApiContentCourse>(`/api/content/courses/${encodeURIComponent(id)}`, 'PUT', body);
}
export async function deleteCourse(id: string) {
  return writeJson<{ ok: boolean }>(`/api/content/courses/${encodeURIComponent(id)}`, 'DELETE');
}
export async function archiveCourse(id: string) {
  return writeJson<{ ok: boolean }>(
    `/api/content/courses/${encodeURIComponent(id)}/archive`,
    'POST',
  );
}
export async function unarchiveCourse(id: string) {
  return writeJson<{ ok: boolean }>(
    `/api/content/courses/${encodeURIComponent(id)}/unarchive`,
    'POST',
  );
}

export async function createTopic(body: Record<string, unknown>) {
  return writeJson<ApiContentTopic>('/api/content/topics', 'POST', body);
}
export async function updateTopic(id: string, body: Record<string, unknown>) {
  return writeJson<ApiContentTopic>(`/api/content/topics/${encodeURIComponent(id)}`, 'PUT', body);
}
export async function deleteTopic(id: string) {
  return writeJson<{ ok: boolean }>(`/api/content/topics/${encodeURIComponent(id)}`, 'DELETE');
}
export async function archiveTopic(id: string) {
  return writeJson<{ ok: boolean }>(
    `/api/content/topics/${encodeURIComponent(id)}/archive`,
    'POST',
  );
}
export async function unarchiveTopic(id: string) {
  return writeJson<{ ok: boolean }>(
    `/api/content/topics/${encodeURIComponent(id)}/unarchive`,
    'POST',
  );
}

export async function createItem(body: Record<string, unknown>) {
  return writeJson<ApiContentItem>('/api/content/items', 'POST', body);
}
export async function updateItem(id: string, body: Record<string, unknown>) {
  return writeJson<ApiContentItem>(`/api/content/items/${encodeURIComponent(id)}`, 'PUT', body);
}
export async function deleteItem(id: string) {
  return writeJson<{ ok: boolean }>(`/api/content/items/${encodeURIComponent(id)}`, 'DELETE');
}
export async function archiveItem(id: string) {
  return writeJson<{ ok: boolean }>(`/api/content/items/${encodeURIComponent(id)}/archive`, 'POST');
}
export async function unarchiveItem(id: string) {
  return writeJson<{ ok: boolean }>(
    `/api/content/items/${encodeURIComponent(id)}/unarchive`,
    'POST',
  );
}
export async function reorderItem(id: string, delta: -1 | 1) {
  return writeJson<ApiContentItem>(`/api/content/items/${encodeURIComponent(id)}/reorder`, 'POST', {
    delta,
  });
}

export async function publishItem(id: string) {
  return writeJson<ApiContentItem>(`/api/content/items/${encodeURIComponent(id)}/publish`, 'POST');
}

export async function unpublishItem(id: string) {
  return writeJson<ApiContentItem>(
    `/api/content/items/${encodeURIComponent(id)}/unpublish`,
    'POST',
  );
}

export async function pullAdminContentItemRevisions(
  id: string,
): Promise<ApiContentItemRevision[] | null> {
  const response = await platformFetch<{ revisions: ApiContentItemRevision[] }>(
    `/api/content/admin/items/${encodeURIComponent(id)}/revisions`,
  );
  return response?.revisions ?? null;
}

export async function createProblem(body: Record<string, unknown>) {
  const res = await writeJson<ApiContentProblem>('/api/content/problems', 'POST', body);
  return requireWriteDocument(res, REQUIRED_PROBLEM_KEYS);
}
export async function updateProblem(id: string, body: Record<string, unknown>) {
  const res = await writeJson<ApiContentProblem>(
    `/api/content/problems/${encodeURIComponent(id)}`,
    'PUT',
    body,
  );
  // A save whose echo is missing solutions/quiz/animations must not reseed
  // the editor: `onSuccess` below would otherwise install `data.animations ?? []`
  // over drafts that still had them, and the very next save would delete them
  // server-side. See Learn infra flaw audit item 197.
  return requireWriteDocument(res, REQUIRED_PROBLEM_KEYS);
}
export async function deleteProblem(id: string) {
  return writeJson<{ ok: boolean }>(`/api/content/problems/${encodeURIComponent(id)}`, 'DELETE');
}
export async function archiveProblem(id: string) {
  return writeJson<{ ok: boolean }>(
    `/api/content/problems/${encodeURIComponent(id)}/archive`,
    'POST',
  );
}
export async function unarchiveProblem(id: string) {
  return writeJson<{ ok: boolean }>(
    `/api/content/problems/${encodeURIComponent(id)}/unarchive`,
    'POST',
  );
}

export async function createQuestion(body: Record<string, unknown>) {
  return writeJson<ApiContentQuestion>('/api/content/questions', 'POST', body);
}
export async function updateQuestion(id: string, body: Record<string, unknown>) {
  return writeJson<ApiContentQuestion>(
    `/api/content/questions/${encodeURIComponent(id)}`,
    'PUT',
    body,
  );
}
export async function deleteQuestion(id: string) {
  return writeJson<{ ok: boolean }>(`/api/content/questions/${encodeURIComponent(id)}`, 'DELETE');
}
export async function archiveQuestion(id: string) {
  return writeJson<{ ok: boolean }>(
    `/api/content/questions/${encodeURIComponent(id)}/archive`,
    'POST',
  );
}
export async function unarchiveQuestion(id: string) {
  return writeJson<{ ok: boolean }>(
    `/api/content/questions/${encodeURIComponent(id)}/unarchive`,
    'POST',
  );
}

export async function createBrowseTrack(body: Record<string, unknown>) {
  return writeJson<ApiBrowseTrack>('/api/content/browse/tracks', 'POST', body);
}
export async function updateBrowseTrack(id: string, body: Record<string, unknown>) {
  return writeJson<ApiBrowseTrack>(
    `/api/content/browse/tracks/${encodeURIComponent(id)}`,
    'PUT',
    body,
  );
}
export async function deleteBrowseTrack(id: string) {
  return writeJson<{ ok: boolean }>(
    `/api/content/browse/tracks/${encodeURIComponent(id)}`,
    'DELETE',
  );
}

export async function createBrowseCategory(body: Record<string, unknown>) {
  return writeJson<ApiBrowseCategory>('/api/content/browse/categories', 'POST', body);
}
export async function updateBrowseCategory(id: string, body: Record<string, unknown>) {
  return writeJson<ApiBrowseCategory>(
    `/api/content/browse/categories/${encodeURIComponent(id)}`,
    'PUT',
    body,
  );
}
export async function deleteBrowseCategory(id: string) {
  return writeJson<{ ok: boolean }>(
    `/api/content/browse/categories/${encodeURIComponent(id)}`,
    'DELETE',
  );
}
export async function archiveBrowseCategory(id: string) {
  return writeJson<{ ok: boolean }>(
    `/api/content/browse/categories/${encodeURIComponent(id)}/archive`,
    'POST',
  );
}
export async function unarchiveBrowseCategory(id: string) {
  return writeJson<{ ok: boolean }>(
    `/api/content/browse/categories/${encodeURIComponent(id)}/unarchive`,
    'POST',
  );
}

export async function createPatternCard(body: Record<string, unknown>) {
  return writeJson<ApiPatternCard>('/api/content/patterns', 'POST', body);
}
export async function updatePatternCard(id: string, body: Record<string, unknown>) {
  return writeJson<ApiPatternCard>(`/api/content/patterns/${encodeURIComponent(id)}`, 'PUT', body);
}
export async function deletePatternCard(id: string) {
  return writeJson<{ ok: boolean }>(`/api/content/patterns/${encodeURIComponent(id)}`, 'DELETE');
}
export async function archivePatternCard(id: string) {
  return writeJson<{ ok: boolean }>(
    `/api/content/patterns/${encodeURIComponent(id)}/archive`,
    'POST',
  );
}
export async function unarchivePatternCard(id: string) {
  return writeJson<{ ok: boolean }>(
    `/api/content/patterns/${encodeURIComponent(id)}/unarchive`,
    'POST',
  );
}
