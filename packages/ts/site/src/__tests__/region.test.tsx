import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { BbuxPage } from '../bbux-page';
import { BbuxRegion } from '../bbux-region';
import type { EditorMessage, PreviewMessage } from '../preview/protocol';
import { createRegistry, defineBlock } from '../registry';
import { configureSite, getSiteRegions, resetSiteConfig } from '../site';
import type { Block } from '../types';
import { registry } from './fixtures';

const NavBar = defineBlock({
  type: 'NavBar',
  label: 'Navigation',
  fields: {
    links: {
      kind: 'list',
      label: 'Links',
      itemLabel: 'Link',
      itemFields: { label: { kind: 'text', label: 'Label' }, href: { kind: 'text', label: 'Href' } },
    },
  },
  defaults: { links: [] },
  component: ({ links }: { links: { label: string; href: string }[] }) => (
    <nav data-testid="nav">
      {links.map((l) => (
        <a key={l.href} href={l.href}>
          {l.label}
        </a>
      ))}
    </nav>
  ),
});
const headerRegistry = createRegistry([NavBar]);
const defaultHeader: Block[] = [
  { id: 'n1', type: 'NavBar', props: { links: [{ label: 'Default link', href: '/a' }] } },
];

function respond(routes: Record<string, { status: number; body: unknown }>) {
  const fetchMock = vi.fn(async (url: string) => {
    const hit = Object.entries(routes).find(([prefix]) => url.startsWith(prefix));
    const { status, body } = hit ? hit[1] : { status: 404, body: { error: 'not found' } };
    return new Response(JSON.stringify(body), { status });
  });
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

const realParent = window.parent;
function enterPreview() {
  const postMessage = vi.fn();
  Object.defineProperty(window, 'parent', { value: { postMessage }, configurable: true });
  window.history.replaceState({}, '', '/?bbux-preview=1');
  return postMessage;
}
function fromEditor(data: Omit<EditorMessage, 'source'> & Record<string, unknown>) {
  act(() => {
    window.dispatchEvent(
      new MessageEvent('message', { data: { source: 'bbux-editor', ...data }, origin: window.location.origin }),
    );
  });
}

describe('BbuxRegion', () => {
  beforeEach(() => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    configureSite({
      pages: [{ path: '/', title: 'Home' }],
      regions: { header: { registry: headerRegistry, defaultBlocks: defaultHeader }, 'Bad Name': { registry: headerRegistry, defaultBlocks: [] } },
    });
  });
  afterEach(() => {
    resetSiteConfig();
    Object.defineProperty(window, 'parent', { value: realParent, configurable: true });
    window.history.replaceState({}, '', '/');
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('ignores invalid region names and labels the rest', () => {
    expect(getSiteRegions().map((r) => [r.name, r.label])).toEqual([['header', 'Header']]);
  });

  it('falls back to the default blocks when bbux has never published the region', async () => {
    const fetchMock = respond({});
    render(<BbuxRegion name="header" />);
    expect(screen.getByText('Default link')).toBeInTheDocument();
    await act(async () => {});
    expect(fetchMock).toHaveBeenCalledWith('/_bbux/region?name=header', expect.anything());
    expect(screen.getByText('Default link')).toBeInTheDocument();
    expect(document.querySelector('[data-bbux-region]')).toBeNull();
  });

  it('renders the published blocks once they arrive', async () => {
    respond({
      '/_bbux/region': {
        status: 200,
        body: { name: 'header', blocks: [{ id: 'n1', type: 'NavBar', props: { links: [{ label: 'Published', href: '/p' }] } }], publishedAt: 'x' },
      },
    });
    render(<BbuxRegion name="header" />);
    await act(async () => {});
    expect(screen.getByText('Published')).toBeInTheDocument();
    expect(screen.queryByText('Default link')).toBeNull();
  });

  it('renders nothing for an undeclared region', () => {
    respond({});
    const { container } = render(<BbuxRegion name="footer" />);
    expect(container).toBeEmptyDOMElement();
  });

  describe('in preview', () => {
    const page: Block[] = [{ id: 'h1', type: 'Hero', props: { heading: 'Page draft' } }];

    function mount() {
      respond({});
      const post = enterPreview();
      render(
        <>
          <BbuxRegion name="header" />
          <BbuxPage path="/" registry={registry} defaultBlocks={[{ id: 'h0', type: 'Hero', props: { heading: 'Page default' } }]} />
        </>,
      );
      return post;
    }
    const sent = (post: ReturnType<typeof vi.fn>) => post.mock.calls.map((c) => c[0] as PreviewMessage);

    it('announces the regions in ready', () => {
      const post = mount();
      const ready = sent(post).find((m) => m.type === 'ready');
      expect(ready && ready.type === 'ready' && ready.regions).toEqual([
        {
          name: 'header',
          label: 'Header',
          registry: [expect.objectContaining({ type: 'NavBar', label: 'Navigation' })],
          defaultBlocks: defaultHeader,
        },
      ]);
    });

    it('keeps the published region, unselectable, until the editor sends its draft', () => {
      const post = mount();
      fromEditor({ type: 'render', blocks: page });
      expect(screen.getByText('Page draft')).toBeInTheDocument();
      expect(screen.getByText('Default link').closest('[data-bbux-block-id]')).toBeNull();
      post.mockClear();
      fireEvent.click(screen.getByText('Default link'));
      expect(sent(post)).toEqual([{ source: 'bbux-preview', type: 'select', id: null }]);
    });

    it('renders region drafts selectable alongside the page draft', async () => {
      const post = mount();
      fromEditor({
        type: 'render',
        blocks: page,
        regions: {
          header: [{ id: 'r1', type: 'NavBar', props: { links: [{ label: 'Draft link', href: '/d' }] } }],
        },
      });
      await act(async () => {});
      expect(screen.getByText('Draft link').closest('[data-bbux-block-id]')?.getAttribute('data-bbux-block-id')).toBe('r1');
      expect(screen.getByText('Page draft').closest('[data-bbux-block-id]')?.getAttribute('data-bbux-block-id')).toBe('h1');
      post.mockClear();
      fireEvent.click(screen.getByText('Draft link'));
      expect(sent(post)).toEqual([{ source: 'bbux-preview', type: 'select', id: 'r1' }]);
      post.mockClear();
      fireEvent.click(screen.getByText('Page draft'));
      expect(sent(post)).toEqual([{ source: 'bbux-preview', type: 'select', id: 'h1' }]);
    });

    it('keeps the page content when the editor sends only region drafts', async () => {
      mount();
      fromEditor({
        type: 'render',
        regions: { header: [{ id: 'r1', type: 'NavBar', props: { links: [{ label: 'Draft link', href: '/d' }] } }] },
      });
      await act(async () => {});
      expect(screen.getByText('Draft link')).toBeInTheDocument();
      expect(screen.getByText('Page default')).toBeInTheDocument();
    });

    it('draws the end-of-region drop line after the region\'s last block, not the page\'s', async () => {
      mount();
      fromEditor({
        type: 'render',
        blocks: page,
        regions: { header: [{ id: 'r1', type: 'NavBar', props: { links: [{ label: 'Draft link', href: '/d' }] } }] },
        dropIndicator: { beforeId: null, label: 'Drop here', region: 'header' },
      });
      await act(async () => {});
      const rects = new Map<Element, DOMRect>();
      const at = (top: number) => ({ top, left: 0, right: 100, bottom: top + 10, width: 100, height: 10, x: 0, y: top, toJSON: () => ({}) }) as DOMRect;
      rects.set(screen.getByTestId('nav'), at(0));
      rects.set(screen.getByText('Page draft').closest('[data-bbux-block-id] > *')!, at(100));
      vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
        return rects.get(this) ?? at(0);
      });
      fromEditor({
        type: 'render',
        blocks: page,
        regions: { header: [{ id: 'r1', type: 'NavBar', props: { links: [{ label: 'Draft link', href: '/d' }] } }] },
        dropIndicator: { beforeId: null, label: 'Drop here!', region: 'header' },
      });
      await act(async () => {});
      const line = document.querySelector<HTMLElement>('[data-bbux-overlay-box="drop"]')!;
      expect(line.style.display).toBe('block');
      expect(parseFloat(line.style.top)).toBeLessThan(20);
    });
  });
});
