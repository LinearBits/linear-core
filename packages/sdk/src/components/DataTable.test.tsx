/**
 * @vitest-environment happy-dom
 */
import { cleanup, fireEvent, render } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DataTable, type DataTableColumn, type SortValue } from './DataTable';

interface Row {
  readonly id: string;
  readonly name: string;
}

const rows: readonly Row[] = [
  { id: 'a', name: 'Alpha' },
  { id: 'b', name: 'A very long room name that should wrap onto a second line' },
];

const columns: readonly DataTableColumn<Row>[] = [
  { key: 'id', header: 'Code', render: (row) => row.id, sortable: true },
  { key: 'name', header: 'Name', render: (row) => row.name, wrap: true },
];

function table(extra: Partial<Parameters<typeof DataTable<Row>>[0]> = {}) {
  return (
    <DataTable<Row>
      label="Rooms"
      columns={columns}
      rows={rows}
      rowKey={(row) => row.id}
      empty={{ title: 'No rooms' }}
      {...extra}
    />
  );
}

afterEach(cleanup);

describe('DataTable sort', () => {
  it('cycles ascending and descending by default', () => {
    const onSort = vi.fn<(next: SortValue) => void>();
    const { getByRole, rerender } = render(table({ onSort }));
    fireEvent.click(getByRole('button', { name: 'Code' }));
    expect(onSort).toHaveBeenLastCalledWith('id');
    rerender(table({ onSort, sort: 'id' }));
    fireEvent.click(getByRole('button', { name: 'Code' }));
    expect(onSort).toHaveBeenLastCalledWith('-id');
    rerender(table({ onSort, sort: '-id' }));
    fireEvent.click(getByRole('button', { name: 'Code' }));
    expect(onSort).toHaveBeenLastCalledWith('id');
  });

  it('clears the sort on the third click with sortClearable', () => {
    const onSort = vi.fn<(next: SortValue) => void>();
    const { getByRole } = render(table({ onSort, sort: '-id', sortClearable: true }));
    fireEvent.click(getByRole('button', { name: 'Code' }));
    expect(onSort).toHaveBeenLastCalledWith(undefined);
  });
});

describe('DataTable column wrap', () => {
  it('truncates by default and wraps a column that asks to', () => {
    const { getByText } = render(table());
    const code = getByText('a').closest('td');
    const name = getByText('Alpha').closest('td');
    expect(code?.className).toContain('truncate');
    expect(name?.className).toContain('whitespace-normal');
    expect(name?.className).not.toContain('truncate');
  });
});

describe('DataTable scroll region', () => {
  let overflow = false;
  beforeEach(() => {
    overflow = false;
    vi.spyOn(HTMLElement.prototype, 'scrollWidth', 'get').mockImplementation(() =>
      overflow ? 800 : 300,
    );
    vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockImplementation(() => 300);
  });
  afterEach(() => vi.restoreAllMocks());

  it('is not a tab stop while it fits', () => {
    const { getByRole } = render(table());
    const scroller = getByRole('table', { name: 'Rooms' }).parentElement!;
    expect(scroller.hasAttribute('tabindex')).toBe(false);
    expect(scroller.hasAttribute('role')).toBe(false);
  });

  it('becomes a labelled, focusable region when it overflows with nothing focusable inside', () => {
    overflow = true;
    const { getByRole } = render(table());
    const region = getByRole('region', { name: 'Rooms' });
    expect(region.getAttribute('tabindex')).toBe('0');
    expect(region.contains(getByRole('table', { name: 'Rooms' }))).toBe(true);
  });

  it('still provides a keyboard scroll stop when wide rows contain controls', () => {
    overflow = true;
    const { getByRole } = render(table({ onRowActivate: () => undefined }));
    expect(getByRole('region', { name: 'Rooms' }).getAttribute('tabindex')).toBe('0');
  });
});
