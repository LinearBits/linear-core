import { useCallback, useEffect, useRef, useState, type ReactNode, type RefObject } from 'react';
import { ArrowDown, ArrowUp, ArrowUpDown } from 'lucide-react';
import { EmptyState, Skeleton } from '@linearbits/design/ui/feedback';
import { chromeText } from '@linearbits/design/ui/chromeTypography';
import { focusRing, RADIUS_SHELL } from '@linearbits/design/ui/typography';
import { cn } from '@linearbits/design/ui/cn';

export interface DataTableColumn<Row> {
  readonly key: string;
  readonly header: string;
  readonly render: (row: Row) => ReactNode;
  readonly align?: 'left' | 'right' | undefined;
  readonly sortable?: boolean | undefined;
  /** Header read by screen readers only (an actions column). */
  readonly headerHidden?: boolean | undefined;
  /** Let long cell text wrap instead of staying on one line. */
  readonly wrap?: boolean | undefined;
}

/** Row ticks for bulk actions; keys come from `rowKey`. */
export interface DataTableSelection {
  readonly selected: ReadonlySet<string>;
  /** `range` is true for a shift-click (tick everything since the last tick). */
  readonly onToggle: (key: string, index: number, range: boolean) => void;
  readonly onToggleAll: () => void;
}

function SelectAll({
  rows,
  selected,
  onToggleAll,
  keys,
}: {
  readonly rows: number;
  readonly selected: ReadonlySet<string>;
  readonly onToggleAll: () => void;
  readonly keys: readonly string[];
}) {
  const ref = useRef<HTMLInputElement>(null);
  const ticked = keys.filter((key) => selected.has(key)).length;
  const all = rows > 0 && ticked === rows;
  useEffect(() => {
    if (ref.current) ref.current.indeterminate = ticked > 0 && !all;
  }, [ticked, all]);
  return (
    <input
      ref={ref}
      type="checkbox"
      aria-label={all ? 'Untick every row on this page' : 'Tick every row on this page'}
      checked={all}
      disabled={rows === 0}
      onChange={onToggleAll}
      className="erp-check accent-[var(--eh)]"
    />
  );
}

/** `field` ascending, `-field` descending. */
export type SortValue = string | undefined;

function SortGlyph({
  active,
  descending,
}: {
  readonly active: boolean;
  readonly descending: boolean;
}) {
  if (!active) return <ArrowUpDown aria-hidden="true" className="size-3 opacity-40" />;
  return descending ? (
    <ArrowDown aria-hidden="true" className="size-3" />
  ) : (
    <ArrowUp aria-hidden="true" className="size-3" />
  );
}

const FOCUSABLE_INSIDE =
  'a[href], button:not(:disabled), input:not(:disabled), select:not(:disabled), textarea:not(:disabled), [tabindex]:not([tabindex="-1"])';

/**
 * Horizontal overflow needs a scroll stop even when some columns have no controls.
 */
function useNeedsScrollStop(scrollerRef: RefObject<HTMLDivElement | null>): boolean {
  const [needs, setNeeds] = useState(false);
  const measure = useCallback(() => {
    const scroller = scrollerRef.current;
    if (!scroller) return;
    const horizontal = scroller.scrollWidth > scroller.clientWidth + 1;
    const vertical = scroller.scrollHeight > scroller.clientHeight + 1;
    setNeeds(horizontal || (vertical && scroller.querySelector(FOCUSABLE_INSIDE) === null));
  }, [scrollerRef]);
  useEffect(measure);
  useEffect(() => {
    const scroller = scrollerRef.current;
    if (!scroller || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(measure);
    observer.observe(scroller);
    if (scroller.firstElementChild) observer.observe(scroller.firstElementChild);
    return () => observer.disconnect();
  }, [scrollerRef, measure]);
  return needs;
}

/**
 * The ERP's list table on Learn tokens: sticky header, sortable columns, row
 * activation by click or Enter, a skeleton while loading, and a designed
 * empty state. Horizontal overflow becomes a labelled, focusable region, so
 * the keyboard can reach columns without any controls.
 * `sortClearable` lets a third click on the sorted column clear the sort.
 */
export function DataTable<Row>({
  label,
  columns,
  rows,
  rowKey,
  loading = false,
  empty,
  sort,
  onSort,
  onRowActivate,
  failed = false,
  footer,
  selection,
  activeKey,
  sortClearable = false,
}: {
  readonly label: string;
  readonly columns: readonly DataTableColumn<Row>[];
  readonly rows: readonly Row[];
  readonly rowKey: (row: Row, index: number) => string;
  readonly loading?: boolean;
  readonly empty: {
    readonly icon?: ReactNode;
    readonly title: string;
    readonly hint?: string;
    readonly action?: ReactNode;
  };
  readonly sort?: SortValue;
  readonly onSort?: ((next: SortValue) => void) | undefined;
  readonly onRowActivate?: ((row: Row) => void) | undefined;
  /** A load error is showing above the table: no "nothing here" claim. */
  readonly failed?: boolean;
  /** Totals row(s), rendered as the table's `<tfoot>`. */
  readonly footer?: ReactNode;
  /** A tick column for bulk actions. */
  readonly selection?: DataTableSelection | undefined;
  /** The keyboard cursor's row (`j` / `k`), highlighted and scrolled into view. */
  readonly activeKey?: string | null | undefined;
  /** Ascending, descending, then unsorted (`onSort(undefined)`) on the same column. */
  readonly sortClearable?: boolean | undefined;
}) {
  const sortKey = sort?.replace(/^-/, '');
  const descending = sort?.startsWith('-') ?? false;
  const showSkeleton = loading && rows.length === 0;
  const keys = rows.map((row, index) => rowKey(row, index));
  const bodyRef = useRef<HTMLTableSectionElement>(null);
  useEffect(() => {
    if (!activeKey) return;
    const row = bodyRef.current?.querySelector<HTMLElement>(
      `tr[data-row-key="${CSS.escape(activeKey)}"]`,
    );
    row?.scrollIntoView({ block: 'nearest' });
  }, [activeKey]);
  const scrollerRef = useRef<HTMLDivElement>(null);
  const scrollStop = useNeedsScrollStop(scrollerRef);
  const nextSort = (key: string, active: boolean): SortValue => {
    if (!active) return key;
    if (!descending) return `-${key}`;
    return sortClearable ? undefined : key;
  };

  return (
    <div
      ref={scrollerRef}
      {...(scrollStop ? { tabIndex: 0, role: 'region', 'aria-label': label } : {})}
      className={cn(
        'erp-table max-h-[72dvh] overflow-auto border border-edge bg-panel shadow-[0_1px_2px_color-mix(in_oklab,var(--text)_6%,transparent)]',
        RADIUS_SHELL,
        scrollStop && focusRing,
      )}
    >
      <table
        className={cn(chromeText.sm, 'w-full border-collapse text-start')}
        aria-label={label}
        aria-busy={loading}
      >
        <thead className="sticky top-0 z-[1] bg-panel2 backdrop-blur-sm">
          <tr>
            {selection && (
              <th scope="col" className="w-8 border-b border-edge ps-[var(--erp-cell-x,0.75rem)]">
                <SelectAll
                  rows={rows.length}
                  keys={keys}
                  selected={selection.selected}
                  onToggleAll={selection.onToggleAll}
                />
              </th>
            )}
            {columns.map((column) => {
              const active = sortKey === column.key;
              const align = column.align === 'right' ? 'text-end' : 'text-start';
              return (
                <th
                  key={column.key}
                  scope="col"
                  aria-sort={active ? (descending ? 'descending' : 'ascending') : undefined}
                  className={cn(
                    chromeText.xs,
                    align,
                    'whitespace-nowrap border-b border-edge px-[var(--erp-cell-x,0.75rem)] py-1.5 font-semibold tracking-wide text-ink3 uppercase text-[0.66rem]',
                  )}
                >
                  {column.sortable && onSort ? (
                    <button
                      type="button"
                      className={cn(
                        'inline-flex items-center gap-1 rounded tracking-wide uppercase hover:text-ink',
                        focusRing,
                      )}
                      onClick={() => onSort(nextSort(column.key, active))}
                    >
                      {column.header}
                      <SortGlyph active={active} descending={descending} />
                    </button>
                  ) : column.headerHidden ? (
                    <span className="sr-only">{column.header}</span>
                  ) : (
                    column.header
                  )}
                </th>
              );
            })}
          </tr>
        </thead>
        <tbody ref={bodyRef}>
          {showSkeleton &&
            Array.from({ length: 6 }, (_, i) => (
              <tr key={`skeleton-${i}`} className="border-b border-edge last:border-b-0">
                {selection && <td />}
                {columns.map((column) => (
                  <td key={column.key}>
                    <Skeleton
                      className="h-3.5 w-[70%]"
                      {...(i === 0 ? { ariaLabel: 'Loading rows' } : {})}
                    />
                  </td>
                ))}
              </tr>
            ))}
          {!showSkeleton &&
            rows.map((row, index) => {
              const key = keys[index]!;
              const ticked = selection?.selected.has(key) ?? false;
              return (
                <tr
                  key={key}
                  data-row-key={key}
                  data-active={activeKey === key ? 'true' : undefined}
                  aria-selected={selection ? ticked : undefined}
                  tabIndex={onRowActivate ? 0 : undefined}
                  onClick={
                    onRowActivate
                      ? (event) => {
                          if (
                            (event.target as HTMLElement).closest(
                              'button, a, input, select, textarea',
                            )
                          )
                            return;
                          onRowActivate(row);
                        }
                      : undefined
                  }
                  onKeyDown={
                    onRowActivate
                      ? (event) => {
                          // Keys on a control inside the row belong to that control.
                          if (event.target !== event.currentTarget) return;
                          if (event.key === 'Enter' || event.key === ' ') {
                            event.preventDefault();
                            onRowActivate(row);
                          }
                        }
                      : undefined
                  }
                  className={cn(
                    'border-b border-edge last:border-b-0',
                    onRowActivate &&
                      'cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/70 focus-visible:ring-inset',
                    loading && 'opacity-60',
                    ticked && 'erp-row--ticked',
                  )}
                >
                  {selection && (
                    <td className="w-8 ps-[var(--erp-cell-x,0.75rem)]">
                      <input
                        type="checkbox"
                        checked={ticked}
                        aria-label="Tick this row"
                        onClick={(event) => {
                          event.stopPropagation();
                          selection.onToggle(key, index, event.shiftKey);
                        }}
                        onChange={() => undefined}
                        className="erp-check accent-[var(--eh)]"
                      />
                    </td>
                  )}
                  {columns.map((column) => (
                    <td
                      key={column.key}
                      className={cn(
                        'text-ink2',
                        column.wrap
                          ? 'whitespace-normal break-words'
                          : 'max-w-[22rem] truncate whitespace-nowrap',
                        column.align === 'right' && 'text-end tabular-nums',
                      )}
                    >
                      {column.render(row)}
                    </td>
                  ))}
                </tr>
              );
            })}
        </tbody>
        {footer && rows.length > 0 && (
          <tfoot className="border-t border-edge bg-panel2 font-medium text-ink">{footer}</tfoot>
        )}
      </table>
      {!loading && !failed && rows.length === 0 && (
        <EmptyState
          className="py-10"
          icon={empty.icon}
          title={empty.title}
          {...(empty.hint ? { hint: empty.hint } : {})}
          action={empty.action}
        />
      )}
    </div>
  );
}
