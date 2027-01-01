// @vitest-environment jsdom
import { act, render, waitFor } from '@testing-library/react';
import { toast } from 'sonner';
import { expect, it, vi } from 'vitest';
import { ModalProvider, useModals } from '../modal-context';
import { ModalAwareToaster } from '../modal-aware-toaster';

vi.stubGlobal('matchMedia', () => ({
  matches: false,
  addEventListener: vi.fn(),
  removeEventListener: vi.fn(),
}));

it('moves toasts to the left while a panel is open', async () => {
  let open = () => {};
  function Opener() {
    const { openModal } = useModals();
    open = () => void openModal(() => <p>Panel</p>);
    return null;
  }
  render(
    <ModalProvider>
      <Opener />
      <ModalAwareToaster />
    </ModalProvider>,
  );
  act(() => void toast.success('Saved'));
  const side = () =>
    document.querySelector('[data-sonner-toaster]')?.getAttribute('data-x-position');
  await waitFor(() => expect(side()).toBe('right'));
  act(() => open());
  await waitFor(() => expect(side()).toBe('left'));
});
