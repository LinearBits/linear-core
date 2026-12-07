/**
 * @vitest-environment happy-dom
 */
import { act, render } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ServerMessage } from './protocol';
import { GameRoomProvider, SIGN_IN_REQUIRED_ERROR, useGameRoom, type GameRoomApi } from './useRoom';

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

describe('a members-only room refused for want of an account', () => {
  beforeEach(() => {
    FakeSocket.opened = [];
    vi.useFakeTimers();
    vi.stubGlobal('WebSocket', FakeSocket);
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('asks for the board, then stops retrying and says to sign in', () => {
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
    act(() => api!.connect('BOARDCODE234', 'Ada', { capacity: 8, membersOnly: true }));
    const socket = FakeSocket.opened[0]!;
    expect(socket.url).toContain('members=1');

    act(() => socket.onopen?.());
    socket.receive({ t: 'error', msg: 'sign-in-required' });
    act(() => socket.onclose?.());
    act(() => vi.advanceTimersByTime(60_000));

    expect(api!.status).toBe('error');
    expect(api!.error).toBe(SIGN_IN_REQUIRED_ERROR);
    expect(FakeSocket.opened).toHaveLength(1);
  });
});
