import { act, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { BbuxCatchAll, type CatchAllPage } from '../bbux-catch-all';
import { BbuxPage } from '../bbux-page';
import type { PreviewMessage } from '../preview/protocol';
import { configureSite, resetSiteConfig } from '../site';
import { registry } from './fixtures';

const NotFound = () => <p>Page not found</p>;
const realParent = window.parent;

function replyWith(status: number, body: unknown) {
  const fetchMock = vi.fn(async () => new Response(JSON.stringify(body), { status }));
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

function enterPreview(path: string) {
  const postMessage = vi.fn();
  Object.defineProperty(window, 'parent', { value: { postMessage }, configurable: true });
  window.history.replaceState({}, '', `${path}?bbux-preview=1`);
  return postMessage;
}

const readyOf = (post: ReturnType<typeof vi.fn>) =>
  post.mock.calls.map((c) => c[0] as PreviewMessage).find((m) => m.type === 'ready');

describe('BbuxCatchAll', () => {
  beforeEach(() => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
  });
  afterEach(() => {
    Object.defineProperty(window, 'parent', { value: realParent, configurable: true });
    window.history.replaceState({}, '', '/');
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    resetSiteConfig();
  });

  it('renders the page bbux has at the path, through the layout', async () => {
    const fetchMock = replyWith(200, {
      path: '/new-page',
      title: 'New page',
      description: 'Made in bbux',
      blocks: [{ id: 'h', type: 'Hero', props: { heading: 'Made in bbux' } }],
      publishedAt: '2026-12-04T00:00:00Z',
    });
    const seen: (CatchAllPage | null)[] = [];
    render(
      <BbuxCatchAll
        path="/new-page/"
        registry={registry}
        notFound={<NotFound />}
        layout={(content, page) => {
          seen.push(page);
          return <main data-title={page?.title ?? ''}>{content}</main>;
        }}
      />,
    );
    expect(await screen.findByText('Made in bbux')).toBeInTheDocument();
    expect(fetchMock).toHaveBeenCalledWith('/_bbux/page?path=%2Fnew-page', expect.anything());
    expect(screen.getByRole('main')).toHaveAttribute('data-title', 'New page');
    expect(seen[0]).toBeNull();
    expect(seen.at(-1)).toEqual({ path: '/new-page', title: 'New page', description: 'Made in bbux' });
    expect(screen.queryByText('Page not found')).not.toBeInTheDocument();
  });

  it('shows NotFound when bbux has no page there, or the read fails', async () => {
    replyWith(404, { error: 'not found' });
    const { unmount } = render(<BbuxCatchAll path="/nope" registry={registry} notFound={<NotFound />} />);
    expect(await screen.findByText('Page not found')).toBeInTheDocument();
    unmount();
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('Failed to fetch')));
    await act(async () => {
      render(<BbuxCatchAll path="/nope" registry={registry} notFound={<NotFound />} />);
    });
    expect(screen.getByText('Page not found')).toBeInTheDocument();
  });

  it('renders initialData for its path at once', () => {
    vi.stubGlobal('fetch', vi.fn(() => new Promise<Response>(() => {})));
    render(
      <BbuxCatchAll
        path="/prerendered"
        registry={registry}
        notFound={<NotFound />}
        initialData={{
          path: '/prerendered',
          title: 'Prerendered',
          description: '',
          blocks: [{ id: 'h', type: 'Hero', props: { heading: 'From the snapshot' } }],
          publishedAt: null,
        }}
      />,
    );
    expect(screen.getByText('From the snapshot')).toBeInTheDocument();
  });

  describe('in the editor preview', () => {
    it('says ready with catchAll and renders the blocks the editor sends', () => {
      const fetchMock = vi.fn();
      vi.stubGlobal('fetch', fetchMock);
      const post = enterPreview('/brand-new');
      render(<BbuxCatchAll path="/brand-new" registry={registry} notFound={<NotFound />} />);
      expect(fetchMock).not.toHaveBeenCalled();
      expect(screen.getByText('Page not found')).toBeInTheDocument();
      expect(readyOf(post)).toMatchObject({ type: 'ready', path: '/brand-new', catchAll: true });
      act(() => {
        window.dispatchEvent(
          new MessageEvent('message', {
            data: {
              source: 'bbux-editor',
              type: 'render',
              blocks: [{ id: 'h', type: 'Hero', props: { heading: 'Draft' } }],
            },
            origin: window.location.origin,
          }),
        );
      });
      expect(screen.getByText('Draft')).toBeInTheDocument();
      expect(screen.queryByText('Page not found')).not.toBeInTheDocument();
    });

    it('a BbuxPage reports catchAll only when configureSite declares one', () => {
      vi.stubGlobal('fetch', vi.fn());
      let post = enterPreview('/');
      const { unmount } = render(<BbuxPage path="/" registry={registry} fallback={<NotFound />} />);
      expect(readyOf(post)).not.toHaveProperty('catchAll');
      unmount();
      configureSite({ pages: [{ path: '/', title: 'Home' }], catchAll: true });
      post = enterPreview('/');
      render(<BbuxPage path="/" registry={registry} fallback={<NotFound />} />);
      expect(readyOf(post)).toMatchObject({ catchAll: true });
    });
  });
});
