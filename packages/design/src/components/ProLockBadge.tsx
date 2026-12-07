import type { CSSProperties, ReactNode } from 'react';
import { Coins, Lock } from 'lucide-react';
import { cn } from '../ui/cn';
import './pro-lock-badge.css';

/** Hosts give the badge its corner; mastheads only resize it through `--pro-lock-size`. */
export const PRO_LOCK_HOST = 'pro-lock-host';

/*
 * Inline on purpose: masthead tiles size every `svg` inside them with long
 * selectors, which would blow the badge up to the tool glyph's size.
 */
const BADGE_SIZE: CSSProperties = {
  width: 'var(--pro-lock-size, 0.7rem)',
  height: 'var(--pro-lock-size, 0.7rem)',
};

/**
 * The small lock pinned to the corner of a plan-held tool, the mark the
 * memory-room chip set: the tool keeps its own glyph and the badge says a plan
 * (or a token, `kind="token"`) opens it. Render it inside a control carrying
 * {@link PRO_LOCK_HOST}, and only once access has resolved to locked, so a
 * subscriber's cold load never flashes it.
 */
export function ProLockBadge({
  kind = 'lock',
  className,
}: Readonly<{ kind?: 'lock' | 'token'; className?: string }>) {
  const Glyph = kind === 'token' ? Coins : Lock;
  return (
    <Glyph
      className={cn('pro-lock-badge', className)}
      style={BADGE_SIZE}
      aria-hidden="true"
      data-pro-lock={kind}
    />
  );
}

/**
 * For a control whose icon sits bare inside a wider pill or menu row: wraps
 * the icon so the lock pins to the icon's corner, not the row's. Unlocked, the
 * icon renders untouched.
 */
export function ProLockGlyph({
  locked,
  children,
  className,
}: Readonly<{ locked: boolean | undefined; children: ReactNode; className?: string }>) {
  if (!locked) return <>{children}</>;
  return (
    <span className={cn('pro-lock-glyph', PRO_LOCK_HOST, className)} title="Included in Pro">
      {children}
      <ProLockBadge />
    </span>
  );
}

/** Screen-reader suffix for a plan-locked entry whose visible name is its label. */
export const PRO_LOCK_SR_SUFFIX = ' (locked)';
