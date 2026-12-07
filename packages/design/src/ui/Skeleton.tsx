import type { CSSProperties } from 'react';

import { cx } from './cx';

export type SkeletonVariant = 'rounded' | 'circle' | 'pill';

/**
 * Tokenized loading placeholder with a theme-aware shimmer sweep (see
 * `.design-skeleton` in theme.css; the sweep is disabled under
 * prefers-reduced-motion). Mirror the real content's shape with width/height
 * utilities so content swaps in without layout shift.
 */
export function Skeleton({
  variant = 'rounded',
  ariaLabel,
  className,
  style,
}: {
  readonly variant?: SkeletonVariant;
  readonly ariaLabel?: string;
  readonly className?: string;
  readonly style?: CSSProperties;
}) {
  return (
    <span
      {...(ariaLabel
        ? { role: 'status', 'aria-label': ariaLabel, 'aria-busy': 'true' as const }
        : { 'aria-hidden': 'true' as const })}
      className={cx(
        'design-skeleton block',
        variant === 'circle' && 'rounded-full',
        variant === 'pill' && 'rounded-full',
        className,
      )}
      style={style}
    />
  );
}

/** A stack of text-line skeletons; the last line is shortened like real prose. */
export function SkeletonText({
  lines = 3,
  className,
}: {
  readonly lines?: number;
  readonly className?: string;
}) {
  return (
    <span
      aria-hidden="true"
      className={cx('design-skeleton-text flex flex-col gap-1.5', className)}
    >
      {Array.from({ length: Math.max(1, lines) }, (_, i) => (
        <Skeleton
          key={i}
          className="h-[0.7em]"
          {...(i === lines - 1 ? { style: { width: '60%' } } : {})}
        />
      ))}
    </span>
  );
}
