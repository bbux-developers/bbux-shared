// @vitest-environment jsdom
import { afterEach, expect, it } from 'vitest';
import { syncFavicon } from '../favicon';

const root = document.documentElement;
const draw = ({ primary, sidebar }: { primary: string; sidebar: string }) =>
  `<svg fill="${primary}" color="${sidebar}"/>`;
const icon = () =>
  decodeURIComponent(
    document.querySelector("link[rel='icon']")?.getAttribute('href') ?? '',
  );
let stop = () => {};

afterEach(() => {
  stop();
  document.head.innerHTML = '';
  root.removeAttribute('style');
  root.removeAttribute('data-theme');
});

it('follows both colours when the theme changes', async () => {
  document.head.innerHTML = '<link rel="icon" href="/favicon.svg" />';
  root.style.setProperty('--primary', 'red');
  root.style.setProperty('--sidebar', 'black');
  stop = syncFavicon(draw);
  expect(icon()).toContain('fill="red" color="black"');
  root.style.setProperty('--sidebar', 'white');
  root.setAttribute('data-theme', 'ocean');
  await new Promise((r) => setTimeout(r, 0));
  expect(icon()).toContain('fill="red" color="white"');
});

it('keeps the plain icon when the theme has no accent', () => {
  document.head.innerHTML = '<link rel="icon" href="/favicon.svg" />';
  stop = syncFavicon(draw);
  expect(icon()).toBe('/favicon.svg');
});
