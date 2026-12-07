/**
 * The room server's clock, measured against this device's.
 *
 * A shared countdown is published as an instant (the host's `endsAt`), and
 * every viewer used to count down against its own `Date.now()`, so two devices
 * whose clocks disagreed by a minute showed timers a minute apart. The server
 * stamps its clock on `welcome` and `state` frames (`now`, Unix ms); each one is
 * a sample of `serverTime - localTime` minus however long the frame took to
 * arrive, so the largest recent sample is the closest to the true offset. A
 * window rather than an all-time maximum lets a device clock that is corrected
 * mid-session be followed within a few frames.
 *
 * A server that predates `now` never samples, and {@link ServerClock.offset}
 * stays null: callers keep using the local clock, as before.
 */
export interface ServerClock {
  /** Record a frame's server `now` (ignored unless a finite number) received at `receivedAt`. */
  sample(serverNow: unknown, receivedAt?: number): void;
  /** Server time minus local time in ms, or null before any sample. */
  offset(): number | null;
  /** Forget every sample (a new connection measures afresh). */
  reset(): void;
}

/** How many recent samples the offset is the maximum of. */
export const SERVER_CLOCK_WINDOW = 8;

export function createServerClock(window = SERVER_CLOCK_WINDOW): ServerClock {
  let samples: number[] = [];
  return {
    sample(serverNow, receivedAt = Date.now()) {
      if (typeof serverNow !== 'number' || !Number.isFinite(serverNow)) return;
      if (!Number.isFinite(receivedAt)) return;
      samples.push(serverNow - receivedAt);
      if (samples.length > window) samples = samples.slice(-window);
    },
    offset() {
      return samples.length === 0 ? null : Math.max(...samples);
    },
    reset() {
      samples = [];
    },
  };
}
