import policyJson from './problem-room-selections.json';

export type PublishedProblemRoomMetadata = Readonly<{
  setting: Readonly<{
    id: string;
    structure: string;
  }>;
  techniques: Readonly<{
    pattern: string;
    beacons: readonly Readonly<{ id: string; meaning: string }>[];
    modifiers: readonly string[];
  }>;
  characters: readonly Readonly<{ id: string; roles: readonly string[] }>[];
  props: readonly Readonly<{ id: string; meaning: string }>[];
  channels: Readonly<{
    difficulty: string;
    complexity: string;
    trap?: string;
  }>;
  mnemonic: string;
  solutionCue: string;
  enrichment?: string;
}>;

export type PublishedProblemRoomId = 'problem' | 'problem-extended' | 'problem-visual-cue' | 'problem-google-enhanced' | `problem-alternate-${string}`;

export type PublishedProblemRoom = Readonly<{
  role: 'parent' | 'extension';
  roomId: PublishedProblemRoomId;
  logicalPath: string;
  assetKey: string;
  sha256: string;
  dimensions: Readonly<{ width: number; height: number }>;
  metadata: PublishedProblemRoomMetadata;
  sourceImagePath: string;
}>;

export type ProblemRoomSelection = Readonly<{
  itemId: string;
  title: string;
  courseId: string;
  canonicalLogicalPath: string;
  selectedRoomId: PublishedProblemRoomId;
  selectedVariant: 'extended' | 'visual-cue' | 'google-enhanced' | 'alternate' | null;
  selectedLogicalPath: string;
  selectedAssetKey: string;
  selectedCatalogEntry: Readonly<{
    key: string;
    sha256: string;
    bytes: number;
    width: number;
    height: number;
  }>;
  publishedRooms: readonly PublishedProblemRoom[];
  roomLogicalPaths: readonly string[];
}>;

export type ProblemRoomSelectionPolicyV2 = Readonly<{
  schemaVersion: 2;
  reviewedAt: string;
  sourceInventoryGeneratedAt?: string;
  policy: string;
  scope: Readonly<{
    problemsAssigned: number;
    parentRoomsPublished: number;
    extendedRoomsPublished: number;
    visualCueRoomsPublished: number;
    alternateRoomsPublished?: number;
    googleRoomsPublished?: number;
    roomsPublished: number;
    problemsWithTwoPublishedRooms: number;
    problemsWithThreePublishedRooms: number;
    problemsWithFourPublishedRooms?: number;
    problemsPendingExtendedRoom: number;
    roomlessProblems: number;
    finalComplete: boolean;
  }>;
  selections: readonly ProblemRoomSelection[];
}>;

export const PROBLEM_ROOM_SELECTION_POLICY = policyJson as unknown as ProblemRoomSelectionPolicyV2;

const selectionByItemId = new Map(
  PROBLEM_ROOM_SELECTION_POLICY.selections.map((selection) => [selection.itemId, selection]),
);

export function problemRoomSelection(itemId: string): ProblemRoomSelection | null {
  return selectionByItemId.get(itemId) ?? null;
}

export function selectedPublishedProblemRoom(itemId: string): PublishedProblemRoom | null {
  const selection = problemRoomSelection(itemId);
  if (!selection) return null;
  return selection.publishedRooms.find((room) => room.roomId === selection.selectedRoomId) ?? null;
}
