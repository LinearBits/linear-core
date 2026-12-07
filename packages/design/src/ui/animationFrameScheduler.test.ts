import { afterEach, describe, expect, it, vi } from 'vitest';
import { createAnimationFrameScheduler } from './animationFrameScheduler';

describe('createAnimationFrameScheduler', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('coalesces repeated scheduling into one frame', () => {
    const frames: FrameRequestCallback[] = [];
    vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => {
      frames.push(callback);
      return frames.length;
    });
    vi.stubGlobal('cancelAnimationFrame', vi.fn());
    const callback = vi.fn();
    const scheduler = createAnimationFrameScheduler(callback);

    scheduler.schedule();
    scheduler.schedule();
    expect(frames).toHaveLength(1);
    frames[0]!(0);
    expect(callback).toHaveBeenCalledOnce();
  });

  it('cancels pending and future work', () => {
    const cancel = vi.fn();
    vi.stubGlobal('requestAnimationFrame', () => 42);
    vi.stubGlobal('cancelAnimationFrame', cancel);
    const callback = vi.fn();
    const scheduler = createAnimationFrameScheduler(callback);

    scheduler.schedule();
    scheduler.cancel();
    scheduler.schedule();
    expect(cancel).toHaveBeenCalledWith(42);
    expect(callback).not.toHaveBeenCalled();
  });
});
