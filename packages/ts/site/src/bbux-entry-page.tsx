import { useMemo, type ReactNode } from 'react';
import { BbuxPage } from './bbux-page';
import { EntryContext, type EntryContextValue } from './bindings';
import { useCollection } from './collection-store';
import { findEntry } from './collections';
import type { BlockRegistry } from './registry';
import type { Block, PageData } from './types';

export interface BbuxEntryPageProps {
  /** The collection's name in `configureSite({ collections })`. */
  collection: string;
  /** The route's `:param` value (e.g. `useParams().slug`). */
  value: string;
  registry: BlockRegistry;
  /** The template's hardcoded blocks; props may be bound with `bindEntry`. */
  defaultBlocks: readonly Block[];
  /** Shown when no published entry has this value. */
  notFound: ReactNode;
  /** Shown while the collection's first read is in flight. */
  loading?: ReactNode;
  /** Wraps the page in the site's chrome, given the entry (e.g. for head tags). */
  layout?: (content: ReactNode, entry: EntryContextValue) => ReactNode;
  /** The template page already in hand (e.g. from the prerender). */
  initialData?: PageData | null;
  baseUrl?: string;
  previewColor?: string;
}

/**
 * One entry's page (bbux cms-design/29): the collection's template page (the
 * bbux page at its pattern path, e.g. `/projects/:slug`, else `defaultBlocks`)
 * rendered with props bound to the entry. In the editor's preview the
 * template's draft shows with this entry's data.
 */
export function BbuxEntryPage({
  collection: name,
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
  const { entries, loading: pending, collection } = useCollection(name, { baseUrl });
  const entry = collection ? findEntry(collection, entries, value) : null;
  const current = useMemo(
    () => (collection && entry ? { collection, entry } : null),
    [collection, entry],
  );
  if (!current) return <>{pending ? (loading ?? null) : notFound}</>;
  const page = (
    <BbuxPage
      path={current.collection.path}
      registry={registry}
      defaultBlocks={defaultBlocks}
      initialData={initialData}
      baseUrl={baseUrl}
      previewColor={previewColor}
    />
  );
  return (
    <EntryContext.Provider value={current}>{layout ? layout(page, current) : page}</EntryContext.Provider>
  );
}
