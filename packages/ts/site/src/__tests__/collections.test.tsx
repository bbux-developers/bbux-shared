import { act, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { BbuxCatchAll } from '../bbux-catch-all';
import { BbuxEntryPage } from '../bbux-entry-page';
import { bindEntry, resolveBindings, useEntry } from '../bindings';
import { collectionBinding, entriesFromResponse, entriesQuery, entryImage, entryTitle, selectEntries } from '../collections';
import { prerenderedEntriesId, resetEntries, useCollectionItems, useEntries, useLinkHref } from '../entries-store';
import type { PreviewMessage } from '../preview/protocol';
import { createRegistry, defineBlock } from '../registry';
import {
  collectionRoute,
  entryPath,
  matchCollectionRoute,
  resetCollectionRoutes,
  routesFromPages,
  type CollectionRoute,
} from '../routes';
import type { CollectionBinding, CollectionSource, ImageValue, LinkValue } from '../types';

const CASE_STUDY = '700';
const SERVICE = '800';

const caseStudies = {
  definition: CASE_STUDY,
  fields: { title: 'headline', slug: 'handle', handle: 'handle', image: 'poster', gallery: 'shots', body: 'summary' },
  orderBy: { field: 'rank', direction: 'ASC' as const },
};

const rows = [
  {
    id: '11',
    handle: 'kew',
    headline: 'Kew Residence',
    poster: { id: '901' },
    shots: [{ id: '7', alt: 'Kew, front' }, { id: '8' }],
    summary: '<p>A <b>quiet</b> house.</p>',
    steps: [{ title: 'Cost', text: '$1' }],
  },
  { id: '12', handle: 'officer', headline: 'Officer Rec', poster: null, shots: [], summary: '', steps: [] },
];

const serviceBinding = { definition: SERVICE, fields: { title: 'title', slug: 'slug', image: 'image' } };

const services = [{ id: '21', slug: 'design', title: 'Design', image: { id: '5' } }];

const pages = {
  pages: [
    { path: '/', title: 'Home' },
    { path: '/work/:handle', title: 'Case study', collection: caseStudies },
    { path: '/services/:slug', title: 'Service', collection: serviceBinding },
    { path: '/broken/:x', title: 'Broken', collection: { definition: 'nope' } },
  ],
};

function route(path: string, binding: unknown): CollectionRoute {
  const r = collectionRoute(path, binding);
  if (!r) throw new Error(path);
  return r;
}

function backend(overrides: Record<string, unknown> = {}) {
  const fetchMock = vi.fn(async (url: string) => {
    const [path, query = ''] = url.split('?');
    const definition = new URLSearchParams(query).get('definition');
    if (path === '/_bbux/pages') return new Response(JSON.stringify(overrides.pages ?? pages));
    if (path === '/_bbux/entries' && definition === CASE_STUDY)
      return new Response(JSON.stringify({ definition, entries: overrides.entries ?? rows }));
    if (path === '/_bbux/entries' && definition === SERVICE)
      return new Response(JSON.stringify({ definition, entries: services }));
    return new Response('{"error":"not found"}', { status: 404 });
  });
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

const Banner = defineBlock({
  type: 'Banner',
  label: 'Banner',
  fields: {
    title: { kind: 'text', label: 'Title' },
    image: { kind: 'image', label: 'Image' },
    points: {
      kind: 'list',
      label: 'Points',
      itemFields: { title: { kind: 'text', label: 'Title' }, text: { kind: 'longText', label: 'Text' } },
    },
  },
  defaults: { title: 'Default title', image: { src: '/default.jpg', alt: '' }, points: [] },
  component: ({ title, image, points }: { title: string; image: ImageValue; points: { title: string; text: string }[] }) => {
    const current = useEntry();
    return (
      <section data-testid="banner" data-entry={current?.entry.id ?? ''}>
        <h1>{title}</h1>
        <img src={image.src} alt={image.alt} />
        {points.map((p) => (
          <p key={p.title}>
            {p.title}: {p.text}
          </p>
        ))}
      </section>
    );
  },
});

const Grid = defineBlock({
  type: 'Grid',
  label: 'Collection grid',
  fields: { items: { kind: 'collection', label: 'Entries', requires: ['title', 'slug', 'image'] } },
  defaults: { items: { mode: 'all' } as CollectionSource },
  component: ({ items }: { items: CollectionSource }) => {
    const { items: shown } = useCollectionItems(items);
    return (
      <ul>
        {shown.map((i) => (
          <li key={i.id}>
            <a href={i.href}>{i.title}</a>
            {i.image && <img src={i.image.src} alt={i.image.alt} />}
            <span>{i.gallery.length} shots</span>
          </li>
        ))}
      </ul>
    );
  },
});

const registry = createRegistry([Banner, Grid]);
const template = [
  { id: 'intro', type: 'Banner', props: { title: bindEntry('title'), image: bindEntry('image'), points: bindEntry('steps') } },
];

describe('collections', () => {
  let warn: ReturnType<typeof vi.spyOn>;
  beforeEach(() => {
    warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    resetEntries();
    resetCollectionRoutes();
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    warn.mockRestore();
    document.getElementById(prerenderedEntriesId(caseStudies))?.remove();
    Object.defineProperty(window, 'parent', { value: window, configurable: true });
    window.history.replaceState({}, '', '/');
  });

  it('reads only mapped fields, never a field named like the role', () => {
    const entry = { id: '1', title: 'Same name', slug: 'same', image: { id: '5' } };
    const unmapped: CollectionBinding = { definition: '1' };
    expect(entryTitle(unmapped, entry)).toBe('');
    expect(entryImage(unmapped, entry)).toBeNull();
    expect(entryPath(route('/x/:slug', unmapped), entry)).toBeNull();
    expect(entryTitle({ fields: { title: 'slug' } }, entry)).toBe('same');
  });

  it('validates bindings and template routes', () => {
    expect(collectionBinding(caseStudies)).toEqual(caseStudies);
    expect(collectionBinding({ definition: 'abc' })).toBeNull();
    expect(collectionBinding({ definition: '1', fields: { title: 'a b' } })).toBeNull();
    expect(collectionBinding({ definition: '1', orderBy: { field: 'rank', direction: 'UP' } })).toBeNull();
    expect(collectionRoute('/work', caseStudies)).toBeNull();
    expect(collectionRoute('/work/:a/:b', caseStudies)).toBeNull();
    expect(routesFromPages(pages)?.map((r) => [r.path, r.param])).toEqual([
      ['/work/:handle', 'handle'],
      ['/services/:slug', 'slug'],
    ]);
    const routes = routesFromPages(pages)!;
    expect(matchCollectionRoute(routes, '/work/kew')).toMatchObject({ value: 'kew', route: { path: '/work/:handle' } });
    expect(matchCollectionRoute(routes, '/work/kew/x')).toBeNull();
    expect(matchCollectionRoute(routes, '/about')).toBeNull();
  });

  it('builds entry paths through the field map', () => {
    const r = route('/work/:slug', caseStudies);
    expect(entryPath(r, rows[0]!)).toBe('/work/kew');
    expect(entryPath(r, { id: '1', handle: '../x' })).toBeNull();
    expect(entryPath(r, { id: '1' })).toBeNull();
    expect(entriesQuery(caseStudies)).toBe('definition=700&orderBy=rank&direction=ASC');
    expect(entriesFromResponse({ entries: [...rows, { nope: 1 }] })).toHaveLength(2);
    expect(entriesFromResponse({ data: {} })).toBeNull();
  });

  it('selects all, the first few, or the picked entries in their order', () => {
    const entries = [{ id: '1' }, { id: '2' }, { id: '3' }];
    const ids = (source: unknown) => selectEntries(entries, source).map((e) => e.id);
    expect(ids({ mode: 'all' })).toEqual(['1', '2', '3']);
    expect(ids({ mode: 'all', limit: 2 })).toEqual(['1', '2']);
    expect(ids({ mode: 'all', limit: 0 })).toEqual(['1', '2', '3']);
    expect(ids({ mode: 'pick', ids: ['3', 'gone', '1'] })).toEqual(['3', '1']);
    expect(ids({ mode: 'pick' })).toEqual([]);
    expect(ids(undefined)).toEqual(['1', '2', '3']);
  });

  it('renders a collection block from whichever definition its saved value names', async () => {
    const fetchMock = backend();
    render(
      <>
        <div data-testid="studies">
          <Grid.component items={{ ...caseStudies, mode: 'all' }} />
        </div>
        <div data-testid="services">
          <Grid.component items={{ ...serviceBinding, mode: 'all' }} />
        </div>
        <div data-testid="unbound">
          <Grid.component items={{ mode: 'all' }} />
        </div>
      </>,
    );
    expect(await screen.findByRole('link', { name: 'Kew Residence' })).toHaveAttribute('href', '/work/kew');
    expect(screen.getByRole('link', { name: 'Officer Rec' })).toHaveAttribute('href', '/work/officer');
    expect(screen.getByRole('img', { name: 'Kew Residence' })).toHaveAttribute('src', '/_bbux/media/901');
    expect(screen.getByText('2 shots')).toBeInTheDocument();
    expect(await screen.findByRole('link', { name: 'Design' })).toHaveAttribute('href', '/services/design');
    expect(screen.getByTestId('unbound').querySelectorAll('li')).toHaveLength(0);
    const reads = fetchMock.mock.calls.map(([u]) => u);
    expect(reads).toContain('/_bbux/entries?definition=700&orderBy=rank&direction=ASC');
    expect(reads).toContain('/_bbux/entries?definition=800');
  });

  it('resolves bindings by field kind, through roles, and drops them without an entry', () => {
    const r = route('/work/:slug', caseStudies);
    const props = { title: bindEntry('title'), image: bindEntry('image'), points: bindEntry('steps'), other: 'kept' };
    expect(resolveBindings(props, Banner.fields, { binding: r.binding, entry: rows[0]!, route: r })).toEqual({
      title: 'Kew Residence',
      image: { src: '/_bbux/media/901', alt: 'Kew Residence' },
      points: [{ title: 'Cost', text: '$1' }],
      other: 'kept',
    });
    expect(resolveBindings(props, Banner.fields, { binding: r.binding, entry: rows[1]!, route: r })).toEqual({
      title: 'Officer Rec',
      points: [],
      other: 'kept',
    });
    expect(resolveBindings(props, Banner.fields, null)).toEqual({ other: 'kept' });
    const plain = { title: 'x' };
    expect(resolveBindings(plain, Banner.fields, null)).toBe(plain);
  });

  it('binds a media list to a list of images, preferring the media alt text', () => {
    const r = route('/work/:slug', caseStudies);
    const fields = {
      photos: { kind: 'list' as const, label: 'Photos', itemFields: { image: { kind: 'image' as const, label: 'Image' }, title: { kind: 'text' as const, label: 'Title' } } },
      image: { kind: 'image' as const, label: 'Image' },
    };
    const entry = { ...rows[0]!, shots: [{ id: '7', alt: 'Kew, front' }, { id: '8' }, '9'], poster: { id: '901', alt: 'Kew at dusk' } };
    expect(
      resolveBindings({ photos: bindEntry('gallery'), image: bindEntry('poster') }, fields, { binding: r.binding, entry, route: r }),
    ).toEqual({
      photos: [
        { image: { src: '/_bbux/media/7', alt: 'Kew, front' } },
        { image: { src: '/_bbux/media/8', alt: 'Kew Residence' } },
        { image: { src: '/_bbux/media/9', alt: 'Kew Residence' } },
      ],
      image: { src: '/_bbux/media/901', alt: 'Kew at dusk' },
    });
  });

  it('reads a binding once and shares it', async () => {
    const fetchMock = backend();
    function Names() {
      const { entries, loading } = useEntries(caseStudies);
      return <p>{loading ? 'loading' : entries.map((e) => e.headline).join(',')}</p>;
    }
    render(
      <>
        <Names />
        <Names />
      </>,
    );
    expect(await screen.findAllByText('Kew Residence,Officer Rec')).toHaveLength(2);
    expect(fetchMock.mock.calls.filter(([u]) => u.startsWith('/_bbux/entries'))).toHaveLength(1);
  });

  it('starts from the prerendered copy, then refreshes', async () => {
    const el = document.createElement('script');
    el.type = 'application/json';
    el.id = prerenderedEntriesId(caseStudies);
    expect(el.id).toBe('bbux-entries-700-rank-asc');
    el.textContent = JSON.stringify({ entries: [rows[0]] });
    document.body.append(el);
    let resolve!: (r: Response) => void;
    vi.stubGlobal('fetch', vi.fn(() => new Promise<Response>((r) => (resolve = r))));
    function Names() {
      const { entries, loading } = useEntries(caseStudies);
      return <p>{loading ? 'loading' : entries.map((e) => e.headline).join(',')}</p>;
    }
    render(<Names />);
    expect(screen.getByText('Kew Residence')).toBeInTheDocument();
    await act(async () => resolve(new Response(JSON.stringify({ entries: rows }))));
    expect(screen.getByText('Kew Residence,Officer Rec')).toBeInTheDocument();
  });

  it('resolves entry links to the current path, else the stored href', async () => {
    backend({ entries: [{ ...rows[0], handle: 'kew-renamed' }] });
    function A({ link }: { link: LinkValue }) {
      return <a href={useLinkHref(link)}>{link.label}</a>;
    }
    render(
      <>
        <A link={{ label: 'Kew', href: '/work/kew', entry: { definition: CASE_STUDY, id: '11' } }} />
        <A link={{ label: 'Gone', href: '/work/gone', entry: { definition: CASE_STUDY, id: '99' } }} />
        <A link={{ label: 'Page', href: '/about' }} />
      </>,
    );
    expect(await screen.findByRole('link', { name: 'Kew' })).toHaveAttribute('href', '/work/kew-renamed');
    expect(screen.getByRole('link', { name: 'Gone' })).toHaveAttribute('href', '/work/gone');
    expect(screen.getByRole('link', { name: 'Page' })).toHaveAttribute('href', '/about');
  });

  it('renders an entry page from the template, or notFound', async () => {
    const fetchMock = backend();
    const r = route('/work/:slug', caseStudies);
    const { rerender } = render(
      <BbuxEntryPage route={r} value="kew" registry={registry} defaultBlocks={template} notFound={<p>Not found</p>} loading={<p>Loading</p>} />,
    );
    expect(screen.getByText('Loading')).toBeInTheDocument();
    expect(await screen.findByRole('heading', { name: 'Kew Residence' })).toBeInTheDocument();
    expect(screen.getByRole('img')).toHaveAttribute('src', '/_bbux/media/901');
    expect(screen.getByText('Cost: $1')).toBeInTheDocument();
    expect(screen.getByTestId('banner')).toHaveAttribute('data-entry', '11');
    expect(fetchMock.mock.calls.some(([u]) => u === '/_bbux/page?path=%2Fwork%2F%3Aslug')).toBe(true);

    rerender(<BbuxEntryPage route={r} value="officer" registry={registry} defaultBlocks={template} notFound={<p>Not found</p>} />);
    expect(await screen.findByRole('heading', { name: 'Officer Rec' })).toBeInTheDocument();
    expect(screen.getByRole('presentation')).toHaveAttribute('src', '/default.jpg');

    rerender(<BbuxEntryPage route={r} value="nope" registry={registry} defaultBlocks={template} notFound={<p>Not found</p>} />);
    expect(screen.getByText('Not found')).toBeInTheDocument();
  });

  it('serves entry pages of any bound definition from the catch-all, with no site code naming it', async () => {
    const fetchMock = backend();
    fetchMock.mockImplementation(async (url: string) => {
      if (url === '/_bbux/page?path=%2Fwork%2F%3Ahandle')
        return new Response(
          JSON.stringify({ path: '/work/:handle', title: 'Case study', description: '', blocks: template, publishedAt: null }),
        );
      const [path, query = ''] = url.split('?');
      if (path === '/_bbux/pages') return new Response(JSON.stringify(pages));
      if (path === '/_bbux/entries' && new URLSearchParams(query).get('definition') === CASE_STUDY)
        return new Response(JSON.stringify({ entries: rows }));
      return new Response('{"error":"not found"}', { status: 404 });
    });
    const layout = vi.fn((content: React.ReactNode, page: { title: string; description: string; image?: ImageValue | null } | null) => (
      <main data-title={page?.title ?? ''} data-description={page?.description ?? ''} data-image={page?.image?.src ?? ''}>
        {content}
      </main>
    ));
    const { rerender } = render(
      <BbuxCatchAll path="/work/kew/" registry={registry} notFound={<p>Not found</p>} layout={layout} />,
    );
    expect(await screen.findByRole('heading', { name: 'Kew Residence' })).toBeInTheDocument();
    expect(screen.getByRole('main')).toHaveAttribute('data-title', 'Kew Residence');
    expect(screen.getByRole('main')).toHaveAttribute('data-description', 'A quiet house.');
    expect(screen.getByRole('main')).toHaveAttribute('data-image', '/_bbux/media/901');

    rerender(<BbuxCatchAll path="/work/missing" registry={registry} notFound={<p>Not found</p>} layout={layout} />);
    expect(await screen.findByText('Not found')).toBeInTheDocument();

    rerender(<BbuxCatchAll path="/about" registry={registry} notFound={<p>Not found</p>} layout={layout} />);
    expect(await screen.findByText('Not found')).toBeInTheDocument();
  });

  it('announces the entry to the editor in preview, and follows draft bindings', async () => {
    backend({ pages: { pages: [] } });
    const postMessage = vi.fn();
    Object.defineProperty(window, 'parent', { value: { postMessage }, configurable: true });
    window.history.replaceState({}, '', '/work/kew?bbux-preview=1');
    render(<BbuxCatchAll path="/work/kew" registry={registry} notFound={<p>Not found</p>} />);
    expect(await screen.findByText('Not found')).toBeInTheDocument();
    await act(async () => {
      window.dispatchEvent(
        new MessageEvent('message', {
          origin: window.location.origin,
          data: { source: 'bbux-editor', type: 'render', blocks: [], collections: { '/work/:handle': caseStudies } },
        }),
      );
    });
    await act(async () => {
      window.dispatchEvent(
        new MessageEvent('message', {
          origin: window.location.origin,
          data: { source: 'bbux-editor', type: 'render', blocks: template },
        }),
      );
    });
    expect(await screen.findByRole('heading', { name: 'Kew Residence' })).toBeInTheDocument();
    const readies = postMessage.mock.calls.map((c) => c[0] as PreviewMessage).filter((m) => m.type === 'ready');
    expect(readies.at(-1)).toMatchObject({
      path: '/work/:handle',
      entry: { definition: CASE_STUDY, id: '11', title: 'Kew Residence', path: '/work/kew' },
    });
  });
});
