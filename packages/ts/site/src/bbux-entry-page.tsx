import { useMemo, type ReactNode } from 'react';
import { BbuxPage } from './bbux-page';
import { EntryContext, type EntryContextValue } from './bindings';
import { useEntries } from './entries-store';
import { findEntry, type CollectionRoute } from './routes';
import type { BlockRegistry } from './registry';
import type { Block, PageData } from './types';

export interface BbuxEntryPageProps {
  /** The template route (from `useCollectionRoutes`/`matchCollectionRoute`). */
  route: CollectionRoute;
  /** The route's `:param` value (the `kew-residence` of `/projects/kew-residence`). */
  value: string;
  registry: BlockRegistry;
  /** Blocks shown until the template page has published blocks; props may be bound with `bindEntry`. */
  defaultBlocks?: readonly Block[];
  /** Shown when no published entry has this value. */
  notFound: ReactNode;
  /** Shown while the entries' first read is in flight. */
  loading?: ReactNode;
  /** Wraps the page in the site's chrome, given the entry (e.g. for head tags). */
  layout?: (content: ReactNode, entry: EntryContextValue) => ReactNode;
  /** The template page already in hand (e.g. from the prerender). */
  initialData?: PageData | null;
  baseUrl?: string;
  previewColor?: string;
}

/**
 * One entry's page (bbux cms-design/29): the template page bound to the
 * entry's definition (the bbux page at the route's pattern, e.g.
 * `/projects/:slug`) rendered with props bound to the entry. In the editor's
 * preview the template's draft shows with this entry's data.
 */
export function BbuxEntryPage({
  route,
  value,
  registry,
  defaultBlocks,
  notFound,
  loading,
  layout,
  initialData,
  baseUrl,
  previewColor,
}: BbuxEntryPageProps) {
  const { entries, loading: pending } = useEntries(route.binding, { baseUrl });
  const entry = findEntry(route, entries, value);
  const current = useMemo<EntryContextValue | null>(
    () => (entry ? { binding: route.binding, entry, route } : null),
    [route, entry],
  );
  if (!current) return <>{pending ? (loading ?? null) : notFound}</>;
  const page = (
    <BbuxPage
      path={route.path}
      registry={registry}
      defaultBlocks={defaultBlocks}
      initialData={initialData}
      baseUrl={baseUrl}
      previewColor={previewColor}
    />
  );
  return <EntryContext.Provider value={current}>{layout ? layout(page, current) : page}</EntryContext.Provider>;
}
