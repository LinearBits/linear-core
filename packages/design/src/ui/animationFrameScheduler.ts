export interface AnimationFrameScheduler {
  schedule: () => void;
  cancel: () => void;
}

/** Coalesce a hot event stream into one callback in the browser's next layout frame. */
export function createAnimationFrameScheduler(callback: () => void): AnimationFrameScheduler {
  let frame = 0;
  let active = true;

  return {
    schedule() {
      if (!active || frame !== 0) return;
      frame = requestAnimationFrame(() => {
        frame = 0;
        if (active) callback();
      });
    },
    cancel() {
      active = false;
      if (frame !== 0) cancelAnimationFrame(frame);
      frame = 0;
    },
  };
}
