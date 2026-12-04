import { useEffect, useState, useSyncExternalStore, type ReactNode } from 'react';
import { renderBlocks } from './bbux-page';
import { fetchRegion } from './fetch-page';
import { renderPreviewBlocks } from './preview/bbux-preview';
import { isPreviewMode } from './preview/protocol';
import { getRegionPreview, subscribeRegionPreview } from './preview/region-store';
import { getSiteRegion, type ConfiguredSiteRegion } from './site';
import type { RegionData } from './types';

export interface BbuxRegionProps {
  /** The region's name, as declared in `configureSite({ regions })`. */
  name: string;
  /** Shown while the first read is in flight instead of the default blocks.
   *  Leave unset for prerendered sites so the static HTML shows with no flash. */
  loading?: ReactNode;
  /** Region data already in hand (e.g. from the prerender); rendered at once,
   *  then revalidated. */
  initialData?: RegionData | null;
  /** Origin for the read; defaults to same-origin. */
  baseUrl?: string;
}

type State =
  | { status: 'loading'; name: string }
  | { status: 'ready'; name: string; region: RegionData | null };

const noSubscribe = () => () => {};

/**
 * Render a site-wide region (header, footer): its published blocks, else the
 * `defaultBlocks` from `configureSite`. In the editor's preview it is outlined
 * as a whole; clicking it asks the editor to edit it, and while the editor
 * does, it renders the draft blocks, selectable like a page's.
 */
export function BbuxRegion(props: BbuxRegionProps) {
  const preview = useSyncExternalStore(noSubscribe, isPreviewMode, () => false);
  const region = getSiteRegion(props.name);
  if (!region) {
    console.warn(`@bbux/site: <BbuxRegion name="${props.name}"> isn't in configureSite({ regions })`);
    return null;
  }
  return preview ? (
    <PreviewRegion {...props} region={region} />
  ) : (
    <PublishedRegion {...props} region={region} />
  );
}

type Resolved = BbuxRegionProps & { region: ConfiguredSiteRegion };

function PreviewRegion(props: Resolved) {
  const { target, blocks } = useSyncExternalStore(
    subscribeRegionPreview,
    getRegionPreview,
    getRegionPreview,
  );
  const editing = target === props.name && blocks;
  return (
    <div data-bbux-region={props.name} style={{ display: 'contents' }}>
      {editing ? renderPreviewBlocks(blocks, props.region.registry) : <PublishedRegion {...props} />}
    </div>
  );
}

function PublishedRegion({ name, region, loading, initialData, baseUrl }: Resolved) {
  const [state, setState] = useState<State>(() =>
    initialData ? { status: 'ready', name, region: initialData } : { status: 'loading', name },
  );

  useEffect(() => {
    const controller = new AbortController();
    fetchRegion(name, { baseUrl, signal: controller.signal }).then((data) => {
      if (!controller.signal.aborted) setState({ status: 'ready', name, region: data });
    });
    return () => controller.abort();
  }, [name, baseUrl]);

  const current = state.name === name ? state : ({ status: 'loading', name } as const);
  if (current.status === 'loading' && loading !== undefined) return <>{loading}</>;
  const published = current.status === 'ready' ? current.region : null;
  return <>{renderBlocks(published ? published.blocks : region.defaultBlocks, region.registry)}</>;
}
