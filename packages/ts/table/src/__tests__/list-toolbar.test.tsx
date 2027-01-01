import { type ActiveFilters, defaultTableSettings, type ListSchema } from '@bbux/types';
import { ModalProvider, TooltipProvider } from '@bbux/ui';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { schemaToFilterFields } from '../entity-table/SchemaRender';
import { ListToolbar, type ListToolbarProps } from '../list-toolbar';

const SCHEMA: ListSchema = {
  columns: [
    { key: 'title', label: 'Title', type: 'text', sortable: true },
    {
      key: 'status',
      label: 'Status',
      type: 'text',
      kind: 'enum',
      values: [{ value: 'todo', label: 'Todo' }],
    },
  ],
};
const DEFAULTS = { ...defaultTableSettings(SCHEMA), groupBy: 'status', visibleColumns: ['title'] };

function Harness(props: Partial<ListToolbarProps>) {
  const [filters, setFilters] = useState<ActiveFilters>({});
  const [settings, setSettings] = useState(DEFAULTS as ReturnType<typeof defaultTableSettings>);
  return (
    <QueryClientProvider client={new QueryClient()}>
      <TooltipProvider>
        <ModalProvider>
          <ListToolbar
            title="Tickets"
            total={3}
            schema={SCHEMA}
            filterFields={schemaToFilterFields(SCHEMA)}
            activeFilters={filters}
            onFiltersChange={setFilters}
            tableSettings={settings}
            onTableSettingsChange={setSettings}
            defaultSettings={DEFAULTS}
            {...props}
          />
          <output>{JSON.stringify({ filters, groupBy: settings.groupBy })}</output>
        </ModalProvider>
      </TooltipProvider>
    </QueryClientProvider>
  );
}

const state = () => JSON.parse(screen.getByRole('status', { hidden: true }).textContent ?? '');

describe('ListToolbar', () => {
  it('opens the filter menu with F or /', async () => {
    render(<Harness />);
    await userEvent.keyboard('f');
    expect(await screen.findByPlaceholderText('Add filter…')).toBeInTheDocument();
    await userEvent.keyboard('{Escape}');
    await userEvent.keyboard('/');
    expect(await screen.findByPlaceholderText('Add filter…')).toBeInTheDocument();
  });

  it('keeps the display options open when D follows Escape before the filter menu is gone', async () => {
    render(<Harness />);
    await userEvent.keyboard('f');
    const search = await screen.findByPlaceholderText('Add filter…');
    fireEvent.keyDown(search, { key: 'Escape' });
    fireEvent.keyDown(document.body, { key: 'd' });
    await act(() => new Promise((r) => setTimeout(r, 100)));
    expect(screen.getByRole('button', { name: 'Reset' })).toBeInTheDocument();
  });

  it('resets display options to the list defaults, not to every column', async () => {
    render(<Harness />);
    await userEvent.keyboard('d');
    await userEvent.click(await screen.findByRole('button', { name: 'Status' }));
    await userEvent.click(screen.getByRole('button', { name: 'Reset' }));
    expect(state().groupBy).toBe('status');
    expect(screen.getByRole('button', { name: 'Status' })).not.toHaveClass('border-primary');
  });

  it('shows chart and New only when the list has them, and turns filters off with no rows', async () => {
    const onNew = vi.fn();
    const { rerender } = render(<Harness total={0} />);
    expect(screen.queryByRole('button', { name: 'Chart view' })).toBeNull();
    expect(screen.queryByTestId('entity-new')).toBeNull();
    expect(screen.getByRole('button', { name: 'Filter' })).toBeDisabled();
    rerender(<Harness onNew={onNew} newLabel="New ticket" chartCount={async () => 1} />);
    await userEvent.keyboard('n');
    expect(onNew).toHaveBeenCalledTimes(1);
    expect(screen.getByRole('button', { name: 'Chart view' })).toBeEnabled();
  });

  it('charts its own fields when given them, and the filter fields otherwise', async () => {
    const [field] = schemaToFilterFields(SCHEMA).filter((f) => f.kind === 'static');
    const chartFields = [{ ...field, label: 'Team' }];
    const { rerender } = render(<Harness chartCount={async () => 1} />);
    await userEvent.keyboard('c');
    expect(await screen.findByTestId('chart-view-column')).toHaveTextContent('Status');
    await userEvent.keyboard('{Escape}');
    rerender(<Harness chartCount={async () => 1} chartFields={chartFields} />);
    await userEvent.click(await screen.findByRole('button', { name: 'Chart view', hidden: true }));
    expect(await screen.findByText('Team', { selector: '[data-testid=chart-view-column] *' })).toBeInTheDocument();
  });
});
