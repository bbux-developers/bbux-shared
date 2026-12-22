import { ModalProvider } from '../modal-context';
import { fireEvent, renderHook } from '@testing-library/react';
import type { ReactNode } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { usePageShortcuts, useSubmitShortcut } from '../shortcuts';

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
});
