import type { ListSchema, TableSettings } from '@bbux/types';
import { ModalProvider, TooltipProvider } from '@bbux/ui';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it } from 'vitest';
import { EntitySchemaTable } from '../EntitySchemaTable';

const SCHEMA: ListSchema = {
  columns: [
    { key: 'name', label: 'Name', type: 'text', kind: 'text' },
    { key: 'status', label: 'Status', type: 'text', kind: 'text' },
  ],
};

function renderLoading(settings: Partial<TableSettings> = {}, selectable = false) {
  render(
    <QueryClientProvider client={new QueryClient()}>
      <MemoryRouter>
        <TooltipProvider>
          <ModalProvider>
            <EntitySchemaTable<{ id: string }>
              title="People"
              schema={SCHEMA}
              rows={[]}
              newLabel="person"
              isLoading
              error={null}
              emptyIcon={null}
              emptyTitle="None"
              emptyDescription=""
              rowKey={(r) => r.id}
              activeFilters={{}}
              onFiltersChange={() => {}}
              tableSettings={{
                groupBy: null,
                subGroupBy: null,
                orderBy: null,
                orderDirection: 'desc',
                visibleColumns: [],
                columnWidths: {},
                ...settings,
              }}
              onTableSettingsChange={() => {}}
              selectable={selectable}
            />
          </ModalProvider>
        </TooltipProvider>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe('EntitySchemaTable while it loads', () => {
  it('shows the real column headings at the widths they will have', () => {
    renderLoading({ columnWidths: { name: 320, status: 90 } });
    expect(screen.getByRole('columnheader', { name: 'Name' }).style.width).toBe('320px');
    expect(screen.getByRole('columnheader', { name: 'Status' }).style.width).toBe('90px');
    expect(screen.getByRole('table').style.tableLayout).toBe('fixed');
  });

  it('leaves room for checkboxes only when rows can be selected', () => {
    renderLoading();
    expect(screen.getAllByRole('columnheader')).toHaveLength(3);
  });

  it('has a gutter for checkboxes when rows can be selected', () => {
    renderLoading({}, true);
    expect(screen.getAllByRole('columnheader')).toHaveLength(4);
  });

  it('shows group bars only when the list is grouped', () => {
    renderLoading({ groupBy: 'status' });
    expect(screen.getAllByTestId('skeleton-group')).toHaveLength(3);
  });

  it('has no group bars without grouping', () => {
    renderLoading();
    expect(screen.queryByTestId('skeleton-group')).toBeNull();
  });
});
