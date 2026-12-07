/**
 * @vitest-environment happy-dom
 */
import { act, render } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { RoomCommsProvider, chatAuthorKey, useRoomComms, type RoomComms } from './useRoomComms';

const roomHarness = vi.hoisted(() => {
  const state = {
    room: 'room-a',
    callback: null as ((data: unknown, fromId: string) => void) | null,
    self: { id: 'self', name: 'Self', role: 'host' } as {
      id: string;
      name: string;
      role: string;
      pid?: string;
    },
    players: [{ id: 'self', name: 'Self', role: 'host' }] as {
      id: string;
      name: string;
      role: string;
      pid?: string;
    }[],
    spectators: [],
    send: vi.fn(),
    subscribe: null as unknown as (handler: (data: unknown, fromId: string) => void) => () => void,
  };
  state.subscribe = (handler) => {
    state.callback = handler;
    return () => {
      if (state.callback === handler) state.callback = null;
    };
  };
  return state;
});

vi.mock('./useRoom', () => ({
  useGameRoom: () => ({ ...roomHarness, role: 'host' }),
}));

afterEach(() => {
  vi.useRealTimers();
  roomHarness.room = 'room-a';
  roomHarness.callback = null;
});

describe('room reaction ownership', () => {
  it('bounds a burst and releases timers when the room changes', () => {
    vi.useFakeTimers();
    let comms: RoomComms | null = null;
    function Probe() {
      comms = useRoomComms();
      return null;
    }
    const content = () => (
      <RoomCommsProvider>
        <Probe />
      </RoomCommsProvider>
    );
    const view = render(content());

    act(() => {
      for (let i = 0; i < 200; i += 1) {
        roomHarness.callback?.({ __arcade: 'reaction', emoji: '🎉' }, 'peer');
      }
    });
    expect(comms!.reactions.length).toBeLessThanOrEqual(64);
    expect(vi.getTimerCount()).toBeLessThanOrEqual(64);

    roomHarness.room = 'room-b';
    view.rerender(content());
    expect(comms!.reactions).toEqual([]);
    expect(vi.getTimerCount()).toBe(0);
  });
});

describe('room chat authorship', () => {
  afterEach(() => {
    roomHarness.self = { id: 'self', name: 'Self', role: 'host' };
    roomHarness.players = [{ id: 'self', name: 'Self', role: 'host' }];
  });

  // A connection id is new on every reconnect (and restarts at c1 with the
  // relay): a log compared on it put your earlier messages on the other side.
  it('stamps messages with the stable id, so they stay yours across a reconnect', () => {
    roomHarness.self = { id: 'c1', name: 'Ada', role: 'host', pid: 'acct-ada' };
    roomHarness.players = [
      roomHarness.self,
      { id: 'c2', name: 'Ben', role: 'guest', pid: 'acct-ben' },
    ];
    let comms: RoomComms | null = null;
    function Probe() {
      comms = useRoomComms();
      return null;
    }
    const content = () => (
      <RoomCommsProvider>
        <Probe />
      </RoomCommsProvider>
    );
    const view = render(content());
    act(() => comms!.sendChat('mine'));
    act(() => roomHarness.callback?.({ __arcade: 'chat', text: 'theirs', name: 'Ben' }, 'c2'));

    // This tab reconnected: a new connection id, the same account.
    roomHarness.self = { id: 'c3', name: 'Ada', role: 'host', pid: 'acct-ada' };
    roomHarness.players = [roomHarness.self, roomHarness.players[1]!];
    view.rerender(content());

    const selfKey = chatAuthorKey(roomHarness.self);
    expect(comms!.messages.map((m) => [m.text, m.authorKey === selfKey])).toEqual([
      ['mine', true],
      ['theirs', false],
    ]);
  });
});

describe('room participant reconnect', () => {
  function mountComms() {
    roomHarness.self = { id: 'host-old', name: 'Ada', role: 'host', pid: 'ada' };
    roomHarness.players = [
      roomHarness.self,
      { id: 'guest-old', name: 'Ben', role: 'guest', pid: 'ben' },
    ];
    let comms: RoomComms | null = null;
    function Probe() {
      comms = useRoomComms();
      return null;
    }
    const content = () => <RoomCommsProvider><Probe /></RoomCommsProvider>;
    const view = render(content());
    return { current: () => comms!, rerender: () => view.rerender(content()) };
  }

  afterEach(() => {
    roomHarness.self = { id: 'self', name: 'Self', role: 'host' };
    roomHarness.players = [roomHarness.self];
  });

  it('keeps local readiness in agreement with the ready flag sent after a reconnect', () => {
    const comms = mountComms();
    act(() => comms.current().setReady(true));
    expect(comms.current().ready).toBe(true);

    roomHarness.self = { ...roomHarness.self, id: 'host-new' };
    roomHarness.players = [roomHarness.self, roomHarness.players[1]!];
    comms.rerender();

    expect(roomHarness.send).toHaveBeenLastCalledWith(expect.objectContaining({
      __arcade: 'presence', ready: true,
    }));
    expect(comms.current().ready).toBe(true);
    expect(comms.current().readyIds.has('host-new')).toBe(true);
  });

  it('keeps a player’s existing wins when the relay gives them a new connection ID', () => {
    const comms = mountComms();
    act(() => comms.current().reportResult(['guest-old']));
    expect(comms.current().standings['guest-old']).toBe(1);

    roomHarness.players = [roomHarness.self, { ...roomHarness.players[1]!, id: 'guest-new' }];
    comms.rerender();
    act(() => comms.current().reportResult(['guest-new']));

    expect(comms.current().standings['guest-new']).toBe(2);
  });
});
