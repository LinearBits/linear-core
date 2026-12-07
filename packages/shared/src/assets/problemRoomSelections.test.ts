import { describe, expect, it } from 'vitest';
import {
  PROBLEM_ROOM_SELECTION_POLICY,
  problemRoomSelection,
  selectedPublishedProblemRoom,
} from './problem-room-selections';

describe('problem room selection policy', () => {
  it('indexes the schema-v2 policy by problem id', () => {
    expect(PROBLEM_ROOM_SELECTION_POLICY.schemaVersion).toBe(2);
    expect(PROBLEM_ROOM_SELECTION_POLICY.selections).toHaveLength(381);
    expect(problemRoomSelection('two-sum-sorted')?.itemId).toBe('two-sum-sorted');
    expect(problemRoomSelection('missing-problem')).toBeNull();
  });

  it('resolves the selected published room when only an extension is published', () => {
    const selection = problemRoomSelection('two-sum-sorted')!;
    const selected = selectedPublishedProblemRoom('two-sum-sorted');

    expect(selected?.roomId).toBe(selection.selectedRoomId);
    expect(selected?.logicalPath).toBe(selection.selectedLogicalPath);
  });

  it('retains the parent alongside a selected extension when both are published', () => {
    const selection = problemRoomSelection('n-queens')!;
    const selected = selectedPublishedProblemRoom('n-queens');

    expect(selected?.roomId).toBe(selection.selectedRoomId);
    expect(selection.publishedRooms.some((room) => room.role === 'parent')).toBe(true);
  });
});
