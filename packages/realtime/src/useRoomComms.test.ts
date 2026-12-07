import { describe, expect, it } from 'vitest';
import { acceptedResultWinners } from './useRoomComms';

const players = [
  { id: 'host', role: 'host' },
  { id: 'guest', role: 'guest' },
];

describe('room standings authority', () => {
  it('rejects result messages sent by a non-host peer', () => {
    expect(acceptedResultWinners('guest', ['guest'], players)).toBeNull();
  });

  it('accepts only unique active-player ids from the host', () => {
    expect(acceptedResultWinners('host', ['guest', 'missing', 'guest'], players)).toEqual([
      'guest',
    ]);
  });
});
