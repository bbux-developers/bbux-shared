import { ModalProvider, useModals } from '../modal-context';
import { TooltipProvider } from '../tooltip';
import { fireEvent, render, renderHook, screen, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { usePageShortcuts, usePanelShortcuts, useSubmitShortcut } from '../shortcuts';

const wrapper = ({ children }: { children: ReactNode }) => (
  <ModalProvider>{children}</ModalProvider>
);

describe('page shortcuts', () => {
  it('a shift binding wins over the plain key, which still fires without shift', () => {
    const plain = vi.fn();
    const shifted = vi.fn();
    renderHook(() => usePageShortcuts({ r: plain, 'shift+r': shifted }), { wrapper });
    fireEvent.keyDown(window, { key: 'R', shiftKey: true });
    expect(shifted).toHaveBeenCalledTimes(1);
    expect(plain).not.toHaveBeenCalled();
    fireEvent.keyDown(window, { key: 'r' });
    expect(plain).toHaveBeenCalledTimes(1);
  });

  it('shift falls back to the plain key when there is no shift binding', () => {
    const plain = vi.fn();
    renderHook(() => usePageShortcuts({ r: plain }), { wrapper });
    fireEvent.keyDown(window, { key: 'R', shiftKey: true });
    expect(plain).toHaveBeenCalledTimes(1);
  });
});

describe('submit shortcut', () => {
  it('only fires for the active panel when scoped to one', () => {
    const onSubmit = vi.fn();
    renderHook(() => useSubmitShortcut(onSubmit, true, 'not-open'), { wrapper });
    fireEvent.keyDown(window, { key: 'Enter', metaKey: true });
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it('fires anywhere when not scoped', () => {
    const onSubmit = vi.fn();
    renderHook(() => useSubmitShortcut(onSubmit), { wrapper });
    fireEvent.keyDown(window, { key: 'Enter', ctrlKey: true });
    expect(onSubmit).toHaveBeenCalledOnce();
  });

  it('works on screens rendered outside a ModalProvider', () => {
    const onSubmit = vi.fn();
    renderHook(() => useSubmitShortcut(onSubmit));
    fireEvent.keyDown(window, { key: 'Enter', metaKey: true });
    expect(onSubmit).toHaveBeenCalledOnce();
  });
});

describe('usePanelShortcuts', () => {
  function PanelBody({ modalId, onKey }: { modalId: string; onKey: () => void }) {
    usePanelShortcuts(modalId, { x: onKey });
    return <div data-testid={`panel-${modalId}`} />;
  }

  function OpenTwoPanels({ under, top }: { under: () => void; top: () => void }) {
    const { openModal } = useModals();
    return (
      <button
        type="button"
        data-testid="open-panels"
        onClick={() => {
          openModal(({ id }) => <PanelBody modalId={id} onKey={under} />);
          openModal(({ id }) => <PanelBody modalId={id} onKey={top} />);
        }}
      />
    );
  }

  it('fires only for the active panel of a stack', async () => {
    const under = vi.fn();
    const top = vi.fn();
    render(
      <TooltipProvider>
        <ModalProvider>
          <OpenTwoPanels under={under} top={top} />
        </ModalProvider>
      </TooltipProvider>,
    );
    fireEvent.click(screen.getByTestId('open-panels'));
    await waitFor(() =>
      expect(document.querySelectorAll('[data-testid^="panel-"]')).toHaveLength(2),
    );
    fireEvent.keyDown(window, { key: 'x' });
    expect(top).toHaveBeenCalledTimes(1);
    expect(under).not.toHaveBeenCalled();
  });
});
