import { act, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { BbuxEntryPage } from '../bbux-entry-page';
import { bindEntry, resolveBindings, useEntry } from '../bindings';
import { resetCollections, useCollection, useCollectionSource, useLinkHref } from '../collection-store';
import {
  collectionQuery,
  configureCollection,
  entriesFromResponse,
  entryLink,
  entryPath,
  selectEntries,
  type ConfiguredSiteCollection,
} from '../collections';
import type { PreviewMessage } from '../preview/protocol';
import { createRegistry, defineBlock } from '../registry';
import { configureSite, getSiteCollections, resetSiteConfig } from '../site';
import type { ImageValue, LinkValue } from '../types';

const projects = {
  label: 'Projects',
  definitionKey: 'project',
  path: '/projects/:slug',
  fields: 'hero { id } facts { title text }',
  orderBy: { field: 'SORT_ORDER', direction: 'ASC' as const },
};

const rows = [
  { id: '11', slug: 'kew', title: 'Kew Residence', hero: { id: '901' }, facts: [{ title: 'Cost', text: '$1' }] },
  { id: '12', slug: 'officer', title: 'Officer Rec', hero: null, facts: [] },
];

function configured(): ConfiguredSiteCollection {
  const c = configureCollection('projects', projects);
  if (typeof c === 'string') throw new Error(c);
  return c;
}

function respond(body: unknown, status = 200) {
  const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify(body), { status }));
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
const registry = createRegistry([Banner]);
const template = [
  {
    id: 'intro',
    type: 'Banner',
    props: { title: bindEntry('title'), image: bindEntry('hero'), points: bindEntry('facts') },
  },
];

describe('collections', () => {
  let warn: ReturnType<typeof vi.spyOn>;
  beforeEach(() => {
    warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    resetCollections();
    configureSite({ pages: [], collections: { projects } });
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    warn.mockRestore();
    resetSiteConfig();
    document.getElementById('bbux-collection-projects')?.remove();
    Object.defineProperty(window, 'parent', { value: window, configurable: true });
    window.history.replaceState({}, '', '/');
  });

  it('configures and validates collections', () => {
    expect(getSiteCollections()).toEqual([
      expect.objectContaining({ name: 'projects', list: 'articles', param: 'slug', titleField: 'title', linkable: true }),
    ]);
    for (const [name, bad] of [
      ['Projects', projects],
      ['projects', { ...projects, path: '/projects' }],
      ['projects', { ...projects, path: '/projects/:a/:b' }],
      ['projects', { ...projects, definitionKey: 'a b' }],
      ['projects', { ...projects, list: 'articles(x)' }],
      ['projects', { ...projects, fields: 'a } x: b(' }],
      ['projects', { ...projects, orderBy: { field: 'x y', direction: 'ASC' as const } }],
    ] as const) {
      expect(typeof configureCollection(name, bad)).toBe('string');
    }
    configureSite({ pages: [], collections: { Bad: projects } });
    expect(getSiteCollections()).toEqual([]);
    expect(warn).toHaveBeenCalled();
  });

  it('infers the list page from the entry path, or takes it from the config', () => {
    expect(configured().listPath).toBe('/projects');
    const at = (c: object) => {
      const r = configureCollection('projects', { ...projects, ...c });
      return typeof r === 'string' ? r : r.listPath;
    };
    expect(at({ path: '/:slug' })).toBeNull();
    expect(at({ path: '/work/:slug/photos' })).toBeNull();
    expect(at({ path: '/work/case-studies/:slug' })).toBe('/work/case-studies');
    expect(at({ listPath: '/our-work' })).toBe('/our-work');
    expect(at({ listPath: '/projects/:slug' })).toEqual(expect.stringContaining('listPath'));
  });

  it('selects all, the first few, or the picked entries in their order', () => {
    const entries = [{ id: '1' }, { id: '2' }, { id: '3' }];
    const ids = (source: unknown) => selectEntries(entries, source).map((e) => e.id);
    expect(ids({ mode: 'all' })).toEqual(['1', '2', '3']);
    expect(ids({ mode: 'all', limit: 2 })).toEqual(['1', '2']);
    expect(ids({ mode: 'all', limit: 0 })).toEqual(['1', '2', '3']);
    expect(ids({ mode: 'pick', ids: ['3', 'gone', '1'] })).toEqual(['3', '1']);
    expect(ids({ mode: 'pick' })).toEqual([]);
    expect(ids([{ image: { src: '/a.jpg' }, link: { href: '/projects/2' } }])).toEqual(['1', '2', '3']);
    expect(ids(undefined)).toEqual(['1', '2', '3']);
  });

  it('gives a block the entries its collection field selects', async () => {
    respond({ data: { list: { data: rows } } });
    function Titles({ source }: { source: unknown }) {
      const { entries } = useCollectionSource('projects', source);
      return <p>{entries.map((e) => e.title as string).join(', ')}</p>;
    }
    render(
      <>
        <Titles source={{ mode: 'pick', ids: ['12'] }} />
        <Titles source={{ mode: 'all' }} />
      </>,
    );
    expect(await screen.findByText('Kew Residence, Officer Rec')).toBeInTheDocument();
    expect(screen.getByText('Officer Rec')).toBeInTheDocument();
  });

  it('builds the query, entry paths and links', () => {
    const c = configured();
    expect(collectionQuery(c)).toBe(
      'query bbuxCollection_projects($key: String!) { list: articles(definitionKey: $key, limit: 500, orderBy: { field: SORT_ORDER, direction: ASC }) { data { id slug title hero { id } facts { title text } } } }',
    );
    expect(entryPath(c, rows[0]!)).toBe('/projects/kew');
    expect(entryPath(c, { id: '1', slug: '../x' })).toBeNull();
    expect(entryPath(c, { id: '1' })).toBeNull();
    expect(entryLink(c, rows[0]!)).toEqual({
      label: 'Kew Residence',
      href: '/projects/kew',
      entry: { collection: 'projects', id: '11' },
    });
    expect(entriesFromResponse({ data: { list: { data: [...rows, { nope: 1 }] } } })).toHaveLength(2);
    expect(entriesFromResponse({ errors: [] })).toBeNull();
  });

  it('resolves bindings by field kind and drops them without an entry', () => {
    const c = configured();
    const props = { title: bindEntry('title'), image: bindEntry('hero'), points: bindEntry('facts'), other: 'kept' };
    expect(resolveBindings(props, Banner.fields, { collection: c, entry: rows[0]! })).toEqual({
      title: 'Kew Residence',
      image: { src: '/_bbux/media/901', alt: 'Kew Residence' },
      points: [{ title: 'Cost', text: '$1' }],
      other: 'kept',
    });
    expect(resolveBindings(props, Banner.fields, { collection: c, entry: rows[1]! })).toEqual({
      title: 'Officer Rec',
      points: [],
      other: 'kept',
    });
    expect(resolveBindings(props, Banner.fields, null)).toEqual({ other: 'kept' });
    const plain = { title: 'x' };
    expect(resolveBindings(plain, Banner.fields, null)).toBe(plain);
  });

  it('binds a media list to a list of images, preferring the media alt text', () => {
    const c = configured();
    const fields = {
      photos: { kind: 'list' as const, label: 'Photos', itemFields: { image: { kind: 'image' as const, label: 'Image' }, title: { kind: 'text' as const, label: 'Title' } } },
      image: { kind: 'image' as const, label: 'Image' },
    };
    const entry = { ...rows[0]!, gallery: [{ id: '7', alt: 'Kew, front' }, { id: '8' }, '9'], hero: { id: '901', alt: 'Kew at dusk' } };
    expect(
      resolveBindings({ photos: bindEntry('gallery'), image: bindEntry('hero') }, fields, { collection: c, entry }),
    ).toEqual({
      photos: [
        { image: { src: '/_bbux/media/7', alt: 'Kew, front' } },
        { image: { src: '/_bbux/media/8', alt: 'Kew Residence' } },
        { image: { src: '/_bbux/media/9', alt: 'Kew Residence' } },
      ],
      image: { src: '/_bbux/media/901', alt: 'Kew at dusk' },
    });
  });

  it('reads the collection once with its operation name and shares it', async () => {
    const fetchMock = respond({ data: { list: { data: rows } } });
    function Names() {
      const { entries, loading } = useCollection('projects');
      return <p>{loading ? 'loading' : entries.map((e) => e.title).join(',')}</p>;
    }
    render(
      <>
        <Names />
        <Names />
      </>,
    );
    expect(await screen.findAllByText('Kew Residence,Officer Rec')).toHaveLength(2);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0]!;
    expect(url).toBe('/_bbux/graphql');
    const body = JSON.parse(init.body);
    expect(body.operationName).toBe('bbuxCollection_projects');
    expect(body.variables).toEqual({ key: 'project' });
  });

  it('starts from the prerendered copy, then refreshes', async () => {
    const el = document.createElement('script');
    el.type = 'application/json';
    el.id = 'bbux-collection-projects';
    el.textContent = JSON.stringify({ data: { list: { data: [rows[0]] } } });
    document.body.append(el);
    let resolve!: (r: Response) => void;
    vi.stubGlobal('fetch', vi.fn(() => new Promise<Response>((r) => (resolve = r))));
    function Names() {
      const { entries, loading } = useCollection('projects');
      return <p>{loading ? 'loading' : entries.map((e) => e.title).join(',')}</p>;
    }
    render(<Names />);
    expect(screen.getByText('Kew Residence')).toBeInTheDocument();
    await act(async () => resolve(new Response(JSON.stringify({ data: { list: { data: rows } } }))));
    expect(screen.getByText('Kew Residence,Officer Rec')).toBeInTheDocument();
  });

  it('resolves entry links to the current path, else the stored href', async () => {
    respond({ data: { list: { data: [{ ...rows[0], slug: 'kew-renamed' }] } } });
    function A({ link }: { link: LinkValue }) {
      return <a href={useLinkHref(link)}>{link.label}</a>;
    }
    render(
      <>
        <A link={{ label: 'Kew', href: '/projects/kew', entry: { collection: 'projects', id: '11' } }} />
        <A link={{ label: 'Gone', href: '/projects/gone', entry: { collection: 'projects', id: '99' } }} />
        <A link={{ label: 'Page', href: '/about' }} />
      </>,
    );
    expect(await screen.findByRole('link', { name: 'Kew' })).toHaveAttribute('href', '/projects/kew-renamed');
    expect(screen.getByRole('link', { name: 'Gone' })).toHaveAttribute('href', '/projects/gone');
    expect(screen.getByRole('link', { name: 'Page' })).toHaveAttribute('href', '/about');
  });

  it('renders an entry page from the template, or notFound', async () => {
    const fetchMock = respond({ data: { list: { data: rows } } });
    fetchMock.mockImplementation(async (url: string) =>
      url === '/_bbux/graphql'
        ? new Response(JSON.stringify({ data: { list: { data: rows } } }))
        : new Response('{"error":"not found"}', { status: 404 }),
    );
    const { rerender } = render(
      <BbuxEntryPage collection="projects" value="kew" registry={registry} defaultBlocks={template} notFound={<p>Not found</p>} loading={<p>Loading</p>} />,
    );
    expect(screen.getByText('Loading')).toBeInTheDocument();
    expect(await screen.findByRole('heading', { name: 'Kew Residence' })).toBeInTheDocument();
    expect(screen.getByRole('img')).toHaveAttribute('src', '/_bbux/media/901');
    expect(screen.getByText('Cost: $1')).toBeInTheDocument();
    expect(screen.getByTestId('banner')).toHaveAttribute('data-entry', '11');
    expect(fetchMock.mock.calls.some(([u]) => u === '/_bbux/page?path=%2Fprojects%2F%3Aslug')).toBe(true);

    rerender(
      <BbuxEntryPage collection="projects" value="officer" registry={registry} defaultBlocks={template} notFound={<p>Not found</p>} />,
    );
    expect(await screen.findByRole('heading', { name: 'Officer Rec' })).toBeInTheDocument();
    expect(screen.getByRole('presentation')).toHaveAttribute('src', '/default.jpg');

    rerender(
      <BbuxEntryPage collection="projects" value="nope" registry={registry} defaultBlocks={template} notFound={<p>Not found</p>} />,
    );
    expect(screen.getByText('Not found')).toBeInTheDocument();
  });

  it('announces collections and the entry to the editor in preview', async () => {
    respond({ data: { list: { data: rows } } });
    const postMessage = vi.fn();
    Object.defineProperty(window, 'parent', { value: { postMessage }, configurable: true });
    window.history.replaceState({}, '', '/projects/kew?bbux-preview=1');
    render(<BbuxEntryPage collection="projects" value="kew" registry={registry} defaultBlocks={template} notFound={null} />);
    expect(await screen.findByRole('heading', { name: 'Kew Residence' })).toBeInTheDocument();
    const ready = postMessage.mock.calls.map((c) => c[0] as PreviewMessage).find((m) => m.type === 'ready');
    expect(ready).toMatchObject({
      path: '/projects/:slug',
      collections: [
        { name: 'projects', label: 'Projects', definitionKey: 'project', list: 'articles', path: '/projects/:slug', param: 'slug', titleField: 'title', linkable: true, listPath: '/projects' },
      ],
      entry: { collection: 'projects', id: '11', title: 'Kew Residence', path: '/projects/kew' },
    });
  });
});
