import { ChevronLeft, ChevronRight } from 'lucide-react';
import { cn } from './cn';
import { Button } from './formControls';

/**
 * Previous / next with a "Page n of m" readout. Four-button first/last pagers
 * cost more width than the 8-row pages they step through are worth; the page
 * count is announced politely so a screen reader hears the move. `data-*`
 * attributes (`data-print="hide"`) pass through to the `<nav>`.
 */
export function Pager({
  page,
  pageCount,
  onPageChange,
  label = 'Pages',
  previousLabel = 'Previous page',
  nextLabel = 'Next page',
  className,
  ...data
}: {
  /** Zero-based current page. */
  page: number;
  pageCount: number;
  onPageChange: (page: number) => void;
  /** Accessible name of the navigation landmark. */
  label?: string;
  previousLabel?: string;
  nextLabel?: string;
  className?: string;
  readonly [data: `data-${string}`]: string | undefined;
}) {
  if (pageCount < 1) return null;
  return (
    <nav
      {...data}
      className={cn('flex items-center justify-center gap-1.5', className)}
      aria-label={label}
      onKeyDown={(e) => {
        if (e.key === 'ArrowLeft' && page > 0) {
          e.preventDefault();
          onPageChange(page - 1);
        } else if (e.key === 'ArrowRight' && page < pageCount - 1) {
          e.preventDefault();
          onPageChange(page + 1);
        }
      }}
    >
      <Button
        variant="quiet"
        size="icon"
        onClick={() => onPageChange(Math.max(0, page - 1))}
        disabled={page === 0}
        aria-keyshortcuts="ArrowLeft"
        aria-label={previousLabel}
      >
        <ChevronLeft className="h-4 w-4" />
      </Button>
      <span
        className="min-w-20 text-center text-xs font-medium tabular-nums text-ink3"
        aria-live="polite"
      >
        Page {page + 1} of {pageCount}
      </span>
      <Button
        variant="quiet"
        size="icon"
        onClick={() => onPageChange(Math.min(pageCount - 1, page + 1))}
        disabled={page >= pageCount - 1}
        aria-keyshortcuts="ArrowRight"
        aria-label={nextLabel}
      >
        <ChevronRight className="h-4 w-4" />
      </Button>
    </nav>
  );
}
