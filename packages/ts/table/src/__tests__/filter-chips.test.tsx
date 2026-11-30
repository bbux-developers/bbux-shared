import type { FilterField } from '@bbux/types';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Server } from 'lucide-react';
import { describe, expect, it, vi } from 'vitest';
import { FilterChips } from '../filter-chips';

const FIELDS: FilterField[] = [
  {
    kind: 'static',
    key: 'service',
    label: 'Service',
    icon: Server,
    iconClassName: '',
    values: [{ value: 'runner', label: 'Runner' }],
  },
];

function renderChips(onClear?: () => void) {
  const onChange = vi.fn();
  render(
    <QueryClientProvider client={new QueryClient()}>
      <FilterChips
        fields={FIELDS}
        active={{ service: ['runner'] }}
        onChange={onChange}
        onClear={onClear}
      />
    </QueryClientProvider>,
  );
  return onChange;
}

describe('FilterChips Clear', () => {
  it('drops the chips by default', async () => {
    const onChange = renderChips();
    expect(screen.getByText('Runner')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Clear' }));
    expect(onChange).toHaveBeenCalledWith({});
  });

  it('calls onClear instead when given', async () => {
    const onClear = vi.fn();
    const onChange = renderChips(onClear);
    await userEvent.click(screen.getByRole('button', { name: 'Clear' }));
    expect(onClear).toHaveBeenCalledTimes(1);
    expect(onChange).not.toHaveBeenCalled();
  });
});
