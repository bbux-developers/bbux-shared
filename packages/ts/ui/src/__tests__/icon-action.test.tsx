import { act, fireEvent, render, screen } from '@testing-library/react';
import { Trash2 } from 'lucide-react';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { TooltipProvider } from '../tooltip';
import { IconAction } from '../icon-action';

beforeAll(() => {
  globalThis.ResizeObserver ??= class {
    observe() {}
    unobserve() {}
    disconnect() {}
  } as unknown as typeof ResizeObserver;
});

function renderAction(props: { disabled?: boolean; disabledReason?: string }) {
  const onClick = vi.fn();
  render(
    <TooltipProvider delayDuration={0}>
      <IconAction label="Delete" icon={<Trash2 />} onClick={onClick} testid="act" {...props} />
    </TooltipProvider>,
  );
  return { onClick, button: screen.getByTestId('act') };
}

describe('IconAction disabled with a reason', () => {
  it('stays focusable as aria-disabled, ignores clicks and explains on focus', async () => {
    const { onClick, button } = renderAction({ disabled: true, disabledReason: 'Not yours' });
    expect(button.tagName).toBe('BUTTON');
    expect(button).not.toBeDisabled();
    expect(button).toHaveAttribute('aria-disabled', 'true');
    fireEvent.click(button);
    expect(onClick).not.toHaveBeenCalled();
    act(() => button.focus());
    expect(button).toHaveFocus();
    expect((await screen.findAllByText('Not yours')).length).toBeGreaterThan(0);
  });

  it('is natively disabled without a reason', () => {
    const { button } = renderAction({ disabled: true });
    expect(button).toBeDisabled();
    expect(button).not.toHaveAttribute('aria-disabled');
  });
});
