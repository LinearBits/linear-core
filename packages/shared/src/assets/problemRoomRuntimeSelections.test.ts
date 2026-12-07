import { describe, expect, it } from 'vitest';
import { PROBLEM_ROOM_SELECTION_POLICY } from './problem-room-selections';
import { runtimeProblemRoomSelection } from './problem-room-runtime-selections';

describe('problem room runtime selection index', () => {
  it('matches every schema-v2 publication while keeping only room identity', () => {
    expect(PROBLEM_ROOM_SELECTION_POLICY.selections).toHaveLength(381);

    for (const selection of PROBLEM_ROOM_SELECTION_POLICY.selections) {
      expect(runtimeProblemRoomSelection(selection.itemId), selection.itemId).toEqual({
        itemId: selection.itemId,
        selectedRoomId: selection.selectedRoomId,
        publishedRooms: selection.publishedRooms.map(({ role, roomId, logicalPath }) => ({
          role,
          roomId,
          logicalPath,
        })),
      });
    }
    expect(runtimeProblemRoomSelection('missing-problem')).toBeNull();
  });
});
