/**
 * BannerCard — ported from Supabase Studio `BannerStack/BannerCard`.
 * Feature-notice shell: rounded card, grafana-style pattern, optional dismiss.
 *
 * Deliberately NOT re-exported from `./index.ts`. `Notice` is its only consumer
 * and always has been; putting a shell with no external caller into a barrel
 * that 143 modules import turns an implementation detail into public surface
 * that later authors then have to keep working.
 */
import { X } from 'lucide-react';
import type { ReactNode } from 'react';
import { cn } from './cn';

export interface BannerCardProps {
  onDismiss?: (() => void) | undefined;
  children: ReactNode;
  className?: string | undefined;
  /** Tighter padding for docked / corner notices. */
  compact?: boolean | undefined;
}

export function BannerCard({ onDismiss, children, className, compact }: BannerCardProps) {
  return (
    <div
      className={cn(
        'notice-banner relative overflow-hidden rounded-2xl border border-border bg-card shadow-lg',
        className,
      )}
      role="status"
    >
      <div className="pointer-events-none absolute inset-0 z-0 overflow-hidden" aria-hidden>
        <img
          src="/assets/bg-notice-dark.svg"
          alt=""
          loading="lazy"
          decoding="async"
          className="absolute inset-0 hidden h-full w-full scale-125 object-cover object-right opacity-80 dark:block"
        />
        <img
          src="/assets/bg-notice-light.svg"
          alt=""
          loading="lazy"
          decoding="async"
          className="absolute inset-0 block h-full w-full scale-125 object-cover object-right opacity-90 dark:hidden"
        />
        <div className="absolute inset-0 bg-gradient-to-br from-card via-card to-card" />
        <div className="absolute inset-0 bg-gradient-to-t from-primary/[0.06] to-transparent" />
      </div>

      <div className={cn('relative z-10', compact ? 'p-4' : 'p-6')}>
        {onDismiss ? (
          <div className={cn('absolute z-20', compact ? 'top-3 right-3' : 'top-4 right-4')}>
            <button
              type="button"
              onClick={(e) => {
                e.preventDefault();
                onDismiss();
              }}
              className="grid h-7 w-7 place-items-center rounded-md text-muted-foreground opacity-75 transition-opacity hover:bg-muted hover:opacity-100"
              aria-label="Close notice"
            >
              <X className="h-4 w-4" strokeWidth={1.5} />
            </button>
          </div>
        ) : null}
        {children}
      </div>
    </div>
  );
}
