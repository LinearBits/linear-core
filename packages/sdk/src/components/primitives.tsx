import { type KeyboardEvent, type ReactNode, type SelectHTMLAttributes } from 'react';
import { cn } from '@linearbits/design/ui/cn';
import { focusRing, RADIUS_CTRL } from '@linearbits/design/ui/typography';
import type { ModuleTone } from '../module';

export interface CardProps {
  readonly title?: ReactNode;
  readonly eyebrow?: ReactNode;
  readonly subtitle?: ReactNode;
  readonly actions?: ReactNode;
  readonly children?: ReactNode;
  readonly className?: string | undefined;
  /** The title's heading level; `h3` by default. */
  readonly headingLevel?: 1 | 2 | 3 | 4 | 5 | 6 | undefined;
}

/** Token-bound surface card matching LinearBits' native panel chrome. */
export function Card({
  title,
  eyebrow,
  subtitle,
  actions,
  children,
  className,
  headingLevel = 3,
}: CardProps) {
  const hasHeader = Boolean(title || eyebrow || subtitle || actions);
  const Heading = `h${headingLevel}` as const;
  return (
    <section
      className={cn('rounded-2xl border border-edge/80 bg-panel p-4 text-ink shadow-sm', className)}
    >
      {hasHeader ? (
        <header className="mb-3 flex items-start justify-between gap-3">
          <div className="min-w-0 space-y-0.5">
            {eyebrow ? (
              <p className="text-[11px] font-semibold uppercase tracking-wider text-ink3">
                {eyebrow}
              </p>
            ) : null}
            {title ? <Heading className="text-base font-semibold text-ink">{title}</Heading> : null}
            {subtitle ? <p className="text-xs leading-relaxed text-ink3">{subtitle}</p> : null}
          </div>
          {actions ? <div className="flex shrink-0 items-center gap-2">{actions}</div> : null}
        </header>
      ) : null}
      {children}
    </section>
  );
}

const BADGE_TONES: Record<ModuleTone, string> = {
  neutral: 'border-edge/80 bg-bg/60 text-ink3',
  accent: 'border-[var(--accent)]/40 bg-[var(--accent)]/12 text-[var(--accent)]',
  good: 'border-emerald-500/35 bg-emerald-500/12 text-emerald-500',
  warn: 'border-amber-500/35 bg-amber-500/12 text-amber-500',
  bad: 'border-red-500/35 bg-red-500/12 text-red-500',
};

export interface BadgeProps {
  readonly tone?: ModuleTone | undefined;
  readonly children?: ReactNode;
  readonly className?: string | undefined;
}

/** Compact pill badge aligned with LinearBits status and metadata chips. */
export function Badge({ tone = 'neutral', children, className }: BadgeProps) {
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-medium leading-tight',
        BADGE_TONES[tone],
        className,
      )}
    >
      {children}
    </span>
  );
}

const CALLOUT_TONES: Record<ModuleTone, string> = {
  neutral: 'border-edge bg-panel text-ink2',
  accent: 'border-[var(--accent)]/35 bg-[var(--accent)]/8 text-ink',
  good: 'border-emerald-500/35 bg-emerald-500/10 text-ink',
  warn: 'border-amber-500/35 bg-amber-500/10 text-ink',
  bad: 'border-red-500/35 bg-red-500/10 text-ink',
};

export interface CalloutProps {
  readonly tone?: ModuleTone | undefined;
  readonly title?: ReactNode;
  readonly children?: ReactNode;
  readonly className?: string | undefined;
  /** `alert` or `status` for a notice that should be announced. */
  readonly role?: string | undefined;
  readonly [aria: `aria-${string}`]: string | number | boolean | undefined;
}

/** Inline notice banner for module panels and screens; `role` and `aria-*` pass through. */
export function Callout({ tone = 'neutral', title, children, className, ...aria }: CalloutProps) {
  return (
    <div
      {...aria}
      className={cn(
        'rounded-xl border px-3.5 py-2.5 text-xs leading-relaxed',
        CALLOUT_TONES[tone],
        className,
      )}
    >
      {title ? <p className="mb-1 font-semibold text-ink">{title}</p> : null}
      {children}
    </div>
  );
}

export interface SelectOption {
  readonly value: string;
  readonly label: string;
}

export interface SelectProps extends Omit<SelectHTMLAttributes<HTMLSelectElement>, 'children'> {
  readonly label?: ReactNode;
  readonly options: readonly SelectOption[];
}

/** Accessible token-bound select control. */
export function Select({ label, options, className, id, ...rest }: SelectProps) {
  const selectEl = (
    <select
      id={id}
      className={cn(
        focusRing,
        RADIUS_CTRL,
        'h-9 w-full border border-edge bg-panel px-2.5 text-sm text-ink',
        className,
      )}
      {...rest}
    >
      {options.map((opt) => (
        <option key={opt.value} value={opt.value}>
          {opt.label}
        </option>
      ))}
    </select>
  );
  if (!label) return selectEl;
  return (
    <label className="flex flex-col gap-1 text-xs font-medium text-ink2">
      <span>{label}</span>
      {selectEl}
    </label>
  );
}

export interface TabItem<Id extends string = string> {
  readonly id: Id;
  readonly label: ReactNode;
  readonly count?: number | undefined;
}

export interface TabsProps<Id extends string = string> {
  readonly items: readonly TabItem<Id>[];
  readonly value: Id;
  readonly onChange: (id: Id) => void;
  readonly className?: string | undefined;
  /**
   * Gives each tab the id `tabPanelProps(idPrefix, id)['aria-labelledby']` and
   * points its `aria-controls` at the panel spread with `tabPanelProps`.
   */
  readonly idPrefix?: string | undefined;
  /** Names the tab list. */
  readonly 'aria-label'?: string | undefined;
}

const tabId = (prefix: string, id: string) => `${prefix}-tab-${id}`;
const tabPanelId = (prefix: string, id: string) => `${prefix}-panel-${id}`;

/** Spread on the panel a `Tabs` with the same `idPrefix` controls. */
export function tabPanelProps(
  idPrefix: string,
  id: string,
): { readonly id: string; readonly role: 'tabpanel'; readonly 'aria-labelledby': string } {
  return { id: tabPanelId(idPrefix, id), role: 'tabpanel', 'aria-labelledby': tabId(idPrefix, id) };
}

const TAB_STEP: Readonly<Record<string, number>> = { ArrowRight: 1, ArrowLeft: -1 };

/**
 * Token-bound tab bar for switching module views, keyed like the WAI-ARIA tabs
 * pattern: one tab stop, arrow keys (mirrored right to left), Home and End
 * move to a tab and select it.
 */
export function Tabs<Id extends string = string>({
  items,
  value,
  onChange,
  className,
  idPrefix,
  'aria-label': ariaLabel,
}: TabsProps<Id>) {
  const selectedIndex = Math.max(
    0,
    items.findIndex((item) => item.id === value),
  );
  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.altKey || event.ctrlKey || event.metaKey) return;
    const tabs = Array.from(
      event.currentTarget.querySelectorAll<HTMLButtonElement>(':scope > [role="tab"]'),
    );
    const from = tabs.indexOf(event.target as HTMLButtonElement);
    if (from < 0) return;
    const rtl = getComputedStyle(event.currentTarget).direction === 'rtl';
    let to: number;
    if (event.key === 'Home') to = 0;
    else if (event.key === 'End') to = tabs.length - 1;
    else {
      const step = TAB_STEP[event.key];
      if (step === undefined) return;
      to = (from + (rtl ? -step : step) + tabs.length) % tabs.length;
    }
    const item = items[to];
    if (!item) return;
    event.preventDefault();
    tabs[to]?.focus();
    if (item.id !== value) onChange(item.id);
  };
  return (
    <div
      role="tablist"
      aria-label={ariaLabel}
      onKeyDown={onKeyDown}
      className={cn('inline-flex flex-wrap items-center gap-1 rounded-xl bg-panel2 p-1', className)}
    >
      {items.map((item, index) => {
        const active = item.id === value;
        return (
          <button
            key={item.id}
            type="button"
            role="tab"
            aria-selected={active}
            tabIndex={index === selectedIndex ? 0 : -1}
            {...(idPrefix
              ? {
                  id: tabId(idPrefix, item.id),
                  'aria-controls': tabPanelId(idPrefix, item.id),
                }
              : {})}
            onClick={() => onChange(item.id)}
            className={cn(
              focusRing,
              'inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition-colors',
              active ? 'bg-panel text-ink shadow-sm' : 'text-ink3 hover:text-ink',
            )}
          >
            <span>{item.label}</span>
            {item.count !== undefined ? (
              <span className="rounded-full bg-bg/70 px-1.5 py-0.5 text-[10px] text-ink3">
                {item.count}
              </span>
            ) : null}
          </button>
        );
      })}
    </div>
  );
}

export interface StatCardProps {
  readonly label: ReactNode;
  readonly value: ReactNode;
  readonly hint?: ReactNode;
  readonly tone?: ModuleTone | undefined;
  readonly className?: string | undefined;
}

/** Compact metric tile for dashboards and module overview panels. */
export function StatCard({ label, value, hint, tone = 'neutral', className }: StatCardProps) {
  return (
    <div
      className={cn(
        'rounded-xl border border-edge/80 bg-panel px-3.5 py-3',
        tone === 'good' && 'border-emerald-500/30',
        tone === 'warn' && 'border-amber-500/30',
        tone === 'bad' && 'border-red-500/30',
        tone === 'accent' && 'border-[var(--accent)]/35',
        className,
      )}
    >
      <p className="text-[11px] font-medium text-ink3">{label}</p>
      <p className="mt-1 text-xl font-semibold tracking-tight text-ink">{value}</p>
      {hint ? <p className="mt-0.5 text-[11px] text-ink3">{hint}</p> : null}
    </div>
  );
}
