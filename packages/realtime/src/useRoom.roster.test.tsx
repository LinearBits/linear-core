/**
 * @vitest-environment happy-dom
 */
import { act, render } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Peer, ServerMessage } from './protocol';
import { GameRoomProvider, useGameRoom, type GameRoomApi } from './useRoom';
import { RoomCommsProvider, useRoomComms, type RoomComms } from './useRoomComms';

class FakeSocket {
  static readonly OPEN = 1;
  static last: FakeSocket | null = null;
  readyState = 0;
  onopen: (() => void) | null = null;
  onmessage: ((event: { data: string }) => void) | null = null;
  onclose: (() => void) | null = null;
  onerror: (() => void) | null = null;

  constructor(readonly url: string) {
    FakeSocket.last = this;
  }

  send(): void {}

  close(): void {}

  receive(message: ServerMessage): void {
    act(() => this.onmessage?.({ data: JSON.stringify(message) }));
  }
}

const host: Peer = { id: 'host', name: 'Host', role: 'host' };
const guest: Peer = { id: 'guest', name: 'Guest', role: 'guest' };
const watcher: Peer = { id: 'watcher', name: 'Watcher', role: 'spectator' };

function joinRoom(): {
  room: () => GameRoomApi;
  comms: () => RoomComms;
  socket: FakeSocket;
  unmount: () => void;
} {
  let api: GameRoomApi | null = null;
  let commsApi: RoomComms | null = null;
  function Consumer() {
    api = useGameRoom();
    commsApi = useRoomComms();
    return null;
  }
  const view = render(
    <GameRoomProvider>
      <RoomCommsProvider>
        <Consumer />
      </RoomCommsProvider>
    </GameRoomProvider>,
  );
  act(() => api!.connect('ABCD', 'Host'));
  const socket = FakeSocket.last!;
  socket.receive({
    t: 'welcome',
    self: host,
    players: [host, guest],
    spectators: [],
    capacity: 2,
    state: null,
  });
  return { room: () => api!, comms: () => commsApi!, socket, unmount: view.unmount };
}

describe('GameRoomProvider roster events', () => {
  beforeEach(() => {
    vi.stubGlobal('WebSocket', FakeSocket);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('keeps the players list when only a spectator joins or leaves', () => {
    const { room, socket } = joinRoom();
    const players = room().players;

    socket.receive({ t: 'peer-join', peer: watcher });
    expect(room().spectators).toEqual([watcher]);
    expect(room().players).toBe(players);

    socket.receive({ t: 'peer-leave', peer: watcher });
    expect(room().spectators).toEqual([]);
    expect(room().players).toBe(players);
  });

  it('keeps the spectators list when only a player changes', () => {
    const { room, socket } = joinRoom();
    socket.receive({ t: 'peer-join', peer: watcher });
    const spectators = room().spectators;
    const third: Peer = { id: 'third', name: 'Third', role: 'player' };

    socket.receive({ t: 'peer-join', peer: third });
    expect(room().players).toEqual([host, guest, third]);
    expect(room().spectators).toBe(spectators);

    socket.receive({ t: 'role-change', peer: { ...guest, role: 'spectator' } });
    expect(room().players).toEqual([host, third]);
    expect(room().spectators).toEqual([watcher, { ...guest, role: 'spectator' }]);
  });

  it('detaches socket handlers on manual disconnect', () => {
    const { room, socket } = joinRoom();
    act(() => room().disconnect());

    expect(socket.onopen).toBeNull();
    expect(socket.onmessage).toBeNull();
    expect(socket.onclose).toBeNull();
    expect(socket.onerror).toBeNull();
    socket.receive({ t: 'peer-join', peer: watcher });
    expect(room().status).toBe('idle');
    expect(room().players).toEqual([]);
  });

  it('detaches socket handlers when the provider unmounts', () => {
    const { socket, unmount } = joinRoom();
    unmount();

    expect(socket.onopen).toBeNull();
    expect(socket.onmessage).toBeNull();
    expect(socket.onclose).toBeNull();
    expect(socket.onerror).toBeNull();
  });
});

describe('RoomCommsProvider roster events', () => {
  beforeEach(() => {
    vi.stubGlobal('WebSocket', FakeSocket);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('drops a spectator who leaves from the ready and identity maps', () => {
    const { comms, socket } = joinRoom();
    socket.receive({ t: 'peer-join', peer: watcher });
    socket.receive({
      t: 'relay',
      from: watcher.id,
      d: { __arcade: 'presence', ready: true, profileId: 'watcher-profile' },
    });
    expect(comms().readyIds.has(watcher.id)).toBe(true);
    expect(comms().identities[watcher.id]).toBeDefined();

    socket.receive({ t: 'peer-leave', peer: watcher });
    expect(comms().readyIds.has(watcher.id)).toBe(false);
    expect(comms().identities[watcher.id]).toBeUndefined();
  });
});
