/**
 * Notice — Supabase Studio BannerCard feature-notice layout.
 * Badge + optional media, title, description, outline CTA.
 */
import type { ReactNode } from 'react';
import { cn } from './cn';
import { BannerCard } from './BannerCard';

type NoticeBadgeTone = 'success' | 'warning' | 'default';

const BADGE_TONE: Record<NoticeBadgeTone, string> = {
  success: 'bg-good/15 text-good',
  warning: 'bg-warnbg text-warn',
  default: 'bg-muted text-muted-foreground',
};

export interface NoticeProps {
  badge?: string;
  badgeTone?: NoticeBadgeTone;
  /** Optional illustration / preview above the copy (nested card, icon tile, etc.). */
  media?: ReactNode;
  title: string;
  description?: ReactNode;
  actions?: ReactNode;
  onDismiss?: () => void;
  className?: string;
  children?: ReactNode;
  /** Tighter spacing for docked / corner notices. */
  compact?: boolean;
}

export function Notice({
  badge,
  badgeTone = 'success',
  media,
  title,
  description,
  actions,
  onDismiss,
  className,
  children,
  compact = false,
}: NoticeProps) {
  return (
    <BannerCard
      compact={compact}
      {...(onDismiss ? { onDismiss } : {})}
      {...(className ? { className } : {})}
    >
      <div className={cn('flex flex-col', compact ? 'gap-y-2.5' : 'gap-y-4')}>
        {(badge || media) && (
          <div className={cn('flex flex-col items-start', compact ? 'gap-y-1.5' : 'gap-y-2')}>
            {badge ? (
              <span
                data-badge-tone={badgeTone}
                className={cn(
                  'inline-flex items-center rounded-full px-2 py-0.5 text-[0.65rem] font-semibold uppercase tracking-wide',
                  compact ? '-ml-0.5' : '-ml-0.5 mb-1',
                  BADGE_TONE[badgeTone],
                )}
              >
                {badge}
              </span>
            ) : null}
            {media}
          </div>
        )}

        <div className={cn('flex flex-col gap-y-0.5', !compact && 'mb-1')}>
          <p className="text-sm font-medium text-ink">{title}</p>
          {description ? (
            <div className="text-balance text-xs leading-snug text-muted-foreground">
              {description}
            </div>
          ) : null}
        </div>

        {children}

        {actions ? <div className="flex flex-wrap gap-2">{actions}</div> : null}
      </div>
    </BannerCard>
  );
}
