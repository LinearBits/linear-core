/**
 * @vitest-environment happy-dom
 */
import { act, render } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ServerMessage } from './protocol';
import {
  GameRoomProvider,
  KICKED_ERROR,
  ROOM_CLOSED_ERROR,
  THROTTLED_ERROR,
  useGameRoom,
  type GameRoomApi,
} from './useRoom';

class FakeSocket {
  static readonly OPEN = 1;
  static opened: FakeSocket[] = [];
  readyState = 0;
  onopen: (() => void) | null = null;
  onmessage: ((event: { data: string }) => void) | null = null;
  onclose: (() => void) | null = null;
  onerror: (() => void) | null = null;

  constructor(readonly url: string) {
    FakeSocket.opened.push(this);
  }

  send(): void {}

  close(): void {}

  receive(message: ServerMessage): void {
    act(() => this.onmessage?.({ data: JSON.stringify(message) }));
  }
}

describe('a seat the host removed', () => {
  beforeEach(() => {
    FakeSocket.opened = [];
    vi.useFakeTimers();
    vi.stubGlobal('WebSocket', FakeSocket);
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  // The hub sends `kicked` and closes the socket (room.go kick / ejectByPID).
  // Treating it as an unknown reason showed the raw word and reconnected into
  // the admission check, whose "sign in" refusal then opened a sign-in prompt
  // for a guest who was signed in all along.
  it('says so in words and does not reconnect', () => {
    let api: GameRoomApi | null = null;
    function Consumer() {
      api = useGameRoom();
      return null;
    }
    render(
      <GameRoomProvider>
        <Consumer />
      </GameRoomProvider>,
    );
    act(() => api!.connect('BOARDCODE234', 'Ada', { capacity: 8 }));
    const socket = FakeSocket.opened[0]!;

    act(() => socket.onopen?.());
    socket.receive({ t: 'error', msg: 'kicked' });
    act(() => socket.onclose?.());
    act(() => vi.advanceTimersByTime(60_000));

    expect(api!.status).toBe('closed');
    expect(api!.error).toBe(KICKED_ERROR);
    expect(FakeSocket.opened).toHaveLength(1);
  });

  function joined(): { api: () => GameRoomApi; socket: FakeSocket } {
    let api: GameRoomApi | null = null;
    function Consumer() {
      api = useGameRoom();
      return null;
    }
    render(
      <GameRoomProvider>
        <Consumer />
      </GameRoomProvider>,
    );
    act(() => api!.connect('BOARDCODE234', 'Ada', { capacity: 8 }));
    const socket = FakeSocket.opened[0]!;
    act(() => socket.onopen?.());
    return { api: () => api!, socket };
  }

  // The hub refuses a join to a board its owner closed (and sends the reason
  // first): reconnecting would only be refused again.
  it('stops at a closed board', () => {
    const { api, socket } = joined();
    socket.receive({ t: 'error', msg: 'room-closed' });
    act(() => socket.onclose?.());
    act(() => vi.advanceTimersByTime(60_000));

    expect(api().status).toBe('closed');
    expect(api().error).toBe(ROOM_CLOSED_ERROR);
    expect(FakeSocket.opened).toHaveLength(1);
  });

  // A dropped edit is said out loud, and the room stays connected.
  it('reports a throttled frame without leaving the room', () => {
    const { api, socket } = joined();
    socket.receive({ t: 'error', msg: 'throttled' });

    expect(api().error).toBe(THROTTLED_ERROR);
    expect(FakeSocket.opened).toHaveLength(1);
  });
});
