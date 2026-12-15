import {
  isColumnVisible,
  isDefaultTableSettings,
  type ListSchema,
  type TableSettings,
  toggleColumn,
} from '@bbux/types';
import { ModalProvider, TooltipProvider } from '@bbux/ui';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import type { ReactNode } from 'react';
import { MemoryRouter, Outlet, Route, Routes } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';
import { EntitySchemaTable, type EntitySchemaTableProps } from '../EntitySchemaTable';

interface Row {
  id: string;
  name: string;
  role: string;
}

const ROWS: Row[] = [{ id: '1', name: 'Ada', role: 'Engineer' }];

const SCHEMA: ListSchema = {
  columns: [
    { key: 'name', label: 'Name', type: 'text', kind: 'enum', width: 222 },
    { key: 'role', label: 'Role', type: 'text', kind: 'enum' },
  ],
};

const SETTINGS: TableSettings = {
  groupBy: null,
  subGroupBy: null,
  orderBy: null,
  orderDirection: 'desc',
  visibleColumns: 'all',
  columnWidths: {},
};

function renderTable(props: Partial<EntitySchemaTableProps<Row>>, setToolbar = vi.fn()) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const wrap = (ui: ReactNode) => (
    <QueryClientProvider client={qc}>
      <MemoryRouter>
        <TooltipProvider>
          <ModalProvider>
            <Routes>
              <Route element={<Outlet context={{ setToolbar }} />}>
                <Route path="*" element={ui} />
              </Route>
            </Routes>
          </ModalProvider>
        </TooltipProvider>
      </MemoryRouter>
    </QueryClientProvider>
  );
  render(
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
  return setToolbar;
}

function header(key: string): HTMLElement | null {
  return document.querySelector<HTMLElement>(`thead th[data-col-key="${key}"]`);
}

describe('EntitySchemaTable toolbar', () => {
  it('publishes its state to the surrounding list toolbar by default', () => {
    const setToolbar = renderTable({});
    expect(setToolbar).toHaveBeenCalledWith(expect.objectContaining({ title: 'People' }));
  });

  it('leaves the surrounding list toolbar alone with toolbar={false}', () => {
    const setToolbar = renderTable({ toolbar: false });
    expect(setToolbar).not.toHaveBeenCalled();
    expect(screen.getByText('Ada')).toBeInTheDocument();
  });
});

describe('EntitySchemaTable column width', () => {
  it('starts a column at its schema width', () => {
    renderTable({});
    expect(header('name')?.style.width).toBe('222px');
  });

  it('lets a saved width override the schema width', () => {
    renderTable({ tableSettings: { ...SETTINGS, columnWidths: { name: 150 } } });
    expect(header('name')?.style.width).toBe('150px');
  });
});

describe("visibleColumns: 'all'", () => {
  it('shows every column, including ones the settings never listed', () => {
    renderTable({});
    expect(header('name')).not.toBeNull();
    expect(header('role')).not.toBeNull();
    expect(isColumnVisible(SETTINGS, 'added-later')).toBe(true);
    expect(isDefaultTableSettings(SETTINGS, SCHEMA)).toBe(true);
  });

  it('hides one column by expanding all against the schema', () => {
    const next = toggleColumn(SETTINGS, 'role', SCHEMA);
    expect(next.visibleColumns).toEqual(['name']);
    renderTable({ tableSettings: next });
    expect(header('role')).toBeNull();
  });

  it('keeps an explicit list as a list', () => {
    const listed = { ...SETTINGS, visibleColumns: ['name'] };
    expect(toggleColumn(listed, 'role', SCHEMA).visibleColumns).toEqual(['name', 'role']);
  });
});
