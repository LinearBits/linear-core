import { cn } from './cn';

/**
 * Realtime connection status indicator — a glowing dot that turns green when
 * open, pulses amber while connecting/reconnecting, and goes red when the room
 * is closed or errored.
 */
export function ConnectionDot({
  status,
  className,
}: {
  status: 'open' | 'connecting' | 'closed' | 'error';
  className?: string;
}) {
  const tone =
    status === 'open'
      ? 'bg-[var(--good,#10b981)] shadow-[0_0_12px_var(--good,#10b981)]'
      : status === 'connecting'
        ? 'animate-pulse bg-[var(--warn,#f59e0b)] shadow-[0_0_12px_var(--warn,#f59e0b)]'
        : 'bg-[var(--bad,#ef4444)] shadow-[0_0_12px_var(--bad,#ef4444)]';
  return (
    <span
      className={cn(
        'inline-block h-2.5 w-2.5 rounded-full ring-2 ring-panel transition-colors duration-200',
        tone,
        className,
      )}
      aria-hidden
    />
  );
}
