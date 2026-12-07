import type { ReactNode } from 'react';
import { nodeText, RADIUS_CTRL } from '../ui/typography';
import { normalizeUiTone, TONE_CHIP, type UiTone } from '../ui/tone';
import { Tooltip } from './Tooltip';

import { cx } from '../ui/cx';

/** Small mono counter / index chip (used for counts and list indices). */
export function Pill({
  children,
  tone = 'muted',
  active = false,
  onClick,
  title,
}: {
  readonly children: ReactNode;
  readonly tone?: UiTone;
  readonly active?: boolean;
  readonly onClick?: () => void;
  /** Optional hover hint, rendered as a design-system Tooltip (never a native title). */
  readonly title?: string;
}) {
  const safeTone = normalizeUiTone(tone, 'muted');
  const cls = active ? 'bg-accentbg text-accent' : TONE_CHIP[safeTone];
  const base = cx(
    'design-pill inline-flex min-w-[1.4rem] items-center justify-center px-1.5 py-0.5 font-mono tabular-nums leading-none',
    nodeText.xs,
    RADIUS_CTRL,
    `design-pill--${safeTone}`,
    active && 'design-pill--active',
  );
  const pill = onClick ? (
    <button
      type="button"
      onClick={onClick}
      aria-label={title}
      aria-pressed={active}
      className={cx('design-pill-button nodrag transition-colors', base, cls, 'hover:opacity-80')}
    >
      {children}
    </button>
  ) : (
    <span className={cx(base, cls)} aria-label={title}>
      {children}
    </span>
  );
  return <Tooltip label={title}>{pill}</Tooltip>;
}
