import { describe, expect, it } from 'vitest';
import { createServerClock } from './serverClock';

describe('createServerClock', () => {
  it('has no offset until the server sends its clock', () => {
    const clock = createServerClock();
    expect(clock.offset()).toBeNull();
    clock.sample(undefined, 1_000);
    clock.sample('1700000000000', 1_000);
    clock.sample(Number.NaN, 1_000);
    expect(clock.offset()).toBeNull();
  });

  it('takes the least-delayed recent sample as the offset', () => {
    const clock = createServerClock();
    // The server runs 60s ahead; frames arrived 40ms, 5ms and 120ms after they were stamped.
    clock.sample(61_000, 1_040);
    clock.sample(71_000, 11_005);
    clock.sample(81_000, 21_120);
    expect(clock.offset()).toBe(59_995);
  });

  it('follows a device clock corrected mid-session once the old samples age out', () => {
    const clock = createServerClock(3);
    for (let i = 0; i < 3; i += 1) clock.sample(100_000 + i, 40_000 + i);
    expect(clock.offset()).toBe(60_000);
    // The device clock jumps forward by a minute: the server is now level with it.
    for (let i = 0; i < 3; i += 1) clock.sample(200_000 + i, 200_000 + i);
    expect(clock.offset()).toBe(0);
  });

  it('forgets every sample on reset', () => {
    const clock = createServerClock();
    clock.sample(5_000, 1_000);
    clock.reset();
    expect(clock.offset()).toBeNull();
  });
});
