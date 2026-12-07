import type { ReactNode } from 'react';
import { ArrowLeft } from 'lucide-react';
import { cn } from './cn';

export interface PageHeaderProps {
  onBack?: () => void;
  backLabel?: string;
  icon: ReactNode;
  iconGradient?: { c1: string; c2: string } | undefined;
  eyebrow: string;
  title: ReactNode;
  center?: ReactNode;
  actions?: ReactNode;
  className?: string;
  /** When true, eyebrow renders above title (dojo layout). */
  eyebrowFirst?: boolean;
  /** Slot before trailing actions (e.g. global search). */
  leadingActions?: ReactNode;
  centerClassName?: string;
  headerClassName?: string;
  iconTileClassName?: string;
  /** Render the icon without the accent/gradient tile (e.g. brand mark). */
  iconBare?: boolean;
}

/** Canonical top bar for full-page product surfaces across satellite apps. */
export function PageHeader({
  onBack,
  backLabel = 'Back',
  icon,
  iconGradient,
  eyebrow,
  title,
  center,
  actions,
  className,
  eyebrowFirst = false,
  leadingActions,
  centerClassName,
  headerClassName,
  iconTileClassName,
  iconBare = false,
}: PageHeaderProps) {
  return (
    <header
      className={cn(
        'relative z-40 flex h-14 shrink-0 items-center gap-3 border-b border-edge bg-[var(--surface-glass)] px-4 [-webkit-backdrop-filter:blur(24px)] backdrop-blur-xl',
        headerClassName,
        className,
      )}
    >
      {onBack ? (
        <button
          type="button"
          onClick={onBack}
          aria-label={backLabel}
          title={backLabel}
          className="grid h-8 w-8 shrink-0 place-items-center rounded-xl border border-edge text-ink3 transition hover:bg-panel2 hover:text-ink active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/40"
        >
          <ArrowLeft className="h-4 w-4" />
        </button>
      ) : null}

      <div className={cn('flex min-w-0 items-center gap-2', eyebrowFirst && 'flex-1')}>
        <span
          aria-hidden
          className={cn(
            'grid h-9 w-9 shrink-0 place-items-center rounded-2xl text-[var(--accent-contrast)] shadow-theme-sm [&>svg]:h-4 [&>svg]:w-4',
            eyebrowFirst && 'rounded-xl text-white',
            iconBare && 'bg-transparent p-0 shadow-none',
            iconTileClassName,
          )}
          style={
            iconBare
              ? undefined
              : iconGradient
                ? { background: `linear-gradient(135deg, ${iconGradient.c1}, ${iconGradient.c2})` }
                : { background: 'var(--accent)' }
          }
        >
          {icon}
        </span>
        <span className="min-w-0">
          {eyebrowFirst ? (
            <>
              <p className="truncate text-[length:var(--fs-2xs)] font-bold uppercase tracking-wide text-ink3">
                {eyebrow}
              </p>
              <h1 className="truncate text-sm font-bold text-ink">{title}</h1>
            </>
          ) : (
            <>
              <span className="block truncate font-semibold leading-tight text-ink">
                {title}
              </span>
              <span className="block truncate text-[length:var(--fs-2xs)] font-medium uppercase tracking-[0.14em] text-ink3">
                {eyebrow}
              </span>
            </>
          )}
        </span>
      </div>

      {center ? (
        <div className={cn('flex flex-1 justify-center', centerClassName)}>{center}</div>
      ) : null}

      <div className={cn('flex shrink-0 items-center gap-1.5', !eyebrowFirst && 'ml-auto')}>
        {leadingActions}
        {actions}
      </div>
    </header>
  );
}
