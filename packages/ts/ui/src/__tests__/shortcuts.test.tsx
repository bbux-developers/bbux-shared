import { ModalProvider } from '../modal-context';
import { fireEvent, renderHook } from '@testing-library/react';
import type { ReactNode } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { usePageShortcuts } from '../shortcuts';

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
