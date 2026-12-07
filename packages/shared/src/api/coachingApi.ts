import { platformAuthRequest, platformFetch, platformFetchStatus } from './client';
import type {
  Assignment,
  CoachingNote,
  EducatorLearner,
  EducatorLearnerDetail,
  LearnerSharingGrant,
} from './learningContracts';

export interface AssignmentInput {
  learnerId: string;
  title: string;
  itemIds: string[];
  dueAt?: string;
  status?: Assignment['status'];
}

interface AssignmentPage {
  assignments: Assignment[];
  nextCursor?: string;
}

const COACHING_PAGE_LIMIT = 50;
/** Hard stop so a buggy or hostile cursor stream cannot drain forever. */
export const MAX_COACHING_PAGES = 40;

function pagedPath(path: string, cursors: Record<string, string | undefined> = {}): string {
  const query = new URLSearchParams({ limit: String(COACHING_PAGE_LIMIT) });
  for (const [key, value] of Object.entries(cursors)) {
    if (value) query.set(key, value);
  }
  return `${path}?${query.toString()}`;
}

function appendById<T extends { id: string }>(
  rows: Map<string, T>,
  next: readonly T[] | null | undefined,
): void {
  if (!Array.isArray(next)) return;
  for (const row of next) rows.set(row.id, row);
}

export async function pullCoachingShares(): Promise<LearnerSharingGrant[] | null> {
  const result = await platformFetchStatus<{ shares: LearnerSharingGrant[] }>(
    '/api/coaching/sharing',
  );
  if (result.ok) return result.data?.shares ?? [];
  if (result.status === 403) return [];
  return null;
}

export async function pullLearnerAssignments(): Promise<{
  assignments: Assignment[];
  incomplete?: boolean;
} | null> {
  const assignments = new Map<string, Assignment>();
  const seenCursors = new Set<string>();
  let cursor: string | undefined;
  let pages = 0;

  do {
    if (++pages > MAX_COACHING_PAGES) {
      return { assignments: [...assignments.values()], incomplete: true };
    }
    const response = await platformFetch<AssignmentPage>(pagedPath('/api/assignments', { cursor }));
    if (!response) {
      if (assignments.size === 0) return null;
      return { assignments: [...assignments.values()], incomplete: true };
    }
    appendById(assignments, response.assignments);
    const next = response.nextCursor;
    if (!next) return { assignments: [...assignments.values()] };
    if (next === cursor || seenCursors.has(next)) {
      return { assignments: [...assignments.values()], incomplete: true };
    }
    seenCursors.add(next);
    cursor = next;
  } while (cursor);

  return { assignments: [...assignments.values()] };
}

export async function pullEducatorLearners(): Promise<EducatorLearner[] | null> {
  const response = await platformFetch<{ learners: EducatorLearner[] }>('/api/educator/learners');
  return response?.learners ?? null;
}

export async function pullEducatorLearner(
  learnerId: string,
): Promise<EducatorLearnerDetail | null> {
  const path = `/api/educator/learners/${encodeURIComponent(learnerId)}`;
  const initial = await platformFetch<EducatorLearnerDetail>(pagedPath(path));
  if (!initial) return null;

  const assignments = new Map<string, Assignment>();
  const coachingNotes = new Map<string, CoachingNote>();
  appendById(assignments, initial.assignments);
  appendById(coachingNotes, initial.coachingNotes);

  const assignmentCursors = new Set<string>();
  let assignmentsCursor = initial.assignmentsNextCursor;
  let pages = 1;
  while (assignmentsCursor) {
    if (++pages > MAX_COACHING_PAGES || assignmentCursors.has(assignmentsCursor)) return null;
    assignmentCursors.add(assignmentsCursor);
    const page = await platformFetch<EducatorLearnerDetail>(pagedPath(path, { assignmentsCursor }));
    if (!page) return null;
    appendById(assignments, page.assignments);
    const next = page.assignmentsNextCursor;
    if (next === assignmentsCursor) return null;
    assignmentsCursor = next;
  }

  const coachingNoteCursors = new Set<string>();
  let coachingNotesCursor = initial.coachingNotesNextCursor;
  while (coachingNotesCursor) {
    if (++pages > MAX_COACHING_PAGES || coachingNoteCursors.has(coachingNotesCursor)) return null;
    coachingNoteCursors.add(coachingNotesCursor);
    const page = await platformFetch<EducatorLearnerDetail>(
      pagedPath(path, { coachingNotesCursor }),
    );
    if (!page) return null;
    appendById(coachingNotes, page.coachingNotes);
    const next = page.coachingNotesNextCursor;
    if (next === coachingNotesCursor) return null;
    coachingNotesCursor = next;
  }

  const {
    assignmentsNextCursor: _assignmentsNextCursor,
    coachingNotesNextCursor: _coachingNotesNextCursor,
    ...detail
  } = initial;
  return {
    ...detail,
    assignments: [...assignments.values()],
    coachingNotes: [...coachingNotes.values()],
  };
}

export function createEducatorAssignment(input: AssignmentInput) {
  return platformAuthRequest<Assignment>('/api/educator/assignments', {
    method: 'POST',
    body: JSON.stringify(input),
  });
}

export function updateEducatorAssignment(assignmentId: string, input: AssignmentInput) {
  return platformAuthRequest<Assignment>(
    `/api/educator/assignments/${encodeURIComponent(assignmentId)}`,
    { method: 'PUT', body: JSON.stringify(input) },
  );
}

export function createCoachingNote(learnerId: string, body: string) {
  return platformAuthRequest<CoachingNote>(
    `/api/educator/learners/${encodeURIComponent(learnerId)}/notes`,
    { method: 'POST', body: JSON.stringify({ body }) },
  );
}

export function deleteCoachingNote(noteId: string) {
  return platformAuthRequest<{ ok: true }>(`/api/educator/notes/${encodeURIComponent(noteId)}`, {
    method: 'DELETE',
  });
}
