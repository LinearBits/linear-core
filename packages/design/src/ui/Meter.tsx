import { cn } from './cn';
import { normalizeUiTone, TONE_BAR, type UiTone } from './tone';

/**
 * Animated progress bar. `as="span"` draws it from inline elements (still a
 * block-level bar) so it can sit inside a button or other phrasing content.
 */
export function Meter({
  value,
  max = 1,
  tone = 'good',
  height = 6,
  label = 'Progress',
  className,
  as: Tag = 'div',
}: {
  readonly value: number;
  readonly max?: number;
  readonly tone?: UiTone;
  readonly height?: number;
  readonly label?: string;
  /** Sizing in a flex row (`flex-1`, a width); the bar is full width by default. */
  readonly className?: string | undefined;
  readonly as?: 'div' | 'span' | undefined;
}) {
  const safeMax = Number.isFinite(max) && max > 0 ? max : 1;
  const safeValue = Number.isFinite(value) ? Math.max(0, Math.min(value, safeMax)) : 0;
  const safeHeight = Number.isFinite(height) ? Math.max(2, Math.round(height)) : 6;
  const safeTone = normalizeUiTone(tone, 'good');
  const pct = (safeValue / safeMax) * 100;
  return (
    <Tag
      role="progressbar"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={safeMax}
      aria-valuenow={safeValue}
      aria-valuetext={`${Math.round(pct)}%`}
      className={cn(
        'design-meter w-full overflow-hidden rounded-full bg-panel2',
        Tag === 'span' && 'block',
        className,
      )}
      style={{ height: safeHeight }}
    >
      <Tag
        className={cn(
          `design-meter__bar design-meter__bar--${safeTone} h-full rounded-full transition-[width] duration-500 ease-out motion-reduce:transition-none`,
          Tag === 'span' && 'block',
        )}
        style={{ width: `${pct}%`, background: TONE_BAR[safeTone] }}
      />
    </Tag>
  );
}
