import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AppThemeProvider, ModeMenuItems, ModePicker, ThemePicker, useAppTheme } from '../appearance';
import { DropdownMenu, DropdownMenuContent } from '../dropdown-menu';
import css from '../theme.css?raw';
import { ENV_TOKENS, THEME_TOKENS, THEMES, type ThemeId } from '../themes';

const root = document.documentElement;
const KEY = 'test-theme';
const option = (name: string) => screen.getByRole('radio', { name });
const show = (children: React.ReactNode) =>
  render(<AppThemeProvider storageKey={KEY}>{children}</AppThemeProvider>);

beforeEach(() => {
  vi.stubGlobal('matchMedia', () => ({
    matches: false,
    addListener() {},
    removeListener() {},
    addEventListener() {},
    removeEventListener() {},
  }));
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  );
  root.dataset.theme = 'nord';
});

afterEach(() => {
  cleanup();
  localStorage.clear();
  delete root.dataset.theme;
  root.className = '';
  vi.unstubAllGlobals();
});

describe('ThemePicker', () => {
  it('starts on the theme the page was painted in, changes it and keeps it', () => {
    show(<ThemePicker />);
    expect(screen.getAllByRole('radio')).toHaveLength(THEMES.length);
    expect(option('Nord')).toBeChecked();
    fireEvent.click(option('Gruvbox'));
    expect(option('Gruvbox')).toBeChecked();
    expect(root.dataset.theme).toBe('gruvbox');
    expect(localStorage.getItem(KEY)).toBe('gruvbox');
  });

  it('leaves the theme alone and only tells the app, when the app saves it', () => {
    const save = vi.fn();
    show(<ThemePicker value="gruvbox" onChange={save} />);
    expect(option('Gruvbox')).toBeChecked();
    fireEvent.click(option('Catppuccin'));
    expect(save).toHaveBeenCalledExactlyOnceWith('catppuccin');
    expect(root.dataset.theme).toBe('nord');
    expect(localStorage.getItem(KEY)).toBeNull();
  });
});

describe('AppThemeProvider', () => {
  it('goes back to the first theme when the stored one is not known', () => {
    root.dataset.theme = 'gone';
    show(<ThemePicker />);
    expect(option('Buttercream')).toBeChecked();
    expect(root.dataset.theme).toBe('buttercream');
  });

  it('follows a change made in another tab, and ignores anything else', () => {
    show(<ThemePicker />);
    const tell = (key: string, newValue: string) =>
      act(() => void window.dispatchEvent(new StorageEvent('storage', { key, newValue })));
    tell('other', 'gruvbox');
    tell(KEY, 'gone');
    expect(root.dataset.theme).toBe('nord');
    tell(KEY, 'synthwave');
    expect(root.dataset.theme).toBe('synthwave');
    expect(option('Synthwave')).toBeChecked();
  });

  it('says what is missing when it is not there', () => {
    const quiet = vi.spyOn(console, 'error').mockImplementation(() => {});
    const Lost = () => useAppTheme().theme as ThemeId;
    expect(() => render(<Lost />)).toThrow('AppThemeProvider');
    quiet.mockRestore();
  });
});

describe('light and dark', () => {
  it('changes from the tabs', () => {
    show(<ModePicker />);
    expect(screen.getByRole('tab', { name: 'System' })).toHaveAttribute('aria-selected', 'true');
    fireEvent.mouseDown(screen.getByRole('tab', { name: 'Dark' }));
    expect(root).toHaveClass('dark');
    expect(localStorage.getItem('theme')).toBe('dark');
  });

  it('changes from a menu, which marks the one in use', () => {
    show(
      <DropdownMenu open>
        <DropdownMenuContent>
          <ModeMenuItems />
        </DropdownMenuContent>
      </DropdownMenu>,
    );
    expect(screen.getByRole('menuitem', { name: /System/ })).toHaveTextContent('Current');
    fireEvent.click(screen.getByRole('menuitem', { name: 'Dark' }));
    expect(root).toHaveClass('dark');
  });
});

describe('theme.css', () => {
  const block = (selector: string) => {
    const start = css.indexOf(`\n${selector} {`);
    expect(start, selector).toBeGreaterThanOrEqual(0);
    return css.slice(start, css.indexOf('}', start));
  };

  it.each(THEMES.map((t) => t.id))('%s sets every colour it has to', (id) => {
    const base = `[data-theme="${id}"]`;
    for (const selector of [base, `${base}.dark`])
      for (const token of THEME_TOKENS) expect(block(selector)).toContain(`--${token}:`);
    for (const selector of [`${base}.env-local`, `${base}.dark.env-local`])
      for (const token of ENV_TOKENS) expect(block(selector)).toContain(`--${token}:`);
  });

  it('has no theme the picker leaves out', () => {
    const ids = [...css.matchAll(/^\[data-theme="([\w-]+)"\] \{/gm)].map((m) => m[1]);
    expect(ids).toEqual(THEMES.map((t) => t.id));
  });
});
