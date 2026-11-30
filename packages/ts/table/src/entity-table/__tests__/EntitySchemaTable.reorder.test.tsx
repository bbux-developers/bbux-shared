import type { ListSchema, TableSettings } from '@bbux/types';
import { ModalProvider, TooltipProvider } from '@bbux/ui';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createRef, type ReactNode } from 'react';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';
import { EntitySchemaTable, type EntitySchemaTableProps } from '../EntitySchemaTable';

// The headerless / reorderable list hooks (bbux's All content types and
// dashboard cards): showHeader, emptyState, onReorder (keyboard + native DnD).
// Each test also checks the default (prop unset) behaves as before.

interface Row {
  id: string;
  name: string;
}

const ROWS: Row[] = [
  { id: '1', name: 'Ada' },
  { id: '2', name: 'Alan' },
  { id: '3', name: 'Grace' },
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

describe('EntitySchemaTable showHeader', () => {
  it('renders the column header row by default', () => {
    renderTable();
    expect(screen.getByRole('columnheader', { name: /name/i })).toBeInTheDocument();
  });

  it('omits the header row when showHeader is false, rows still render', () => {
    renderTable({ showHeader: false });
    expect(document.querySelector('thead')).toBeNull();
    expect(screen.getByText('Ada')).toBeInTheDocument();
  });

  it('omits the skeleton header too while loading', () => {
    renderTable({ showHeader: false, rows: [], isLoading: true });
    expect(document.querySelector('thead')).toBeNull();
  });
});

describe('EntitySchemaTable emptyState', () => {
  it('shows the built-in empty state by default', () => {
    renderTable({ rows: [], emptyTitle: 'Nothing here' });
    expect(screen.getByText('Nothing here')).toBeInTheDocument();
  });

  it('replaces it with the given node when the list is genuinely empty', () => {
    renderTable({
      rows: [],
      emptyTitle: 'Nothing here',
      emptyState: <div data-testid="custom-empty">Custom</div>,
    });
    expect(screen.getByTestId('custom-empty')).toBeInTheDocument();
    expect(screen.queryByText('Nothing here')).toBeNull();
  });

  it('keeps the filtered no-matches note when filters are active', () => {
    renderTable({
      rows: [],
      activeFilters: { name: ['x'] },
      emptyState: <div data-testid="custom-empty">Custom</div>,
    });
    expect(screen.queryByTestId('custom-empty')).toBeNull();
  });
});

describe('EntitySchemaTable onReorder', () => {
  it('renders no drag handles without onReorder', () => {
    renderTable();
    expect(screen.queryAllByTestId('row-drag-handle')).toHaveLength(0);
  });

  it('renders one handle per row', () => {
    renderTable({ onReorder: () => {} });
    expect(screen.getAllByTestId('row-drag-handle')).toHaveLength(3);
  });

  it('ArrowDown on a focused handle moves the row down one place', () => {
    const onReorder = vi.fn();
    renderTable({ onReorder });
    const handle = rowEl('1').querySelector<HTMLElement>('[data-testid="row-drag-handle"]');
    if (!handle) throw new Error('no handle');
    handle.focus();
    fireEvent.keyDown(handle, { key: 'ArrowDown' });
    expect(onReorder).toHaveBeenCalledWith(['2', '1', '3']);
  });

  it('ArrowUp on the first row does nothing', () => {
    const onReorder = vi.fn();
    renderTable({ onReorder });
    const handle = rowEl('1').querySelector<HTMLElement>('[data-testid="row-drag-handle"]');
    if (!handle) throw new Error('no handle');
    fireEvent.keyDown(handle, { key: 'ArrowUp' });
    expect(onReorder).not.toHaveBeenCalled();
  });

  it('dragging a row by its handle onto another row reports the new order', () => {
    const onReorder = vi.fn();
    renderTable({ onReorder });
    const handle = rowEl('1').querySelector<HTMLElement>('[data-testid="row-drag-handle"]');
    if (!handle) throw new Error('no handle');
    fireEvent.mouseDown(handle);
    expect(rowEl('1')).toHaveAttribute('draggable', 'true');
    fireEvent.dragStart(rowEl('1'));
    expect(rowEl('1')).toHaveAttribute('data-dragging', 'true');
    fireEvent.dragOver(rowEl('3'));
    expect(rowEl('3')).toHaveAttribute('data-drop-target', 'after');
    fireEvent.drop(rowEl('3'));
    expect(onReorder).toHaveBeenCalledWith(['2', '3', '1']);
    expect(rowEl('1')).not.toHaveAttribute('data-dragging');
  });

  it('a drag not started from the handle is not a reorder', () => {
    const onReorder = vi.fn();
    renderTable({ onReorder });
    expect(rowEl('2')).not.toHaveAttribute('draggable');
    fireEvent.dragStart(rowEl('2'));
    fireEvent.dragOver(rowEl('1'));
    fireEvent.drop(rowEl('1'));
    expect(onReorder).not.toHaveBeenCalled();
  });

  it('is ignored while grouping is active', () => {
    renderTable({ onReorder: () => {}, tableSettings: { ...SETTINGS, groupBy: 'name' } });
    expect(screen.queryAllByTestId('row-drag-handle')).toHaveLength(0);
  });
});
