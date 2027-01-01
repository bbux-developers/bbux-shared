// @vitest-environment jsdom
import { fireEvent, render, screen } from '@testing-library/react';
import { House } from 'lucide-react';
import { expect, it, vi } from 'vitest';
import { AppLayout, NavItem } from '../app-layout';
import { ModalProvider } from '../modal-context';

vi.stubGlobal('matchMedia', () => ({
  matches: false,
  addEventListener: vi.fn(),
  removeEventListener: vi.fn(),
}));

const layout = (phoneNav?: React.ReactNode) =>
  render(
    <ModalProvider>
    <AppLayout
      brand="Acme"
      nav={
        <ul>
          <NavItem link={<a href="/" />} label="Home" icon={House} isActive count={3} />
          <NavItem link={<a href="/work" />} label="Work" icon={House} isActive={false} />
        </ul>
      }
      header="Here"
      phoneNav={phoneNav}
    >
      The page
    </AppLayout>
    </ModalProvider>,
  );

it('colours the open page and fades the rest', () => {
  layout();
  const icon = (name: string) =>
    screen.getByRole('link', { name }).querySelector('svg')?.getAttribute('class');
  expect(icon('Home')).toContain('text-primary');
  expect(icon('Home')).not.toContain('opacity-30');
  expect(icon('Work')).toContain('opacity-30');
  expect(screen.getByText('3')).toBeTruthy();
});

it('opens the side menu from the top row on a phone, unless the app has its own phone menu', () => {
  const trigger = () =>
    document.querySelector('[data-sidebar="trigger"]')?.getAttribute('class') ?? '';
  const { unmount } = layout();
  expect(trigger()).not.toContain('max-md:hidden');
  unmount();
  layout(false);
  expect(trigger()).toContain('max-md:hidden');
});

it('folds the side menu with the keyboard', () => {
  layout();
  const state = () =>
    document.querySelector('[data-slot="sidebar"]')?.getAttribute('data-state');
  expect(state()).toBe('expanded');
  fireEvent.keyDown(window, { key: '/', metaKey: true });
  expect(state()).toBe('collapsed');
});
