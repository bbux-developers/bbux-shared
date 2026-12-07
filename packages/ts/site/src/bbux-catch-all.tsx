import { useEffect, useState, useSyncExternalStore, type ReactNode } from 'react';
import { BbuxEntryPage } from './bbux-entry-page';
import { renderBlocks } from './bbux-page';
import type { EntryContextValue } from './bindings';
import { entryImage, entryText, entryTitle } from './collections';
import { fetchPage } from './fetch-page';
import { renderPreviewBlocks, useBbuxPreview } from './preview/bbux-preview';
import { isPreviewMode } from './preview/protocol';
import type { BlockRegistry } from './registry';
import { matchCollectionRoute, useCollectionRoutes, type CollectionRoute } from './routes';
import type { ImageValue, PageData } from './types';

/** The page a catch-all is showing (no blocks: those are `content`). */
export interface CatchAllPage {
  path: string;
  title: string;
  description: string;
  /** An entry page's image (its `image` role), for social cards. */
  image?: ImageValue | null;
  /** Set on an entry page: the entry and its binding. */
  entry?: EntryContextValue;
}

export interface BbuxCatchAllProps {
  /** The URL path being served (e.g. `location.pathname`). A trailing slash is ignored. */
  path: string;
  registry: BlockRegistry;
  /** The site's NotFound page: shown when bbux has no published page at `path`
   *  (or the read fails), and in the editor's preview until it sends blocks. */
  notFound: ReactNode;
  /** Wraps a bbux page's blocks in the site's chrome (header, footer, head
   *  tags). `page` is null while the first read is in flight. Defaults to the
   *  bare blocks. */
  layout?: (content: ReactNode, page: CatchAllPage | null) => ReactNode;
  /** The content passed to `layout` while the first read is in flight. */
  loading?: ReactNode;
  /** Page data already in hand (e.g. from the prerender); rendered at once,
   *  then revalidated. For an entry page, the template page's data. */
  initialData?: PageData | null;
  /** Origin for the read; defaults to same-origin. */
  baseUrl?: string;
  /** Outline colour in the editor's preview mode (default: the editor's `theme`, else `#2563eb`). */
  previewColor?: string;
}

type State =
  | { status: 'loading'; path: string }
  | { status: 'ready'; path: string; page: PageData | null };

const noSubscribe = () => () => {};
const DESCRIPTION_LENGTH = 160;

/** `/about/` → `/about`; empty → `/`. */
export function catchAllPath(path: string): string {
  const trimmed = path.replace(/\/+$/, '');
  return trimmed === '' ? '/' : trimmed;
}

function plainText(text: string): string {
  const flat = text
    .replace(/<[^>]*>/g, ' ')
    .replace(/[#*_`>[\]]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  return flat.length > DESCRIPTION_LENGTH ? `${flat.slice(0, DESCRIPTION_LENGTH - 1).trimEnd()}…` : flat;
}

/** The catch-all page an entry page passes to `layout`: its title, body as a description, and image. */
export function entryCatchAllPage(path: string, entry: EntryContextValue): CatchAllPage {
  const { binding, entry: e } = entry;
  return {
    path,
    title: entryTitle(binding, e),
    description: plainText(entryText(binding, e, 'body')),
    image: entryImage(binding, e),
    entry,
  };
}

/**
 * The site's last route: renders whatever page bbux has published at `path`
 * (pages created in the editor at addresses the code doesn't know), or the
 * entry's page when `path` matches a template page bound to a definition
 * (`/projects/:slug`, cms-design/29), else `notFound`. In the editor's preview
 * it renders the draft the editor sends and tells the editor the site has a
 * catch-all (`ready.catchAll`). Declare it site-wide with
 * `configureSite({ catchAll: true })` too, so the editor can add pages while
 * showing any other page.
 */
export function BbuxCatchAll(props: BbuxCatchAllProps) {
  const preview = useSyncExternalStore(noSubscribe, isPreviewMode, () => false);
  const normalized = catchAllPath(props.path);
  const { routes, loaded } = useCollectionRoutes({ baseUrl: props.baseUrl });
  const match = matchCollectionRoute(routes, normalized);
  if (match) return <EntryCatchAll {...props} path={normalized} route={match.route} value={match.value} />;
  if (preview) return loaded ? <PreviewCatchAll {...props} path={normalized} /> : null;
  return <PublishedCatchAll {...props} path={normalized} routesLoaded={loaded} />;
}

function EntryCatchAll({
  path,
  route,
  value,
  registry,
  notFound,
  layout,
  loading,
  initialData,
  baseUrl,
  previewColor,
}: BbuxCatchAllProps & { route: CollectionRoute; value: string }) {
  return (
    <BbuxEntryPage
      route={route}
      value={value}
      registry={registry}
      notFound={notFound}
      loading={layout ? layout(loading ?? null, null) : loading}
      layout={layout ? (content, entry) => layout(content, entryCatchAllPage(path, entry)) : undefined}
      initialData={initialData && initialData.path === route.path ? initialData : null}
      baseUrl={baseUrl}
      previewColor={previewColor}
    />
  );
}

function PreviewCatchAll(props: BbuxCatchAllProps) {
  const { path, registry, notFound, layout, previewColor } = props;
  const { blocks } = useBbuxPreview(path, registry, { color: previewColor, catchAll: true });
  if (!blocks) return <>{notFound}</>;
  const content = renderPreviewBlocks(blocks, registry);
  return <>{layout ? layout(content, { path, title: '', description: '' }) : content}</>;
}

function PublishedCatchAll({
  path,
  registry,
  notFound,
  layout,
  loading,
  initialData,
  baseUrl,
  routesLoaded,
}: BbuxCatchAllProps & { routesLoaded: boolean }) {
  const [state, setState] = useState<State>(() =>
    initialData && catchAllPath(initialData.path) === path
      ? { status: 'ready', path, page: initialData }
      : { status: 'loading', path },
  );

  useEffect(() => {
    const controller = new AbortController();
    fetchPage(path, { baseUrl, signal: controller.signal }).then((page) => {
      if (!controller.signal.aborted) setState({ status: 'ready', path, page });
    });
    return () => controller.abort();
  }, [path, baseUrl]);

  const current = state.path === path ? state : ({ status: 'loading', path } as const);

  if (current.status === 'loading' || (!current.page && !routesLoaded)) {
    const content = loading ?? null;
    return <>{layout ? layout(content, null) : content}</>;
  }
  if (!current.page) return <>{notFound}</>;
  const { title, description } = current.page;
  const content = renderBlocks(current.page.blocks, registry);
  return <>{layout ? layout(content, { path, title, description }) : content}</>;
}
