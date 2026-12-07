import { Loader2 } from 'lucide-react';

/**
 * What a click shows while a lazily loaded dialog's chunk is still on its way:
 * a quiet centered frame with a status line, instead of nothing at all. It is
 * deliberately not a dialog (no focus trap, no scrim click) so the real one
 * takes over without a second modal having claimed focus.
 */
export function DialogChunkFallback({ label }: Readonly<{ label: string }>) {
  return (
    <div
      className="pointer-events-none fixed inset-0 z-[95] flex items-center justify-center"
      data-testid="dialog-chunk-fallback"
    >
      <p
        role="status"
        aria-live="polite"
        aria-busy="true"
        className="flex items-center gap-2 rounded-xl border border-edge bg-panel px-4 py-3 text-[length:var(--fs-sm)] text-ink2 shadow-xl"
      >
        <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
        {label}
      </p>
    </div>
  );
}
