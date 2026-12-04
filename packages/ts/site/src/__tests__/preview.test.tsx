import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { BbuxPage } from '../bbux-page';
import { createRegistry, defineBlock } from '../registry';
import { isPreviewMode, serializeRegistry, type EditorMessage, type PreviewMessage } from '../preview/protocol';
import { configureSite, resetSiteConfig } from '../site';
import type { Block } from '../types';
import { Cards, Hero, registry } from './fixtures';

const Fallback = () => <p>Hardcoded page</p>;
const realParent = window.parent;

function enterPreview(search = '?bbux-preview=1') {
  const postMessage = vi.fn();
  Object.defineProperty(window, 'parent', { value: { postMessage }, configurable: true });
  window.history.replaceState({}, '', `/${search}`);
  return postMessage;
}

function sent(postMessage: ReturnType<typeof vi.fn>): PreviewMessage[] {
  return postMessage.mock.calls.map((c) => c[0] as PreviewMessage);
}

function fromEditor(data: Omit<EditorMessage, 'source'> & Record<string, unknown>, origin = window.location.origin) {
  act(() => {
    window.dispatchEvent(new MessageEvent('message', { data: { source: 'bbux-editor', ...data }, origin }));
  });
}

/** Give every element a box so the overlay can measure blocks. */
function stubRects() {
  return vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
    if ((this as HTMLElement).style?.display === 'contents') return new DOMRectReadOnly(0, 0, 0, 0);
    const i = [...document.querySelectorAll('section,ul,[data-bbux-placeholder]')].indexOf(this);
    return new DOMRectReadOnly(0, 100 + i * 200, 800, 200);
  });
}

const blocks: Block[] = [
  { id: 'h1', type: 'Hero', props: { heading: 'Draft heading' } },
  { id: 'c1', type: 'Cards', props: { items: [{ title: 'Draft card' }] } },
];

describe('preview mode', () => {
  let fetchMock: ReturnType<typeof vi.fn>;
  beforeEach(() => {
    fetchMock = vi.fn(() => new Promise<Response>(() => {}));
    vi.stubGlobal('fetch', fetchMock);
  });
  afterEach(() => {
    Object.defineProperty(window, 'parent', { value: realParent, configurable: true });
    window.history.replaceState({}, '', '/');
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    vi.useRealTimers();
  });

  describe('detection', () => {
    it('needs the param AND a parent frame', () => {
      expect(isPreviewMode()).toBe(false);
      window.history.replaceState({}, '', '/?bbux-preview=1');
      expect(isPreviewMode()).toBe(false); // top-level window
      enterPreview('?bbux-preview=0');
      expect(isPreviewMode()).toBe(false);
      enterPreview();
      expect(isPreviewMode()).toBe(true);
    });

    it('outside preview mode adds no listeners and still fetches', () => {
      const winAdd = vi.spyOn(window, 'addEventListener');
      const docAdd = vi.spyOn(document, 'addEventListener');
      render(<BbuxPage path="/" registry={registry} fallback={<Fallback />} />);
      expect(fetchMock).toHaveBeenCalledTimes(1);
      const events = [...winAdd.mock.calls, ...docAdd.mock.calls].map((c) => c[0]);
      expect(events).not.toContain('message');
      expect(events).not.toContain('click');
      expect(events).not.toContain('mousemove');
      expect(document.querySelector('[data-bbux-overlay]')).toBeNull();
    });
  });

  it('posts ready with the path and serialised registry, and does not fetch', () => {
    const post = enterPreview();
    render(<BbuxPage path="/services" registry={registry} fallback={<Fallback />} />);
    expect(fetchMock).not.toHaveBeenCalled();
    expect(screen.getByText('Hardcoded page')).toBeInTheDocument();
    expect(post).toHaveBeenCalledWith(
      {
        source: 'bbux-preview',
        type: 'ready',
        path: '/services',
        registry: [
          { type: 'Hero', label: 'Hero', fields: Hero.fields, defaults: Hero.defaults },
          { type: 'Cards', label: 'Cards', fields: Cards.fields, defaults: Cards.defaults },
        ],
      },
      window.location.origin,
    );
    // JSON round-trips unchanged.
    const ready = sent(post).find((m) => m.type === 'ready')!;
    expect(JSON.parse(JSON.stringify(ready))).toEqual(ready);
  });

  describe('E4: site pages and default blocks', () => {
    afterEach(() => resetSiteConfig());

    it('adds sitePages (configureSite) and defaultBlocks to ready, as plain JSON', () => {
      const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
      configureSite({ pages: [{ path: '/', title: 'Home' }, { path: '/services', title: 'Services', extra: 1 } as never] });
      const post = enterPreview();
      const defaults = [
        { id: 'hero', type: 'Hero', props: { heading: 'Hard', onClick: () => {} } },
        { id: 'cards', type: 'Cards', props: {} },
      ] as unknown as Block[];
      render(<BbuxPage path="/" registry={registry} defaultBlocks={defaults} />);
      const ready = sent(post).find((m) => m.type === 'ready')!;
      expect(ready).toMatchObject({
        sitePages: [{ path: '/', title: 'Home' }, { path: '/services', title: 'Services' }],
        defaultBlocks: [
          { id: 'hero', type: 'Hero', props: { heading: 'Hard' } },
          { id: 'cards', type: 'Cards', props: {} },
        ],
      });
      expect(JSON.parse(JSON.stringify(ready))).toEqual(ready);
      expect(warn).toHaveBeenCalledWith(expect.stringContaining('onClick'));
    });

    it('omits both when not configured', () => {
      const post = enterPreview();
      render(<BbuxPage path="/" registry={registry} fallback={<Fallback />} />);
      const ready = sent(post).find((m) => m.type === 'ready')!;
      expect(ready).not.toHaveProperty('sitePages');
      expect(ready).not.toHaveProperty('defaultBlocks');
    });

    it('renders defaultBlocks as the fallback until the first render', () => {
      enterPreview();
      render(<BbuxPage path="/" registry={registry} defaultBlocks={[{ id: 'h', type: 'Hero', props: { heading: 'From defaults' } }]} />);
      expect(screen.getByText('From defaults')).toBeInTheDocument();
    });
  });

  it('renders the blocks of each render message (order and props)', () => {
    enterPreview();
    const { container } = render(<BbuxPage path="/" registry={registry} fallback={<Fallback />} />);
    fromEditor({ type: 'render', blocks });
    expect(screen.getByText('Draft heading')).toBeInTheDocument();
    expect(screen.queryByText('Hardcoded page')).not.toBeInTheDocument();
    const ids = () => [...container.querySelectorAll('[data-bbux-block-id]')].map((e) => e.getAttribute('data-bbux-block-id'));
    expect(ids()).toEqual(['h1', 'c1']);

    fromEditor({ type: 'render', blocks: [{ ...blocks[1] }, { ...blocks[0], props: { heading: 'Edited' } }] });
    expect(ids()).toEqual(['c1', 'h1']);
    expect(screen.getByText('Edited')).toBeInTheDocument();
    // Wrappers generate no box.
    expect((container.querySelector('[data-bbux-block-id]') as HTMLElement).style.display).toBe('contents');
  });

  it('shows hidden blocks as a striped placeholder with the label', () => {
    enterPreview();
    render(<BbuxPage path="/" registry={registry} fallback={<Fallback />} />);
    fromEditor({ type: 'render', blocks: [{ ...blocks[0], hidden: true }] });
    expect(screen.queryByText('Draft heading')).not.toBeInTheDocument();
    expect(screen.getByText('Hero')).toBeInTheDocument();
    expect(screen.getByText('Hidden on this page')).toBeInTheDocument();
    const ph = document.querySelector('[data-bbux-block-id="h1"] [data-bbux-placeholder]') as HTMLElement;
    expect(ph.style.background).toContain('repeating-linear-gradient');
  });

  it('ignores messages from another origin or another source', () => {
    enterPreview();
    render(<BbuxPage path="/" registry={registry} fallback={<Fallback />} />);
    fromEditor({ type: 'render', blocks }, 'https://evil.example');
    expect(screen.getByText('Hardcoded page')).toBeInTheDocument();
    act(() => {
      window.dispatchEvent(
        new MessageEvent('message', {
          data: { source: 'someone-else', type: 'render', blocks },
          origin: window.location.origin,
        }),
      );
    });
    expect(screen.getByText('Hardcoded page')).toBeInTheDocument();
  });

  it('posts select on click (without navigating) and outlines the selection', () => {
    stubRects();
    const post = enterPreview();
    render(<BbuxPage path="/" registry={registry} fallback={<Fallback />} />);
    fromEditor({ type: 'render', blocks });
    const link = screen.getByRole('link', { name: 'Go' });
    const notPrevented = fireEvent.click(link);
    expect(notPrevented).toBe(false); // default (navigation) prevented
    expect(sent(post)).toContainEqual({ source: 'bbux-preview', type: 'select', id: 'h1' });

    const selected = document.querySelector('[data-bbux-overlay-box="selected"]') as HTMLElement;
    expect(selected.style.display).toBe('block');
    expect(selected.style.borderStyle).toBe('solid');
    expect(selected.style.top).toBe('100px');
    expect(selected.textContent).toBe('Hero');
  });

  it('deselects on a click off any block and clears the outline', () => {
    stubRects();
    const post = enterPreview();
    render(<BbuxPage path="/" registry={registry} fallback={<Fallback />} />);
    fromEditor({ type: 'render', blocks, selectedId: 'h1' });
    fireEvent.click(document.body);
    expect(sent(post)).toContainEqual({ source: 'bbux-preview', type: 'select', id: null });
    const selected = document.querySelector('[data-bbux-overlay-box="selected"]') as HTMLElement;
    expect(selected.style.display).toBe('none');
  });

  it('posts escape on Escape, but not while typing', () => {
    const post = enterPreview();
    render(<BbuxPage path="/" registry={registry} fallback={<Fallback />} />);
    fromEditor({ type: 'render', blocks });
    const escapes = () => sent(post).filter((m) => m.type === 'escape');
    const input = document.body.appendChild(document.createElement('input'));
    fireEvent.keyDown(input, { key: 'Escape' });
    expect(escapes()).toHaveLength(0);
    fireEvent.keyDown(document.body, { key: 'Escape' });
    expect(escapes()).toEqual([{ source: 'bbux-preview', type: 'escape' }]);
    input.remove();
  });

  it('posts hover on mouse move (deduped, throttled) and draws a dashed outline', () => {
    vi.useFakeTimers();
    stubRects();
    const post = enterPreview();
    render(<BbuxPage path="/" registry={registry} fallback={<Fallback />} />);
    fromEditor({ type: 'render', blocks });
    const hovers = () => sent(post).filter((m) => m.type === 'hover');

    fireEvent.mouseMove(screen.getByText('Draft card'));
    expect(hovers()).toEqual([{ source: 'bbux-preview', type: 'hover', id: 'c1' }]);
    fireEvent.mouseMove(screen.getByText('Draft heading')); // within the throttle window
    expect(hovers()).toHaveLength(1);
    act(() => void vi.advanceTimersByTime(60));
    expect(hovers().at(-1)).toEqual({ source: 'bbux-preview', type: 'hover', id: 'h1' });
    act(() => void vi.advanceTimersByTime(60));
    fireEvent.mouseMove(screen.getByText('Draft heading')); // same block: not re-sent
    act(() => void vi.advanceTimersByTime(60));
    expect(hovers()).toHaveLength(2);

    const hover = document.querySelector('[data-bbux-overlay-box="hover"]') as HTMLElement;
    expect(hover.style.display).toBe('block');
    expect(hover.style.borderStyle).toBe('dashed');
    expect(hover.textContent).toBe('Hero');
  });

  it('draws the selection the editor sends', () => {
    stubRects();
    enterPreview();
    render(<BbuxPage path="/" registry={registry} fallback={<Fallback />} previewColor="#ff0000" />);
    fromEditor({ type: 'render', blocks, selectedId: 'c1' });
    const selected = document.querySelector('[data-bbux-overlay-box="selected"]') as HTMLElement;
    expect(selected.style.top).toBe('300px');
    expect(selected.textContent).toBe('Cards');
    expect(selected.style.borderColor).toBe('rgb(255, 0, 0)');
  });

  it('outlines in the theme colour the editor sends unless the site sets previewColor', () => {
    stubRects();
    enterPreview();
    const { unmount } = render(<BbuxPage path="/" registry={registry} fallback={<Fallback />} />);
    const selected = () => document.querySelector('[data-bbux-overlay-box="selected"]') as HTMLElement;
    fromEditor({ type: 'render', blocks, selectedId: 'c1' });
    expect(selected().style.borderColor).toBe('rgb(37, 99, 235)');
    fromEditor({ type: 'render', blocks, selectedId: 'c1', theme: { color: '#eab308', foreground: '#1c1917' } });
    expect(selected().style.borderColor).toBe('rgb(234, 179, 8)');
    expect(selected().style.display).toBe('block');
    expect((selected().firstChild as HTMLElement).style.color).toBe('rgb(28, 25, 23)');
    fromEditor({ type: 'render', blocks, selectedId: 'c1', theme: { color: 'red;x', foreground: '#000' } });
    expect(selected().style.borderColor).toBe('rgb(234, 179, 8)');
    unmount();

    render(<BbuxPage path="/" registry={registry} fallback={<Fallback />} previewColor="#ff0000" />);
    fromEditor({ type: 'render', blocks, selectedId: 'c1', theme: { color: '#eab308', foreground: '#1c1917' } });
    expect(selected().style.borderColor).toBe('rgb(255, 0, 0)');
  });

  describe('drop indicator', () => {
    const line = () => document.querySelector('[data-bbux-overlay-box="drop"]') as HTMLElement;

    it('draws a line just above the given block with its label', () => {
      stubRects();
      enterPreview();
      render(<BbuxPage path="/" registry={registry} fallback={<Fallback />} previewColor="#ff0000" />);
      fromEditor({ type: 'render', blocks, dropIndicator: { beforeId: 'c1', label: 'Drop above Cards' } });
      expect(line().style.display).toBe('block');
      expect(line().style.top).toBe('299px'); // c1 top (300) minus half the 3px line
      expect(line().style.left).toBe('0px');
      expect(line().style.width).toBe('800px');
      expect(line().style.backgroundColor).toBe('rgb(255, 0, 0)');
      expect(line().textContent).toBe('Drop above Cards');
    });

    it('draws after the last block when beforeId is null (hidden blocks included)', () => {
      stubRects();
      enterPreview();
      render(<BbuxPage path="/" registry={registry} fallback={<Fallback />} />);
      fromEditor({
        type: 'render',
        blocks: [blocks[0]!, { ...blocks[1]!, hidden: true }],
        dropIndicator: { beforeId: null, label: 'Add Testimonials here' },
      });
      // The hidden block still arrives and draws as the striped placeholder.
      const ph = document.querySelector('[data-bbux-block-id="c1"] [data-bbux-placeholder]') as HTMLElement;
      expect(ph.style.background).toContain('repeating-linear-gradient');
      expect(line().style.display).toBe('block');
      expect(line().style.top).toBe('499px'); // placeholder bottom (300 + 200)
      expect(line().textContent).toBe('Add Testimonials here');
    });

    it('clears the line when a render has no indicator', () => {
      stubRects();
      enterPreview();
      render(<BbuxPage path="/" registry={registry} fallback={<Fallback />} />);
      fromEditor({ type: 'render', blocks, dropIndicator: { beforeId: 'h1', label: 'Drop above Hero' } });
      expect(line().style.display).toBe('block');
      fromEditor({ type: 'render', blocks });
      expect(line().style.display).toBe('none');
    });

    it('ignores a malformed indicator but still renders', () => {
      stubRects();
      enterPreview();
      render(<BbuxPage path="/" registry={registry} fallback={<Fallback />} />);
      for (const bad of [
        'c1',
        { beforeId: 'c1' },
        { beforeId: 7, label: 'x' },
        { label: 'x' },
        [{ beforeId: 'c1', label: 'x' }],
      ]) {
        fromEditor({ type: 'render', blocks, dropIndicator: bad });
        expect(screen.getByText('Draft heading')).toBeInTheDocument();
        expect(line().style.display).toBe('none');
      }
    });
  });

  it('scrolls a block into view on scrollTo', () => {
    stubRects();
    const scrollTo = vi.fn();
    vi.stubGlobal('scrollTo', scrollTo);
    enterPreview();
    render(<BbuxPage path="/" registry={registry} fallback={<Fallback />} />);
    fromEditor({ type: 'render', blocks });
    fromEditor({ type: 'scrollTo', id: 'c1' });
    expect(scrollTo).toHaveBeenCalledWith(expect.objectContaining({ behavior: 'smooth' }));
    fromEditor({ type: 'scrollTo', id: 'missing' });
    expect(scrollTo).toHaveBeenCalledTimes(1);
  });

  it('isolates a throwing block and posts error', () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const Broken = defineBlock({
      type: 'Team',
      label: 'Team',
      fields: { name: { kind: 'text', label: 'Name' } },
      defaults: { name: '' },
      component: ({ name }: { name: string }) => {
        if (!name) throw new Error('no name');
        return <p>{name}</p>;
      },
    });
    const reg = createRegistry([Hero, Broken]);
    const post = enterPreview();
    render(<BbuxPage path="/" registry={reg} fallback={<Fallback />} />);
    fromEditor({
      type: 'render',
      blocks: [blocks[0], { id: 't1', type: 'Team', props: {} }],
    });
    expect(screen.getByText('Draft heading')).toBeInTheDocument();
    expect(screen.getByText("Team couldn't be shown")).toBeInTheDocument();
    expect(sent(post)).toContainEqual({ source: 'bbux-preview', type: 'error', id: 't1', message: 'no name' });

    // A later render with fixed props retries the block.
    fromEditor({ type: 'render', blocks: [blocks[0], { id: 't1', type: 'Team', props: { name: 'Pat' } }] });
    expect(screen.getByText('Pat')).toBeInTheDocument();
  });

  it('removes its listeners and overlay on unmount', () => {
    enterPreview();
    const { unmount } = render(<BbuxPage path="/" registry={registry} fallback={<Fallback />} />);
    expect(document.querySelector('[data-bbux-overlay]')).not.toBeNull();
    unmount();
    expect(document.querySelector('[data-bbux-overlay]')).toBeNull();
  });
});

describe('serializeRegistry', () => {
  it('strips functions and non-JSON values with a warning', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const Odd = defineBlock({
      type: 'Odd',
      label: 'Odd',
      description: 'Has odd defaults',
      fields: { n: { kind: 'number', label: 'N' }, f: { kind: 'text', label: 'F' } },
      defaults: { n: Number.NaN, f: 'ok', onClick: () => {} } as unknown as { n: number; f: string },
      component: (_: { n: number; f: string }) => null,
    });
    const [entry] = serializeRegistry(createRegistry([Odd]));
    expect(entry).toEqual({
      type: 'Odd',
      label: 'Odd',
      description: 'Has odd defaults',
      fields: { n: { kind: 'number', label: 'N' }, f: { kind: 'text', label: 'F' } },
      defaults: { f: 'ok' },
    });
    expect(warn).toHaveBeenCalledWith(expect.stringContaining('Odd.defaults.n, Odd.defaults.onClick'));
    warn.mockRestore();
  });
});
