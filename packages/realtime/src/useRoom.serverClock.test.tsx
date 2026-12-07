/**
 * @vitest-environment happy-dom
 *
 * The server stamps its clock on welcome and state frames so a shared timer
 * means the same instant on every device; a server that predates the stamp
 * leaves the offset unknown and callers on their own clock, as before.
 */
import { act, render } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { GameRoomProvider, useGameRoom, type GameRoomApi } from './useRoom';

class FakeSocket {
  static readonly OPEN = 1;
  static last: FakeSocket | null = null;
  readyState = 0;
  onopen: (() => void) | null = null;
  onmessage: ((event: { data: string }) => void) | null = null;
  onclose: (() => void) | null = null;
  onerror: (() => void) | null = null;
  bufferedAmount = 0;

  constructor(readonly url: string) {
    FakeSocket.last = this;
  }

  send(): void {}

  close(): void {
    this.readyState = 2;
  }

  open(): void {
    this.readyState = FakeSocket.OPEN;
    act(() => this.onopen?.());
  }

  receive(frame: Record<string, unknown>): void {
    act(() => this.onmessage?.({ data: JSON.stringify(frame) }));
  }

  welcome(extra: Record<string, unknown> = {}): void {
    const self = { id: 'me', name: 'Me', role: 'guest' };
    this.receive({
      t: 'welcome',
      self,
      players: [self],
      spectators: [],
      capacity: 8,
      state: null,
      ...extra,
    });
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
  act(() => api!.connect('ABCD', 'Guest'));
  return { room: () => api!, socket: FakeSocket.last!, unmount: mounted.unmount };
}

describe('GameRoomProvider server clock', () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('measures the server clock from welcome and state frames', () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(1_000_000);
    vi.stubGlobal('WebSocket', FakeSocket);
    const { room, socket, unmount } = connectedRoom();
    const offsetFn = room().serverClockOffset;
    expect(offsetFn()).toBeNull();

    socket.open();
    // The server is 90s ahead; this frame took 30ms to arrive.
    socket.welcome({ now: 1_000_000 + 90_000 - 30 });
    expect(room().serverClockOffset()).toBe(89_970);

    // A state frame that arrived faster tightens the estimate, and the state
    // listeners already see it when they run.
    let seenByListener: number | null = null;
    act(() => {
      room().subscribeState(() => {
        seenByListener = room().serverClockOffset();
      });
    });
    socket.receive({ t: 'state', d: { v: 1 }, now: 1_000_000 + 90_000 - 5 });
    expect(seenByListener).toBe(89_995);
    expect(room().serverClockOffset()).toBe(89_995);
    expect(room().serverClockOffset).toBe(offsetFn);
    unmount();
  });

  it('stays unknown with a server that sends no clock', () => {
    vi.stubGlobal('WebSocket', FakeSocket);
    const { room, socket, unmount } = connectedRoom();
    socket.open();
    socket.welcome();
    socket.receive({ t: 'state', d: { v: 1 } });
    expect(room().serverClockOffset()).toBeNull();
    unmount();
  });
});
