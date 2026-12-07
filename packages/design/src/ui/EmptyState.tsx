import type { ReactNode } from 'react';
import { nodeText } from './typography';

import { cx } from './cx';

/** Designed empty / placeholder state — shared across shell and canvas panels. */
export function EmptyState({
  icon,
  title,
  hint,
  action,
  className,
}: {
  readonly icon?: ReactNode;
  readonly title: string;
  readonly hint?: string;
  readonly action?: ReactNode;
  readonly className?: string;
}) {
  const safeTitle = title.trim() || 'Nothing here yet';
  const safeHint = hint?.trim() ?? '';
  return (
    <div
      className={cx(
        'design-empty-state flex flex-col items-center gap-2 px-3 py-5 text-center',
        className,
      )}
    >
      {icon && (
        <span
          aria-hidden="true"
          className="design-empty-state__icon grid size-[calc(var(--node-icon,1.125rem)*1.6)] place-items-center rounded-full bg-panel2 text-ink3 [&>*]:size-[var(--node-icon-glyph)]"
        >
          {icon}
        </span>
      )}
      <p className={cx(nodeText.sm, 'design-empty-state__title font-medium text-ink2')}>
        {safeTitle}
      </p>
      {safeHint && (
        <p
          className={cx(
            'design-empty-state__hint max-w-[34ch] leading-snug text-ink3',
            nodeText.sm,
          )}
        >
          {safeHint}
        </p>
      )}
      {action && <div className="design-empty-state__action mt-1.5">{action}</div>}
    </div>
  );
}
