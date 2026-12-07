import { useEffect, useRef } from 'react';
import { cn } from './cn';

/** Fading swipe-gesture hint that disappears after a few seconds. */
export function SwipeHint({ message, className }: { message: string; className?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const t = setTimeout(() => {
      el.style.transition = 'opacity 0.6s ease-out';
      el.style.opacity = '0';
      el.style.pointerEvents = 'none';
    }, 3000);
    return () => clearTimeout(t);
  }, []);
  return (
    <div
      ref={ref}
      className={cn(
        'game-swipe-hint flex select-none items-center justify-center gap-2 py-1 text-xs font-semibold text-ink3 transition-opacity',
        className,
      )}
    >
      <span className="motion-safe:animate-[swipeArrow_1s_ease-in-out_infinite]" aria-hidden>
        👆
      </span>
      <span>{message}</span>
      <style>{`
        @keyframes swipeArrow {
          0%, 100% { transform: translateY(0); }
          50% { transform: translateY(-4px); }
        }
      `}</style>
    </div>
  );
}
