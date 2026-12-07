/**
 * @vitest-environment happy-dom
 *
 * A host's last word before leaving (an interview's "ended" envelope) has to
 * reach the socket before `disconnect` closes it. `publishState` reports
 * whether it did, so the caller does not have to guess or sleep.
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
  /** Frames and the close, in the order the socket was given them. */
  log: string[] = [];
  bufferedAmount = 0;

  constructor(readonly url: string) {
    FakeSocket.last = this;
  }

  send(frame: string): void {
    this.log.push(frame);
  }

  close(): void {
    this.log.push('<close>');
    this.readyState = 2;
  }

  open(): void {
    this.readyState = FakeSocket.OPEN;
    act(() => this.onopen?.());
  }

  welcome(role: 'host' | 'guest'): void {
    const self = { id: 'me', name: 'Me', role };
    act(() =>
      this.onmessage?.({
        data: JSON.stringify({
          t: 'welcome',
          self,
          players: [self],
          spectators: [],
          capacity: 8,
          state: null,
        }),
      }),
    );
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
  return { room: () => api!, socket: FakeSocket.last!, unmount: mounted.unmount };
}

describe('GameRoomProvider publishState hand-off', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('reports true once the frame is on the open socket, ahead of a disconnect', () => {
    vi.stubGlobal('WebSocket', FakeSocket);
    const { room, socket, unmount } = connectedRoom();
    socket.open();
    socket.welcome('host');

    let delivered = false;
    act(() => {
      delivered = room().publishState({ ended: true });
      room().disconnect();
    });

    expect(delivered).toBe(true);
    expect(socket.log).toEqual([JSON.stringify({ t: 'state', d: { ended: true } }), '<close>']);
    unmount();
  });

  it('reports false while the socket is still connecting', () => {
    vi.stubGlobal('WebSocket', FakeSocket);
    const { room, socket, unmount } = connectedRoom();

    let delivered = true;
    act(() => {
      delivered = room().publishState({ ended: true });
    });

    expect(delivered).toBe(false);
    expect(socket.log).toEqual([]);
    unmount();
  });

  it('reports false for a guest, whose state the server would ignore', () => {
    vi.stubGlobal('WebSocket', FakeSocket);
    const { room, socket, unmount } = connectedRoom();
    socket.open();
    socket.welcome('guest');

    let delivered = true;
    act(() => {
      delivered = room().publishState({ ended: true });
    });

    expect(delivered).toBe(false);
    expect(socket.log).toEqual([]);
    unmount();
  });

  it('waits for a replacement socket to confirm the role before publishing', () => {
    vi.stubGlobal('WebSocket', FakeSocket);
    const { room, socket, unmount } = connectedRoom();
    socket.open();
    socket.welcome('host');
    act(() => room().retry());
    const replacement = FakeSocket.last!;
    replacement.open();
    act(() => expect(room().publishState({ opening: true })).toBe(false));
    expect(replacement.log).toEqual([]);
    replacement.welcome('guest');
    expect(replacement.log).toEqual([]);
    unmount();
  });

  it('replays a host’s sent but unacknowledged state after a reconnect', () => {
    vi.stubGlobal('WebSocket', FakeSocket);
    const { room, socket, unmount } = connectedRoom();
    socket.open();
    socket.welcome('host');
    const latest = { board: ['new move'] };
    act(() => expect(room().publishState(latest)).toBe(true));

    act(() => room().retry());
    const replacement = FakeSocket.last!;
    replacement.open();
    replacement.welcome('host');

    expect(replacement.log).toEqual([JSON.stringify({ t: 'state', d: latest })]);
    expect(room().sharedState).toEqual(latest);
    unmount();
  });

  it('does not let an older state echo undo a newer optimistic host publish', () => {
    vi.stubGlobal('WebSocket', FakeSocket);
    const { room, socket, unmount } = connectedRoom();
    socket.open();
    socket.welcome('host');
    act(() => { room().publishState(1); room().publishState(2); });
    act(() => socket.onmessage?.({ data: JSON.stringify({ t: 'state', d: 1 }) }));
    expect(room().sharedState).toBe(2);
    act(() => socket.onmessage?.({ data: JSON.stringify({ t: 'state', d: 2 }) }));

    act(() => room().retry());
    const replacement = FakeSocket.last!;
    replacement.open();
    replacement.welcome('host');
    expect(replacement.log).toEqual([]);
    unmount();
  });

  it('sends a queued null state once the room confirms the host', () => {
    vi.stubGlobal('WebSocket', FakeSocket);
    const { room, socket, unmount } = connectedRoom();
    act(() => expect(room().publishState(null)).toBe(false));
    socket.open();
    socket.welcome('host');
    expect(socket.log).toEqual([JSON.stringify({ t: 'state', d: null })]);
    unmount();
  });

  it('sends a newer state published by a listener after the triggering state', () => {
    vi.stubGlobal('WebSocket', FakeSocket);
    const { room, socket, unmount } = connectedRoom();
    socket.open();
    socket.welcome('host');
    const off = room().subscribeState((state) => {
      if (state === 1) room().publishState(2);
    });
    act(() => room().publishState(1));
    expect(socket.log.map((frame) => JSON.parse(frame).d)).toEqual([1, 2]);
    off();
    unmount();
  });

  it('reports false for a frame too large to send', () => {
    vi.stubGlobal('WebSocket', FakeSocket);
    const { room, socket, unmount } = connectedRoom();
    socket.open();
    socket.welcome('host');

    let delivered = true;
    act(() => {
      delivered = room().publishState({ body: 'x'.repeat(1_100_000) });
    });

    expect(delivered).toBe(false);
    unmount();
  });

  it('sends a host publish made from inside the welcome, before React re-renders', () => {
    vi.stubGlobal('WebSocket', FakeSocket);
    const { room, socket, unmount } = connectedRoom();
    socket.open();
    let published = false;
    let delivered = false;
    const off = room().subscribeState(() => {
      if (published) return;
      published = true;
      delivered = room().publishState({ opening: true });
    });
    socket.welcome('host');
    off();

    expect(delivered).toBe(true);
    expect(socket.log).toEqual([JSON.stringify({ t: 'state', d: { opening: true } })]);
    unmount();
  });
});
