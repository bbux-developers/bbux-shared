import { useEffect, useMemo, useState, useSyncExternalStore, type ReactNode } from 'react';
import { resolveBindings, useEntry, type EntryContextValue } from './bindings';
import { BlockPositionProvider, blockPositions } from './block-position';
import { fetchPage } from './fetch-page';
import { renderPreviewBlocks, useBbuxPreview } from './preview/bbux-preview';
import { isPreviewMode } from './preview/protocol';
import type { BlockRegistry } from './registry';
import type { Block, PageData } from './types';

export interface BbuxPageProps {
  /** The page's path in bbux ("/", "/services"). */
  path: string;
  registry: BlockRegistry;
  /** The site's hardcoded page: shown until published blocks arrive, and kept
   *  when there are none or the read fails. Defaults to
   *  `renderBlocks(defaultBlocks, registry)` when `defaultBlocks` is given. */
  fallback?: ReactNode;
  /** The page's hardcoded block list. Rendered as the fallback (unless
   *  `fallback` is given) and sent to the editor, so a page not yet in bbux
   *  can be made editable from it. */
  defaultBlocks?: readonly Block[];
  /** Shown while the first read is in flight instead of `fallback`. Leave unset
   *  for prerendered pages so the static HTML shows with no blank flash. */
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

/**
 * Render a page's published blocks, or `fallback` when bbux has none. Inside
 * the bbux editor (`?bbux-preview=1` in a frame) it becomes the live preview
 * instead: no fetch, the editor's draft blocks, outlines and selection.
 */
export function BbuxPage(props: BbuxPageProps) {
  // false on the server and while hydrating (matches the prerendered HTML),
  // then the real value on the client.
  const preview = useSyncExternalStore(noSubscribe, isPreviewMode, () => false);
  const { fallback, defaultBlocks, registry } = props;
  const entry = useEntry();
  const resolved = useMemo(
    () =>
      fallback !== undefined
        ? fallback
        : defaultBlocks
          ? renderBlocks(defaultBlocks, registry, entry)
          : null,
    [fallback, defaultBlocks, registry, entry],
  );
  return preview ? (
    <PreviewPage {...props} fallback={resolved} />
  ) : (
    <PublishedPage {...props} fallback={resolved} />
  );
}

function PreviewPage(props: BbuxPageProps) {
  const { path, registry, fallback, loading, previewColor, defaultBlocks } = props;
  const entry = useEntry();
  const { blocks } = useBbuxPreview(path, registry, { color: previewColor, defaultBlocks, entry });
  if (!blocks) return <>{loading ?? fallback}</>;
  return <>{renderPreviewBlocks(blocks, registry, entry)}</>;
}

function PublishedPage({ path, registry, fallback, loading, initialData, baseUrl }: BbuxPageProps) {
  const entry = useEntry();
  const [state, setState] = useState<State>(() =>
    initialData ? { status: 'ready', path, page: initialData } : { status: 'loading', path },
  );

  useEffect(() => {
    const controller = new AbortController();
    fetchPage(path, { baseUrl, signal: controller.signal }).then((page) => {
      if (!controller.signal.aborted) setState({ status: 'ready', path, page });
    });
    return () => controller.abort();
  }, [path, baseUrl]);

  // A path change shows the new path's fallback until its read lands.
  const current = state.path === path ? state : ({ status: 'loading', path } as const);

  if (current.status === 'loading') return <>{loading ?? fallback}</>;
  if (!current.page) return <>{fallback}</>;
  return <>{renderBlocks(current.page.blocks, registry, entry)}</>;
}

/**
 * Render block instances through a registry (unknown and hidden ones skipped).
 * Each block gets its `useBlockPosition()` among the rendered blocks. Sites can
 * render their hardcoded fallback through this too, from a default block list.
 * With an `entry`, props bound to it (`{ "$entry": … }`) take its values.
 */
export function renderBlocks(
  blocks: readonly Block[],
  registry: BlockRegistry,
  entry: EntryContextValue | null = null,
): ReactNode[] {
  const positions = blockPositions(blocks, registry);
  const out: ReactNode[] = [];
  blocks.forEach((block, i) => {
    if (block.hidden) return;
    const def = registry.get(block.type);
    const position = positions[i];
    if (!def || !position) {
      console.warn(`@bbux/site: unknown block type "${block.type}" (block ${block.id}) skipped`);
      return;
    }
    const Component = def.component;
    out.push(
      <BlockPositionProvider key={block.id} value={position}>
        <Component {...resolveBindings({ ...def.defaults, ...block.props }, def.fields, entry)} />
      </BlockPositionProvider>,
    );
  });
  return out;
}
