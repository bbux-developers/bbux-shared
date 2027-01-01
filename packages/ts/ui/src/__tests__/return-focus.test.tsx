// @vitest-environment jsdom
import { act, render, screen, waitFor } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { ModalProvider, useModals, useReturnFocus } from '../modal-context';

vi.stubGlobal('matchMedia', () => ({
  matches: false,
  addEventListener: vi.fn(),
  removeEventListener: vi.fn(),
}));

function Field({ id }: { id: string }) {
  return <input aria-label="Search" ref={useReturnFocus<HTMLInputElement>(id)} />;
}

it('gives the keyboard back to the panel underneath when the one on top closes', async () => {
  let modals!: ReturnType<typeof useModals>;
  function Opener() {
    modals = useModals();
    return null;
  }
  render(
    <ModalProvider>
      <Opener />
    </ModalProvider>,
  );
  act(() => void modals.openModal((m) => <Field id={m.id} />));
  const field = screen.getByLabelText('Search');
  expect(document.activeElement).not.toBe(field);
  act(() => void modals.openModal(<p>On top</p>));
  act(() => modals.closeActive());
  await waitFor(() => expect(document.activeElement).toBe(field));
});
