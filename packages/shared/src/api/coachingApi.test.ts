import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Assignment, CoachingNote, EducatorLearnerDetail } from './learningContracts';
import {
  MAX_COACHING_PAGES,
  pullCoachingShares,
  pullEducatorLearner,
  pullLearnerAssignments,
} from './coachingApi';

const platformFetch = vi.hoisted(() => vi.fn());
const platformFetchStatus = vi.hoisted(() => vi.fn());

vi.mock('./client', () => ({
  platformFetch: (...args: unknown[]) => platformFetch(...args),
  platformAuthRequest: vi.fn(),
  platformFetchStatus: (...args: unknown[]) => platformFetchStatus(...args),
}));

const assignmentOne: Assignment = {
  contractVersion: 1,
  id: 'assignment-1',
  learnerId: 'learner-1',
  title: 'First set',
  itemIds: ['two-sum'],
  assignedAt: '2026-08-01T00:00:00Z',
  status: 'assigned',
  createdBy: 'educator-1',
  updatedAt: '2026-08-01T00:00:00Z',
};

const assignmentTwo: Assignment = {
  ...assignmentOne,
  id: 'assignment-2',
  title: 'Second set',
  assignedAt: '2026-08-02T00:00:00Z',
  updatedAt: '2026-08-02T00:00:00Z',
};

const noteOne: CoachingNote = {
  contractVersion: 1,
  id: 'note-1',
  learnerId: 'learner-1',
  educatorId: 'educator-1',
  body: 'First note',
  createdAt: '2026-08-01T00:00:00Z',
  updatedAt: '2026-08-01T00:00:00Z',
};

const noteTwo: CoachingNote = {
  ...noteOne,
  id: 'note-2',
  body: 'Second note',
  createdAt: '2026-08-02T00:00:00Z',
  updatedAt: '2026-08-02T00:00:00Z',
};

function detailPage(overrides: Partial<EducatorLearnerDetail> = {}): EducatorLearnerDetail {
  return {
    contractVersion: 1,
    learner: { id: 'learner-1', displayName: 'Learner One', sharingScopes: ['progress'] },
    sharing: { educatorId: 'educator-1', scopes: ['progress'] },
    assignments: [],
    coachingNotes: [],
    ...overrides,
  };
}

describe('coaching API pagination', () => {
  beforeEach(() => {
    platformFetch.mockReset();
  });

  it('accumulates every learner assignment page in order', async () => {
    platformFetch
      .mockResolvedValueOnce({ assignments: [assignmentOne], nextCursor: 'assignment-page-2' })
      .mockResolvedValueOnce({ assignments: [assignmentTwo] });

    await expect(pullLearnerAssignments()).resolves.toEqual({
      assignments: [assignmentOne, assignmentTwo],
    });
    expect(platformFetch).toHaveBeenNthCalledWith(1, '/api/assignments?limit=50');
    expect(platformFetch).toHaveBeenNthCalledWith(
      2,
      '/api/assignments?limit=50&cursor=assignment-page-2',
    );
  });

  it('accumulates assignment and note cursors independently in learner detail', async () => {
    platformFetch
      .mockResolvedValueOnce(
        detailPage({
          assignments: [assignmentOne],
          assignmentsNextCursor: 'assignment-page-2',
          coachingNotes: [noteOne],
          coachingNotesNextCursor: 'note-page-2',
        }),
      )
      .mockResolvedValueOnce(detailPage({ assignments: [assignmentTwo], coachingNotes: [noteOne] }))
      .mockResolvedValueOnce(
        detailPage({ assignments: [assignmentOne], coachingNotes: [noteTwo] }),
      );

    const detail = await pullEducatorLearner('learner/1');

    expect(detail?.assignments).toEqual([assignmentOne, assignmentTwo]);
    expect(detail?.coachingNotes).toEqual([noteOne, noteTwo]);
    expect(detail).not.toHaveProperty('assignmentsNextCursor');
    expect(detail).not.toHaveProperty('coachingNotesNextCursor');
    expect(platformFetch).toHaveBeenNthCalledWith(1, '/api/educator/learners/learner%2F1?limit=50');
    expect(platformFetch).toHaveBeenNthCalledWith(
      2,
      '/api/educator/learners/learner%2F1?limit=50&assignmentsCursor=assignment-page-2',
    );
    expect(platformFetch).toHaveBeenNthCalledWith(
      3,
      '/api/educator/learners/learner%2F1?limit=50&coachingNotesCursor=note-page-2',
    );
  });

  it('returns fetched assignment pages when a later page fails', async () => {
    platformFetch
      .mockResolvedValueOnce({ assignments: [assignmentOne], nextCursor: 'assignment-page-2' })
      .mockResolvedValueOnce(null);

    await expect(pullLearnerAssignments()).resolves.toEqual({
      assignments: [assignmentOne],
      incomplete: true,
    });
  });

  it('returns fetched assignment pages when the drain ceiling is hit', async () => {
    platformFetch.mockImplementation((path: string) => {
      const page = Number(new URL(path, 'https://learn.test').searchParams.get('cursor') ?? '0');
      return Promise.resolve({
        assignments: [{ ...assignmentOne, id: `assignment-${page}` }],
        nextCursor: String(page + 1),
      });
    });

    const result = await pullLearnerAssignments();
    expect(result?.incomplete).toBe(true);
    expect(result?.assignments).toHaveLength(MAX_COACHING_PAGES);
    expect(platformFetch).toHaveBeenCalledTimes(MAX_COACHING_PAGES);
  });

  it('treats legacy sharing 403 as an empty list', async () => {
    platformFetchStatus.mockResolvedValueOnce({
      ok: false,
      status: 403,
      error: 'forbidden',
    });
    await expect(pullCoachingShares()).resolves.toEqual([]);
  });

  it('tolerates Go nil-slice null arrays in pullLearnerAssignments and pullEducatorLearner', async () => {
    platformFetch.mockResolvedValueOnce({ assignments: null });
    await expect(pullLearnerAssignments()).resolves.toEqual({ assignments: [] });

    platformFetch.mockResolvedValueOnce(
      detailPage({
        assignments: null as unknown as Assignment[],
        coachingNotes: null as unknown as CoachingNote[],
      }),
    );
    const detail = await pullEducatorLearner('learner-1');
    expect(detail?.assignments).toEqual([]);
    expect(detail?.coachingNotes).toEqual([]);
  });
});
