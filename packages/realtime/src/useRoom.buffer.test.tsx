/**
 * @vitest-environment happy-dom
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
  sent: string[] = [];
  bufferedAmount = 0;
  closed = false;

  constructor(readonly url: string) {
    FakeSocket.last = this;
  }

  send(frame: string): void {
    this.sent.push(frame);
    this.bufferedAmount += new TextEncoder().encode(frame).byteLength;
  }

  close(): void {
    this.closed = true;
    this.readyState = 2;
  }

  open(): void {
    this.readyState = FakeSocket.OPEN;
    act(() => this.onopen?.());
  }

  receive(message: unknown): void {
    act(() => this.onmessage?.({ data: JSON.stringify(message) }));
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

describe('GameRoomProvider outbound relay buffer', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('addresses a host-only relay frame to the host, queued or open', () => {
    vi.stubGlobal('WebSocket', FakeSocket);
    const { room, socket, unmount } = connectedRoom();
    room().send({ seq: 1 }, { to: 'host' });
    socket.open();
    room().send({ seq: 2 }, { to: 'host' });
    room().send({ seq: 3 });
    expect(socket.sent.map((frame) => JSON.parse(frame))).toEqual([
      { t: 'relay', to: 'host', d: { seq: 1 } },
      { t: 'relay', to: 'host', d: { seq: 2 } },
      { t: 'relay', d: { seq: 3 } },
    ]);
    unmount();
  });

  it('retains only the newest relay frames within the byte budget', () => {
    vi.stubGlobal('WebSocket', FakeSocket);
    const { room, socket, unmount } = connectedRoom();
    const body = 'x'.repeat(900_000);
    for (let seq = 0; seq < 6; seq += 1) room().send({ seq, body });

    socket.open();
    expect(socket.sent.map((frame) => JSON.parse(frame).d.seq)).toEqual([4, 5]);
    unmount();
  });

  it('does not send a relay frame larger than the server accepts', () => {
    vi.stubGlobal('WebSocket', FakeSocket);
    const { room, socket, unmount } = connectedRoom();
    room().send({ body: 'x'.repeat(1_100_000) });

    socket.open();
    expect(socket.sent).toEqual([]);
    unmount();
  });

  it('measures large multibyte frames by their wire size', () => {
    vi.stubGlobal('WebSocket', FakeSocket);
    const { room, socket, unmount } = connectedRoom();
    room().send({ body: 'é'.repeat(600_000) });

    socket.open();
    expect(socket.sent).toEqual([]);
    unmount();
  });

  it('stops a slow open socket from retaining unbounded relay frames', () => {
    vi.stubGlobal('WebSocket', FakeSocket);
    const { room, socket, unmount } = connectedRoom();
    socket.open();
    const body = 'x'.repeat(900_000);
    for (let seq = 0; seq < 10; seq += 1) room().send({ seq, body });

    expect(socket.bufferedAmount).toBeLessThanOrEqual(4 * 1024 * 1024);
    expect(socket.closed).toBe(true);
    act(() => room().retry());
    const replacement = FakeSocket.last!;
    replacement.open();
    expect(replacement.sent.map((frame) => JSON.parse(frame).d.seq)).toEqual([8, 9]);
    unmount();
  });

  it('keeps unsent queued Unicode frames for the next socket', () => {
    vi.stubGlobal('WebSocket', FakeSocket);
    const { room, socket, unmount } = connectedRoom();
    const body = '€'.repeat(300_000);
    for (let seq = 0; seq < 10; seq += 1) room().send({ seq, body });

    socket.open();
    expect(socket.bufferedAmount).toBeLessThanOrEqual(4 * 1024 * 1024);
    expect(socket.closed).toBe(true);
    act(() => room().retry());
    const replacement = FakeSocket.last!;
    replacement.open();
    expect(replacement.sent.map((frame) => JSON.parse(frame).d.seq)).toEqual([8, 9]);
    unmount();
  });

  it('replays the latest host state after closing a slow socket', () => {
    vi.stubGlobal('WebSocket', FakeSocket);
    const { room, socket, unmount } = connectedRoom();
    socket.open();
    socket.receive({
      t: 'welcome',
      self: { id: 'host', name: 'Host', role: 'host' },
      players: [{ id: 'host', name: 'Host', role: 'host' }],
      spectators: [],
      capacity: 2,
      state: null,
    });
    const body = 'x'.repeat(900_000);
    act(() => {
      for (let seq = 0; seq < 10; seq += 1) room().publishState({ seq, body });
    });

    expect(socket.bufferedAmount).toBeLessThanOrEqual(4 * 1024 * 1024);
    expect(socket.closed).toBe(true);
    act(() => room().retry());
    const replacement = FakeSocket.last!;
    replacement.open();
    replacement.receive({
      t: 'welcome',
      self: { id: 'host', name: 'Host', role: 'host' },
      players: [{ id: 'host', name: 'Host', role: 'host' }],
      spectators: [],
      capacity: 2,
      state: null,
    });
    expect(JSON.parse(replacement.sent[replacement.sent.length - 1]!).d.seq).toBe(9);
    unmount();
  });

  it('rejects oversized state before retaining it for a welcome message', () => {
    vi.stubGlobal('WebSocket', FakeSocket);
    const { room, socket, unmount } = connectedRoom();
    act(() => room().publishState({ body: 'x'.repeat(1_100_000) }));
    expect(room().error).toBe('Room state is too large to send.');

    socket.open();
    socket.receive({
      t: 'welcome',
      self: { id: 'host', name: 'Host', role: 'host' },
      players: [{ id: 'host', name: 'Host', role: 'host' }],
      spectators: [],
      capacity: 2,
      state: null,
    });
    expect(socket.sent).toEqual([]);
    expect(room().sharedState).toBeNull();
    unmount();
  });
});
