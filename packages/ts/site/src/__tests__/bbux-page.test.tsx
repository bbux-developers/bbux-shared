import { act, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { BbuxPage } from '../bbux-page';
import type { Block, PageData } from '../types';
import { registry } from './fixtures';

function pageWith(blocks: Block[]): PageData {
  return { path: '/', title: 'Home', description: '', blocks, publishedAt: '2026-12-02T00:00:00Z' };
}

function deferredFetch() {
  let resolve!: (r: Response) => void;
  const fetchMock = vi.fn(() => new Promise<Response>((r) => (resolve = r)));
  vi.stubGlobal('fetch', fetchMock);
  return {
    fetchMock,
    reply: (status: number, body: unknown) => resolve(new Response(JSON.stringify(body), { status })),
  };
}

const Fallback = () => <p>Hardcoded page</p>;

describe('BbuxPage', () => {
  let warn: ReturnType<typeof vi.spyOn>;
  beforeEach(() => {
    warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    warn.mockRestore();
  });

  it('shows the fallback first, then the published blocks in order', async () => {
    const { reply } = deferredFetch();
    const { container } = render(<BbuxPage path="/" registry={registry} fallback={<Fallback />} />);
    expect(screen.getByText('Hardcoded page')).toBeInTheDocument();

    reply(
      200,
      pageWith([
        { id: 'c', type: 'Cards', props: { items: [{ title: 'One' }, { title: 'Two' }] } },
        { id: 'h', type: 'Hero', props: { heading: 'From bbux' } },
      ]),
    );

    expect(await screen.findByText('From bbux')).toBeInTheDocument();
    expect(screen.queryByText('Hardcoded page')).not.toBeInTheDocument();
    const order = [...container.querySelectorAll('[data-testid]')].map((el) =>
      el.getAttribute('data-testid'),
    );
    expect(order).toEqual(['cards', 'hero']);
    expect(screen.getByText('One')).toBeInTheDocument();
  });

  it('merges props over the block defaults', async () => {
    const { reply } = deferredFetch();
    render(<BbuxPage path="/" registry={registry} fallback={<Fallback />} />);
    reply(200, pageWith([{ id: 'h', type: 'Hero', props: { heading: 'Custom' } }]));
    expect(await screen.findByText('Custom')).toBeInTheDocument();
    // `cta` was not stored, so the default shows.
    expect(screen.getByRole('link', { name: 'Go' })).toHaveAttribute('href', '/go');
  });

  it('renders defaultBlocks as the fallback, and a given fallback wins over it', async () => {
    const { reply } = deferredFetch();
    const defaults: Block[] = [{ id: 'h', type: 'Hero', props: { heading: 'Hardcoded hero' } }];
    const { unmount } = render(<BbuxPage path="/" registry={registry} defaultBlocks={defaults} />);
    expect(screen.getByText('Hardcoded hero')).toBeInTheDocument();
    reply(404, { error: 'not found' });
    await Promise.resolve();
    expect(screen.getByText('Hardcoded hero')).toBeInTheDocument();
    unmount();
    deferredFetch();
    render(<BbuxPage path="/" registry={registry} defaultBlocks={defaults} fallback={<Fallback />} />);
    expect(screen.queryByText('Hardcoded hero')).not.toBeInTheDocument();
  });

  it('skips hidden blocks', async () => {
    const { reply } = deferredFetch();
    render(<BbuxPage path="/" registry={registry} fallback={<Fallback />} />);
    reply(
      200,
      pageWith([
        { id: 'h', type: 'Hero', props: { heading: 'Hidden hero' }, hidden: true },
        { id: 'c', type: 'Cards', props: {} },
      ]),
    );
    expect(await screen.findByText('Default card')).toBeInTheDocument();
    expect(screen.queryByText('Hidden hero')).not.toBeInTheDocument();
  });

  it('skips unknown block types with a warning', async () => {
    const { reply } = deferredFetch();
    render(<BbuxPage path="/" registry={registry} fallback={<Fallback />} />);
    reply(
      200,
      pageWith([
        { id: 'x', type: 'Gone', props: {} },
        { id: 'h', type: 'Hero', props: {} },
      ]),
    );
    expect(await screen.findByText('Default heading')).toBeInTheDocument();
    expect(warn).toHaveBeenCalledWith(expect.stringContaining('unknown block type "Gone"'));
  });

  it('keeps the fallback when there is no published page', async () => {
    const { reply, fetchMock } = deferredFetch();
    render(<BbuxPage path="/" registry={registry} fallback={<Fallback />} />);
    await act(async () => reply(404, { error: 'not found' }));
    expect(fetchMock).toHaveBeenCalled();
    expect(warn).not.toHaveBeenCalled();
    expect(screen.getByText('Hardcoded page')).toBeInTheDocument();
  });

  it('keeps the fallback when the read fails', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('Failed to fetch')));
    await act(async () => {
      render(<BbuxPage path="/" registry={registry} fallback={<Fallback />} />);
    });
    expect(warn).toHaveBeenCalled();
    expect(screen.getByText('Hardcoded page')).toBeInTheDocument();
  });

  it('shows `loading` instead of the fallback while the read is in flight', () => {
    deferredFetch();
    render(
      <BbuxPage path="/" registry={registry} fallback={<Fallback />} loading={<p>Loading</p>} />,
    );
    expect(screen.getByText('Loading')).toBeInTheDocument();
    expect(screen.queryByText('Hardcoded page')).not.toBeInTheDocument();
  });

  it('renders initialData at once, then revalidates', async () => {
    const { reply, fetchMock } = deferredFetch();
    render(
      <BbuxPage
        path="/"
        registry={registry}
        fallback={<Fallback />}
        initialData={pageWith([{ id: 'h', type: 'Hero', props: { heading: 'Prerendered' } }])}
      />,
    );
    expect(screen.getByText('Prerendered')).toBeInTheDocument();
    expect(fetchMock).toHaveBeenCalled();
    reply(200, pageWith([{ id: 'h', type: 'Hero', props: { heading: 'Fresh' } }]));
    expect(await screen.findByText('Fresh')).toBeInTheDocument();
  });
});
