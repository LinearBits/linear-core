/**
 * @vitest-environment happy-dom
 */
import { act, render } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  CONNECTION_LOST_ERROR,
  GameRoomProvider,
  MAX_RECONNECT_ATTEMPTS,
  RECONNECT_STABLE_MS,
  useGameRoom,
  type GameRoomApi,
} from './useRoom';

class FakeSocket {
  static readonly OPEN = 1;
  static last: FakeSocket | null = null;
  readyState = 0;
  onopen: (() => void) | null = null;
  onmessage: ((event: { data: string }) => void) | null = null;
  onclose: (() => void) | null = null;
  onerror: (() => void) | null = null;
  sent: string[] = [];
  bufferedAmount = 0;

  constructor(readonly url: string) {
    FakeSocket.last = this;
  }

  send(frame: string): void {
    this.sent.push(frame);
  }

  close(): void {
    this.readyState = 3;
  }

  open(): void {
    this.readyState = FakeSocket.OPEN;
    act(() => this.onopen?.());
  }

  welcome(): void {
    const self = { id: 'host', name: 'Host', role: 'host' };
    act(() =>
      this.onmessage?.({
        data: JSON.stringify({
          t: 'welcome',
          self,
          players: [self],
          spectators: [],
          capacity: 2,
          state: null,
        }),
      }),
    );
  }

  drop(): void {
    this.readyState = 3;
    act(() => this.onclose?.());
  }
}

function connectedRoom() {
  let api: GameRoomApi | null = null;
  function Consumer() {
    api = useGameRoom();
    return null;
  }
  const mounted = render(
    <GameRoomProvider>
      <Consumer />
    </GameRoomProvider>,
  );
  act(() => api!.connect('ABCD', 'Host'));
  return { room: () => api!, unmount: mounted.unmount };
}

/** Opens the current socket, lets the relay drop it, and waits out the backoff. */
function openThenDrop(withWelcome: boolean): void {
  const socket = FakeSocket.last!;
  socket.open();
  if (withWelcome) socket.welcome();
  socket.drop();
  act(() => vi.advanceTimersByTime(16_000));
}

describe('GameRoomProvider reconnect backoff', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.stubGlobal('WebSocket', FakeSocket);
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('gives up on a relay that accepts sockets and drops them before the welcome', () => {
    const { room, unmount } = connectedRoom();
    for (let attempt = 0; attempt < MAX_RECONNECT_ATTEMPTS; attempt += 1) openThenDrop(false);
    expect(room().status).toBe('error');
    // Given up, not left: the canvas keeps the room's document on this reason.
    expect(room().error).toBe(CONNECTION_LOST_ERROR);
    expect(room().room).toBe('ABCD');
    unmount();
  });

  it('retries a socket that opens and never receives its room welcome', () => {
    const { unmount } = connectedRoom();
    const stalled = FakeSocket.last!;
    stalled.open();
    act(() => vi.advanceTimersByTime(24_000));
    expect(stalled.readyState).toBe(3);
    expect(FakeSocket.last).not.toBe(stalled);
    unmount();
  });

  it('cancels the join deadline once the room welcomes the client', () => {
    const { unmount } = connectedRoom();
    const socket = FakeSocket.last!;
    socket.open();
    socket.welcome();
    act(() => vi.advanceTimersByTime(24_000));
    expect(FakeSocket.last).toBe(socket);
    expect(socket.readyState).toBe(FakeSocket.OPEN);
    unmount();
  });

  it('starts the attempt budget over once a joined room has stayed up', () => {
    const { room, unmount } = connectedRoom();
    for (let attempt = 0; attempt < MAX_RECONNECT_ATTEMPTS - 1; attempt += 1) openThenDrop(false);
    const socket = FakeSocket.last!;
    socket.open();
    socket.welcome();
    act(() => vi.advanceTimersByTime(RECONNECT_STABLE_MS));
    socket.drop();
    act(() => vi.advanceTimersByTime(16_000));
    for (let attempt = 0; attempt < MAX_RECONNECT_ATTEMPTS - 2; attempt += 1) openThenDrop(false);
    expect(room().status).toBe('connecting');
    unmount();
  });

  it('does not forgive a welcome that is replaced before the room stays up', () => {
    const { room, unmount } = connectedRoom();
    for (let attempt = 0; attempt < MAX_RECONNECT_ATTEMPTS; attempt += 1) openThenDrop(true);
    expect(room().status).toBe('error');
    unmount();
  });
});
