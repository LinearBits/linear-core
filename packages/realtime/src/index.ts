/** Shared WebSocket room transport for games arcade and canvas collaboration. */
export {
  GameRoomProvider,
  useGameRoom,
  useGameRoomOptional,
  useRoom,
  clearCachedRoomPids,
  SIGN_IN_REQUIRED_ERROR,
  KICKED_ERROR,
  CONNECTION_LOST_ERROR,
  type ConnectOptions,
  type RelayOptions,
  type GameRoomApi,
  type RoomApi,
  type RoomStatus,
} from './useRoom';
export { usePublishState } from './usePublishState';
export { createServerClock, SERVER_CLOCK_WINDOW, type ServerClock } from './serverClock';
export {
  configureRealtimeServer,
  resetRealtimeServerConfig,
  fetchNewRoomCode,
  gameServerWsUrl,
  hasConfiguredServer,
  makePlayerId,
  makeRoomCode,
  normalizeRoomCode,
  apiServerHttpBase,
  hasConfiguredApiServer,
  type JoinOpts,
  type RealtimeServerConfig,
} from './server';
export {
  isPlayerRole,
  parseServerMessage,
  type Peer,
  type Role,
  type ServerMessage,
} from './protocol';
export {
  RoomCommsProvider,
  useRoomComms,
  useRoomCommsOptional,
  RealtimeProfileContext,
  useRealtimeProfile,
  chatAuthorKey,
  type ChatMessage,
  type Identity,
  type Reaction,
  type RoomComms,
  type RealtimeProfile,
} from './useRoomComms';
