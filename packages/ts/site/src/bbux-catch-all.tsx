import { useEffect, useState, useSyncExternalStore, type ReactNode } from 'react';
import { renderBlocks } from './bbux-page';
import { fetchPage } from './fetch-page';
import { renderPreviewBlocks, useBbuxPreview } from './preview/bbux-preview';
import { isPreviewMode } from './preview/protocol';
import type { BlockRegistry } from './registry';
import type { PageData } from './types';

/** The page a catch-all is showing (no blocks: those are `content`). */
export interface CatchAllPage {
  path: string;
  title: string;
  description: string;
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
   *  then revalidated. */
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

/** `/about/` → `/about`; empty → `/`. */
export function catchAllPath(path: string): string {
  const trimmed = path.replace(/\/+$/, '');
  return trimmed === '' ? '/' : trimmed;
}

/**
 * The site's last route: renders whatever page bbux has published at `path`
 * (pages created in the editor at addresses the code doesn't know), else
 * `notFound`. In the editor's preview it renders the draft the editor sends
 * and tells the editor the site has a catch-all (`ready.catchAll`). Declare it
 * site-wide with `configureSite({ catchAll: true })` too, so the editor can add
 * pages while showing any other page.
 */
export function BbuxCatchAll(props: BbuxCatchAllProps) {
  const preview = useSyncExternalStore(noSubscribe, isPreviewMode, () => false);
  const normalized = catchAllPath(props.path);
  return preview ? (
    <PreviewCatchAll {...props} path={normalized} />
  ) : (
    <PublishedCatchAll {...props} path={normalized} />
  );
}

function PreviewCatchAll(props: BbuxCatchAllProps) {
  const { path, registry, notFound, layout, previewColor } = props;
  const { blocks, region } = useBbuxPreview(path, registry, { color: previewColor, catchAll: true });
  if (region) return <PublishedCatchAll {...props} />;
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
}: BbuxCatchAllProps) {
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

  if (current.status === 'loading') {
    const content = loading ?? null;
    return <>{layout ? layout(content, null) : content}</>;
  }
  if (!current.page) return <>{notFound}</>;
  const { title, description } = current.page;
  const content = renderBlocks(current.page.blocks, registry);
  return <>{layout ? layout(content, { path, title, description }) : content}</>;
}
