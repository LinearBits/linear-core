import runtimeIndexJson from './problem-room-runtime-selections.json';

export type RuntimePublishedProblemRoomId = 'problem' | 'problem-extended' | 'problem-visual-cue' | 'problem-google-enhanced' | `problem-alternate-${string}`;

export type RuntimePublishedProblemRoom = Readonly<{
  role: 'parent' | 'extension';
  roomId: RuntimePublishedProblemRoomId;
  logicalPath: string;
}>;

export type RuntimeProblemRoomSelection = Readonly<{
  itemId: string;
  selectedRoomId: RuntimePublishedProblemRoomId | null;
  publishedRooms: readonly RuntimePublishedProblemRoom[];
}>;

type RuntimePublishedRoomRow = readonly [
  role: 'parent' | 'extension',
  roomId: RuntimePublishedProblemRoomId,
  logicalPath: string,
];

type RuntimeSelectionRow = readonly [
  itemId: string,
  selectedRoomId: RuntimePublishedProblemRoomId | null,
  publishedRooms: readonly RuntimePublishedRoomRow[],
];

const runtimeRows = runtimeIndexJson.selections as unknown as readonly RuntimeSelectionRow[];
const selectionByItemId = new Map<string, RuntimeProblemRoomSelection>(
  runtimeRows.map(([itemId, selectedRoomId, publishedRooms]) => [
    itemId,
    {
      itemId,
      selectedRoomId,
      publishedRooms: publishedRooms.map(([role, roomId, logicalPath]) => ({
        role,
        roomId,
        logicalPath,
      })),
    },
  ]),
);

export function runtimeProblemRoomSelection(itemId: string): RuntimeProblemRoomSelection | null {
  return selectionByItemId.get(itemId) ?? null;
}
