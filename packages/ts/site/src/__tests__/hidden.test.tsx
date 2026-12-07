import { render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PRERENDERED_PAGES_ID, hiddenFromPages, resetCollectionRoutes, routesFromPages, useHiddenPath } from '../routes';

const realParent = window.parent;

function Probe({ path }: { path: string }) {
  return <p>{useHiddenPath(path) ? 'hidden' : 'shown'}</p>;
}

function serve(body: unknown) {
  const fetchMock = vi.fn(async () => new Response(JSON.stringify(body), { status: 200 }));
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

function inline(body: unknown) {
  const el = document.createElement('script');
  el.type = 'application/json';
  el.id = PRERENDERED_PAGES_ID;
  el.textContent = JSON.stringify(body);
  document.body.appendChild(el);
}

describe('hidden pages', () => {
  let warn: ReturnType<typeof vi.spyOn>;
  beforeEach(() => {
    warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    resetCollectionRoutes();
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    warn.mockRestore();
    document.getElementById(PRERENDERED_PAGES_ID)?.remove();
    Object.defineProperty(window, 'parent', { value: realParent, configurable: true });
    window.history.replaceState({}, '', '/');
  });

  it('reads the hidden paths defensively', () => {
    expect(hiddenFromPages({ pages: [], hidden: ['/services/', '/about', 'about', 7, null, '/'] })).toEqual([
      '/services',
      '/about',
      '/',
    ]);
    expect(hiddenFromPages({ pages: [] })).toEqual([]);
    expect(hiddenFromPages({ pages: [], hidden: '/about' })).toEqual([]);
    expect(hiddenFromPages(null)).toEqual([]);
    expect(routesFromPages({ pages: [], hidden: ['/about'] })).toEqual([]);
  });

  it('hides a path the published list marks hidden, ignoring a trailing slash', async () => {
    serve({ pages: [], hidden: ['/services'] });
    render(
      <>
        <div data-testid="a">
          <Probe path="/services/" />
        </div>
        <div data-testid="b">
          <Probe path="/about" />
        </div>
      </>,
    );
    expect(screen.getByTestId('a')).toHaveTextContent('shown');
    expect(await screen.findByText('hidden')).toBeInTheDocument();
    expect(screen.getByTestId('b')).toHaveTextContent('shown');
  });

  it('knows a prerendered page is hidden on first render', () => {
    vi.stubGlobal('fetch', vi.fn(() => new Promise<Response>(() => {})));
    inline({ pages: [], hidden: ['/services'] });
    render(<Probe path="/services" />);
    expect(screen.getByText('hidden')).toBeInTheDocument();
  });

  it('treats an older response without hidden as nothing hidden', async () => {
    const fetchMock = serve({ pages: [] });
    render(<Probe path="/services" />);
    await vi.waitFor(() => expect(fetchMock).toHaveBeenCalled());
    expect(screen.getByText('shown')).toBeInTheDocument();
  });

  it('never hides in the editor preview', () => {
    vi.stubGlobal('fetch', vi.fn(() => new Promise<Response>(() => {})));
    inline({ pages: [], hidden: ['/services'] });
    Object.defineProperty(window, 'parent', { value: { postMessage: vi.fn() }, configurable: true });
    window.history.replaceState({}, '', '/services?bbux-preview=1');
    render(<Probe path="/services" />);
    expect(screen.getByText('shown')).toBeInTheDocument();
  });
});
