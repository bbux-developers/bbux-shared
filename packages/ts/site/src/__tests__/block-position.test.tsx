import { act, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { BbuxPage, renderBlocks } from '../bbux-page';
import { BlockPositionProvider, useBlockPosition } from '../block-position';
import { createRegistry, defineBlock } from '../registry';
import type { Block, PageData } from '../types';

/** A block that prints its position, e.g. "a 0/3 prev=- next=B:b". */
function Probe({ name }: { name: string }) {
  const { index, count, prev, next } = useBlockPosition();
  const n = (x?: { type: string; id: string }) => (x ? `${x.type}:${x.id}` : '-');
  return <p data-testid="probe">{`${name} ${index}/${count} prev=${n(prev)} next=${n(next)}`}</p>;
}

const probe = (type: string) =>
  defineBlock({
    type,
    label: type,
    fields: { name: { kind: 'text', label: 'Name' } },
    defaults: { name: type },
    component: Probe,
  });

const registry = createRegistry([probe('A'), probe('B'), probe('C')]);

const lines = () => screen.queryAllByTestId('probe').map((el) => el.textContent);

const b = (id: string, type: string, hidden?: boolean): Block => ({
  id,
  type,
  props: { name: id },
  ...(hidden ? { hidden } : {}),
});

function pageWith(blocks: Block[]): PageData {
  return { path: '/', title: 'Home', description: '', blocks, publishedAt: '2026-12-02T00:00:00Z' };
}

const realParent = window.parent;

afterEach(() => {
  Object.defineProperty(window, 'parent', { value: realParent, configurable: true });
  window.history.replaceState({}, '', '/');
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('useBlockPosition', () => {
  it('outside a page returns { index: -1, count: 0 } without throwing', () => {
    render(<Probe name="solo" />);
    expect(lines()).toEqual(['solo -1/0 prev=- next=-']);
  });

  it('BlockPositionProvider supplies a position by hand', () => {
    render(
      <BlockPositionProvider value={{ index: 2, count: 5, next: { type: 'B', id: 'x' } }}>
        <Probe name="manual" />
      </BlockPositionProvider>,
    );
    expect(lines()).toEqual(['manual 2/5 prev=- next=B:x']);
  });

  it('renderBlocks gives each block its index, count and neighbours', () => {
    render(<>{renderBlocks([b('a', 'A'), b('b', 'B'), b('c', 'C')], registry)}</>);
    expect(lines()).toEqual(['a 0/3 prev=- next=B:b', 'b 1/3 prev=A:a next=C:c', 'c 2/3 prev=B:b next=-']);
  });

  it('skips hidden and unknown blocks: their neighbours see each other', () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    render(
      <>{renderBlocks([b('a', 'A'), b('h', 'B', true), b('u', 'Gone'), b('c', 'C')], registry)}</>,
    );
    expect(lines()).toEqual(['a 0/2 prev=- next=C:c', 'c 1/2 prev=A:a next=-']);
  });

  it('renders a site fallback through renderBlocks with positions', () => {
    vi.stubGlobal('fetch', vi.fn(() => new Promise<Response>(() => {})));
    const defaultBlocks = [b('a', 'A'), b('c', 'C')];
    render(<BbuxPage path="/" registry={registry} fallback={renderBlocks(defaultBlocks, registry)} />);
    expect(lines()).toEqual(['a 0/2 prev=- next=C:c', 'c 1/2 prev=A:a next=-']);
  });

  it('<BbuxPage> provides positions for published blocks', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response(JSON.stringify(pageWith([b('b', 'B'), b('h', 'A', true), b('a', 'A')])))),
    );
    render(<BbuxPage path="/" registry={registry} fallback={<p>Fallback</p>} />);
    await screen.findByText(/^b /);
    expect(lines()).toEqual(['b 0/2 prev=- next=A:a', 'a 1/2 prev=B:b next=-']);
  });

  describe('preview mode', () => {
    function enterPreview() {
      Object.defineProperty(window, 'parent', { value: { postMessage: vi.fn() }, configurable: true });
      window.history.replaceState({}, '', '/?bbux-preview=1');
    }
    function renderMessage(blocks: Block[]) {
      act(() => {
        window.dispatchEvent(
          new MessageEvent('message', {
            data: { source: 'bbux-editor', type: 'render', blocks },
            origin: window.location.origin,
          }),
        );
      });
    }

    it('counts visible blocks only; hidden ones show striped but are not neighbours', () => {
      enterPreview();
      render(<BbuxPage path="/" registry={registry} fallback={<p>Fallback</p>} />);
      renderMessage([b('a', 'A'), b('h', 'B', true), b('c', 'C')]);
      expect(screen.getByText('Hidden on this page')).toBeInTheDocument();
      expect(lines()).toEqual(['a 0/2 prev=- next=C:c', 'c 1/2 prev=A:a next=-']);
    });

    it('follows a reorder render message', () => {
      enterPreview();
      render(<BbuxPage path="/" registry={registry} fallback={<p>Fallback</p>} />);
      renderMessage([b('a', 'A'), b('b', 'B'), b('c', 'C')]);
      expect(lines()).toEqual(['a 0/3 prev=- next=B:b', 'b 1/3 prev=A:a next=C:c', 'c 2/3 prev=B:b next=-']);
      renderMessage([b('c', 'C'), b('a', 'A'), b('b', 'B')]);
      expect(lines()).toEqual(['c 0/3 prev=- next=A:a', 'a 1/3 prev=C:c next=B:b', 'b 2/3 prev=A:a next=-']);
    });
  });
});
