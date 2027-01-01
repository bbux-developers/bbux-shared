import type { ListSchema, TableSettings } from '@bbux/types';
import { ModalProvider, TooltipProvider } from '@bbux/ui';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createRef, type ReactNode } from 'react';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';
import { EntitySchemaTable, type EntitySchemaTableProps } from '../EntitySchemaTable';

// The optional list hooks a non-entity list (bbux's logs explorer) needs:
// onRowClick (whole-row activation), onScroll + scrollRef (live-tail pause and
// "jump to newest"), loadingMore (skeleton instead of the spinner). Each test
// also checks the default (prop unset) behaves as before.

interface Row {
  id: string;
  name: string;
}

const ROWS: Row[] = [
  { id: '1', name: 'Ada' },
  { id: '2', name: 'Alan' },
];

const SCHEMA: ListSchema = {
  columns: [{ key: 'name', label: 'Name', type: 'text', kind: 'enum' }],
};

const SETTINGS: TableSettings = {
  groupBy: null,
  subGroupBy: null,
  orderBy: null,
  orderDirection: 'desc',
  visibleColumns: [],
  columnWidths: {},
};

function renderTable(props: Partial<EntitySchemaTableProps<Row>> = {}) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const wrap = (ui: ReactNode) => (
    <QueryClientProvider client={qc}>
      <MemoryRouter>
        <TooltipProvider>
          <ModalProvider>{ui}</ModalProvider>
        </TooltipProvider>
      </MemoryRouter>
    </QueryClientProvider>
  );
  return render(
    wrap(
      <EntitySchemaTable<Row>
        title="People"
        schema={SCHEMA}
        rows={ROWS}
        newLabel="person"
        isLoading={false}
        error={null}
        emptyIcon={null}
        emptyTitle="None"
        emptyDescription=""
        rowKey={(r) => r.id}
        activeFilters={{}}
        onFiltersChange={() => {}}
        tableSettings={SETTINGS}
        onTableSettingsChange={() => {}}
        selectable={false}
        {...props}
      />,
    ),
  );
}

function rowEl(id: string): HTMLElement {
  const el = document.querySelector<HTMLElement>(`[data-row-id="${id}"]`);
  if (!el) throw new Error(`row ${id} not rendered`);
  return el;
}

describe('EntitySchemaTable onRowClick', () => {
  it('calls onRowClick with the row on a click anywhere in it', async () => {
    const onRowClick = vi.fn();
    renderTable({ onRowClick });
    await userEvent.click(screen.getByText('Alan'));
    expect(onRowClick).toHaveBeenCalledTimes(1);
    expect(onRowClick).toHaveBeenCalledWith(ROWS[1]);
  });

  it('makes the row focusable and opens it on Enter', () => {
    const onRowClick = vi.fn();
    renderTable({ onRowClick });
    const row = rowEl('1');
    expect(row).toHaveAttribute('tabindex', '0');
    expect(row).toHaveAttribute('data-clickable', 'true');
    row.focus();
    fireEvent.keyDown(row, { key: 'Enter' });
    // Once: the row handles it, the table's global Enter skips it.
    expect(onRowClick).toHaveBeenCalledTimes(1);
    expect(onRowClick).toHaveBeenCalledWith(ROWS[0]);
  });

  it('opens the keyboard-cursor row on Enter (j then Enter)', () => {
    const onRowClick = vi.fn();
    renderTable({ onRowClick });
    fireEvent.keyDown(document.body, { key: 'j' }); // cursor → row 0
    fireEvent.keyDown(document.body, { key: 'j' }); // → row 1
    fireEvent.keyDown(document.body, { key: 'Enter' });
    expect(onRowClick).toHaveBeenCalledWith(ROWS[1]);
  });

  it('leaves ⌘K and other letter chords to the app, and still moves with the bare letters', () => {
    const onRowClick = vi.fn();
    renderTable({ onRowClick, selectable: true });
    expect(fireEvent.keyDown(document.body, { key: 'k', metaKey: true })).toBe(true);
    fireEvent.keyDown(document.body, { key: 'j' });
    expect(fireEvent.keyDown(document.body, { key: 'k', metaKey: true })).toBe(true);
    expect(fireEvent.keyDown(document.body, { key: 'j', ctrlKey: true })).toBe(true);
    fireEvent.keyDown(document.body, { key: 'Enter' });
    expect(onRowClick).toHaveBeenCalledWith(ROWS[0]);
  });

  it('leaves interactive children alone (row actions)', async () => {
    const onRowClick = vi.fn();
    const onAction = vi.fn();
    renderTable({
      onRowClick,
      renderRowActions: (r) => (
        <button type="button" onClick={() => onAction(r.id)}>
          act {r.id}
        </button>
      ),
    });
    await userEvent.click(screen.getByText('act 2'));
    expect(onAction).toHaveBeenCalledWith('2');
    expect(onRowClick).not.toHaveBeenCalled();
  });

  it('is off by default: rows are not focusable or clickable', async () => {
    renderTable();
    const row = rowEl('1');
    expect(row).not.toHaveAttribute('tabindex');
    expect(row).not.toHaveAttribute('data-clickable');
  });

  it('keeps the detail link working when onRowClick is unset', () => {
    renderTable({ detailPathBase: '/people' });
    const link = screen.getByText('Ada').closest('a');
    expect(link).toHaveAttribute('href', '/people/1');
  });
});

describe('EntitySchemaTable scroll hooks', () => {
  it('hands the scroll container to scrollRef and reports scrollTop', () => {
    const onScroll = vi.fn();
    const scrollRef = createRef<HTMLDivElement>();
    renderTable({ onScroll, scrollRef });
    const el = scrollRef.current;
    expect(el).not.toBeNull();
    expect(el).toHaveAttribute('data-slot', 'table-container');
    if (!el) return;
    el.scrollTop = 120;
    fireEvent.scroll(el);
    expect(onScroll).toHaveBeenLastCalledWith(120);
  });

  it('accepts a callback ref', () => {
    const got: Array<HTMLDivElement | null> = [];
    renderTable({ scrollRef: (el) => got.push(el) });
    expect(got.some((el) => el?.dataset.slot === 'table-container')).toBe(true);
  });
});

describe('EntitySchemaTable loadingMore', () => {
  it('replaces the spinner row while the next page loads', () => {
    renderTable({
      onLoadMore: () => {},
      hasMore: true,
      isFetchingMore: true,
      loadingMore: <p>Loading older lines</p>,
    });
    expect(screen.getByText('Loading older lines')).toBeInTheDocument();
    expect(screen.queryByText('Loading more…')).not.toBeInTheDocument();
  });

  it('keeps the default spinner text when unset', () => {
    renderTable({ onLoadMore: () => {}, hasMore: true, isFetchingMore: true });
    expect(screen.getByText('Loading more…')).toBeInTheDocument();
  });
});

describe('EntitySchemaTable column resize', () => {
  it('draws the line under the cursor from the moment the edge is pressed', () => {
    const { container } = renderTable();
    const edge = container.querySelector('th .cursor-col-resize') as HTMLElement;
    fireEvent.mouseDown(edge, { clientX: 240 });
    expect(screen.getByTestId('resize-guide')).toHaveStyle({ left: '240px' });
    fireEvent.mouseMove(window, { clientX: 300 });
    expect(screen.getByTestId('resize-guide')).toHaveStyle({ left: '300px' });
    fireEvent.mouseUp(window, { clientX: 300 });
    expect(screen.queryByTestId('resize-guide')).toBeNull();
  });
});
