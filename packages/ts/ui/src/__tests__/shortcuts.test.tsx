import { ModalProvider, useModals } from '../modal-context';
import { TooltipProvider } from '../tooltip';
import { fireEvent, render, renderHook, screen, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import { describe, expect, it, vi } from 'vitest';
import {
  isTyping,
  useKeyShortcuts,
  usePageShortcuts,
  usePanelShortcuts,
  useSubmitShortcut,
} from '../shortcuts';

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

describe('useKeyShortcuts', () => {
  it('matches the exact modifier combo, with mod for meta or ctrl', () => {
    const del = vi.fn();
    renderHook(() => useKeyShortcuts({ 'mod+backspace': del }), { wrapper });
    fireEvent.keyDown(window, { key: 'Backspace' });
    fireEvent.keyDown(window, { key: 'Backspace', metaKey: true, altKey: true });
    expect(del).not.toHaveBeenCalled();
    fireEvent.keyDown(window, { key: 'Backspace', ctrlKey: true });
    expect(del).toHaveBeenCalledOnce();
  });

  it('shift falls back to the unshifted combo when it has no binding', () => {
    const copy = vi.fn();
    const plain = vi.fn();
    renderHook(() => useKeyShortcuts({ 'mod+shift+c': copy, 'alt+arrowup': plain }), {
      wrapper,
    });
    fireEvent.keyDown(window, { key: 'c', metaKey: true });
    expect(copy).not.toHaveBeenCalled();
    fireEvent.keyDown(window, { key: 'C', metaKey: true, shiftKey: true });
    fireEvent.keyDown(window, { key: 'ArrowUp', altKey: true, shiftKey: true });
    expect(copy).toHaveBeenCalledOnce();
    expect(plain).toHaveBeenCalledOnce();
  });

  it('skips typing targets unless whileTyping', () => {
    const page = vi.fn();
    const always = vi.fn();
    renderHook(
      () => {
        useKeyShortcuts({ 'mod+k': page });
        useKeyShortcuts({ 'mod+k': always }, { whileTyping: true });
      },
      { wrapper },
    );
    const input = document.createElement('input');
    document.body.appendChild(input);
    fireEvent.keyDown(input, { key: 'k', metaKey: true });
    input.remove();
    expect(page).not.toHaveBeenCalled();
    expect(always).toHaveBeenCalledOnce();
  });

  it('leaves a key alone that something nearer has already handled', () => {
    const app = vi.fn();
    renderHook(() => useKeyShortcuts({ 'mod+k': app }, { anyModal: true, whileTyping: true }), {
      wrapper,
    });
    const claim = (e: KeyboardEvent) => e.preventDefault();
    document.addEventListener('keydown', claim);
    fireEvent.keyDown(document.body, { key: 'k', metaKey: true });
    document.removeEventListener('keydown', claim);
    expect(app).not.toHaveBeenCalled();
    fireEvent.keyDown(document.body, { key: 'k', metaKey: true });
    expect(app).toHaveBeenCalledOnce();
  });

  it('is page-scoped by default and fires under any modal with anyModal', async () => {
    const page = vi.fn();
    const always = vi.fn();
    function Screen() {
      const { openModal } = useModals();
      useKeyShortcuts({ x: page });
      useKeyShortcuts({ x: always }, { anyModal: true });
      return (
        <button
          type="button"
          data-testid="open"
          onClick={() => openModal(() => <div data-testid="body" />)}
        />
      );
    }
    render(
      <TooltipProvider>
        <ModalProvider>
          <Screen />
        </ModalProvider>
      </TooltipProvider>,
    );
    fireEvent.click(screen.getByTestId('open'));
    await waitFor(() => expect(screen.getByTestId('body')).toBeTruthy());
    fireEvent.keyDown(window, { key: 'x' });
    expect(page).not.toHaveBeenCalled();
    expect(always).toHaveBeenCalledOnce();
  });

  it('skips while a popover is open unless whileOverlay', () => {
    const blocked = vi.fn();
    const allowed = vi.fn();
    renderHook(
      () => {
        useKeyShortcuts({ f: blocked });
        useKeyShortcuts({ f: allowed }, { whileOverlay: true });
      },
      { wrapper },
    );
    const popper = document.createElement('div');
    popper.setAttribute('data-radix-popper-content-wrapper', '');
    document.body.appendChild(popper);
    fireEvent.keyDown(window, { key: 'f' });
    popper.remove();
    expect(blocked).not.toHaveBeenCalled();
    expect(allowed).toHaveBeenCalledOnce();
  });
});

describe('isTyping', () => {
  it('treats focus inside a cmdk menu as typing', () => {
    const root = document.createElement('div');
    root.setAttribute('cmdk-root', '');
    const item = document.createElement('div');
    root.appendChild(item);
    document.body.appendChild(root);
    const e = new KeyboardEvent('keydown', { key: 'a' });
    Object.defineProperty(e, 'target', { value: item });
    expect(isTyping(e)).toBe(true);
    root.remove();
  });
});
