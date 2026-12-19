import { useCallback, useEffect, useMemo, useSyncExternalStore } from 'react';
import {
  collectionBinding,
  entriesFromResponse,
  entriesQuery,
  entryGallery,
  entryImage,
  entryText,
  entryTitle,
  isEntryRef,
  roleField,
  selectEntries,
  type Entry,
} from './collections';
import { entryPath, routeForDefinition, useCollectionRoutes, type CollectionRoute } from './routes';
import type { CollectionBinding, EntryRef, ImageValue, LinkValue } from './types';

export interface FetchEntriesOptions {
  /** Origin to read from; defaults to same-origin (the site's `/_bbux/*` proxy). */
  baseUrl?: string;
  signal?: AbortSignal;
}

/**
 * Read a definition's published entries: `GET {baseUrl}/_bbux/entries`
 * (keyless, published-only, cms-design/29). Resolves `null` when the read
 * fails for any reason. Never throws.
 */
export async function fetchEntries(
  binding: Pick<CollectionBinding, 'definition' | 'orderBy'>,
  { baseUrl, signal }: FetchEntriesOptions = {},
): Promise<Entry[] | null> {
  const url = `${baseUrl ?? ''}/_bbux/entries?${entriesQuery(binding)}`;
  try {
    const res = await fetch(url, { signal, headers: { Accept: 'application/json' } });
    if (!res.ok) {
      console.warn(`@bbux/site: GET ${url} failed with ${res.status}`);
      return null;
    }
    const entries = entriesFromResponse(await res.json());
    if (!entries) console.warn(`@bbux/site: GET ${url} returned an unexpected shape`);
    return entries;
  } catch (err) {
    if (!signal?.aborted) console.warn(`@bbux/site: GET ${url} failed`, err);
    return null;
  }
}

/** The id of the `<script type="application/json">` a prerender inlines a binding's entries in. */
export function prerenderedEntriesId(binding: Pick<CollectionBinding, 'definition' | 'orderBy'>): string {
  const order = binding.orderBy ? `-${binding.orderBy.field}-${binding.orderBy.direction.toLowerCase()}` : '';
  return `bbux-entries-${binding.definition}${order}`;
}

function prerendered(binding: Pick<CollectionBinding, 'definition' | 'orderBy'>): Entry[] | null {
  if (typeof document === 'undefined') return null;
  const el = document.getElementById(prerenderedEntriesId(binding));
  if (!el) return null;
  try {
    return entriesFromResponse(JSON.parse(el.textContent ?? ''));
  } catch {
    return null;
  }
}

interface Slot {
  entries: Entry[] | null;
  status: 'idle' | 'loading' | 'done';
  version: number;
  listeners: Set<() => void>;
}

const slots = new Map<string, Slot>();
const NONE: Slot = { entries: [], status: 'done', version: 0, listeners: new Set() };

function slot(binding: CollectionBinding | null): Slot {
  if (!binding) return NONE;
  const key = entriesQuery(binding);
  let s = slots.get(key);
  if (!s) {
    s = { entries: prerendered(binding), status: 'idle', version: 0, listeners: new Set() };
    slots.set(key, s);
  }
  return s;
}

function load(binding: CollectionBinding | null, baseUrl?: string): void {
  const s = slot(binding);
  if (!binding || s.status !== 'idle') return;
  s.status = 'loading';
  fetchEntries(binding, { baseUrl }).then((entries) => {
    s.status = 'done';
    s.version += 1;
    if (entries) s.entries = entries;
    else if (!s.entries) s.entries = [];
    for (const l of s.listeners) l();
  });
}

export interface EntriesState {
  /** The published entries, in the binding's order (empty until loaded, or without a definition). */
  entries: Entry[];
  /** True until the first read lands (false at once when prerendered). */
  loading: boolean;
}

/**
 * A definition's published entries, read once per page load per binding and
 * shared by every caller. Starts from the prerendered copy when the page has
 * one, then refreshes, so entries published since the build show without a
 * rebuild. Null (no definition picked yet) reads nothing.
 */
export function useEntries(binding: unknown, { baseUrl }: { baseUrl?: string } = {}): EntriesState {
  const parsed = collectionBinding(binding);
  const key = parsed ? entriesQuery(parsed) : '';
  const stable = useMemo(() => parsed, [key]);
  const s = slot(stable);
  const entries = useSyncExternalStore(
    (cb) => {
      s.listeners.add(cb);
      return () => s.listeners.delete(cb);
    },
    () => s.entries,
    () => s.entries,
  );
  useEffect(() => load(stable, baseUrl), [stable, baseUrl]);
  return { entries: entries ?? [], loading: entries === null };
}

/** One entry as a collection block renders it, with every role filled through the binding's field map. */
export interface CollectionItem {
  id: string;
  title: string;
  /** The entry's page (its definition's template route), or '' when it has none. */
  href: string;
  image: ImageValue | null;
  gallery: ImageValue[];
  body: string;
  /** A link to the entry, kept pointing at it if its slug changes. */
  link: LinkValue;
  entry: Entry;
  binding: CollectionBinding;
}

export interface CollectionItemsState {
  items: CollectionItem[];
  loading: boolean;
  binding: CollectionBinding | null;
}

/**
 * The items a block's `collection` field value shows: its definition's
 * published entries (every one, the picked ones, or the first `limit`), each
 * read through the value's field map, linked to the entry's page when a
 * template page in bbux is bound to the same definition.
 */
export function useCollectionItems(source: unknown, options: { baseUrl?: string } = {}): CollectionItemsState {
  const binding = collectionBinding(source);
  const { entries, loading } = useEntries(binding, options);
  const { routes } = useCollectionRoutes(options);
  const items = useMemo(() => {
    if (!binding) return [];
    const route = routeForDefinition(routes, binding.definition);
    return selectEntries(entries, source).map((entry): CollectionItem => {
      const href = (route && entryPath(route, entry)) || '';
      return {
        id: entry.id,
        title: entryTitle(binding, entry),
        href,
        image: entryImage(binding, entry),
        gallery: entryGallery(binding, entry),
        body: entryText(binding, entry, 'body'),
        link: { label: entryTitle(binding, entry), href, entry: { definition: binding.definition, id: entry.id } },
        entry,
        binding,
      };
    });
  }, [binding ? entriesQuery(binding) : '', JSON.stringify(binding?.fields ?? null), entries, routes, source]);
  return { items, loading, binding };
}

/** A link's href: the linked entry's current page when it links to one, else `href`. */
export function useLinkHref(link: LinkValue | null | undefined): string {
  const ref = isEntryRef(link?.entry) ? link.entry : null;
  const { routes } = useCollectionRoutes();
  const route = ref ? routeForDefinition(routes, ref.definition) : null;
  const { entries } = useEntries(route?.binding ?? null);
  if (!link) return '';
  if (!ref || !route) return link.href;
  const entry = entries.find((e) => e.id === ref.id);
  return (entry && entryPath(route, entry)) || link.href;
}

function idRoute(route: CollectionRoute): boolean {
  return roleField(route.binding, route.param) === 'id';
}

export function entryPathKey(ref: EntryRef): string {
  return `${ref.definition}:${ref.id}`;
}

export function useEntryPaths(refs: readonly EntryRef[], { baseUrl }: { baseUrl?: string } = {}): ReadonlyMap<string, string> {
  const { routes } = useCollectionRoutes({ baseUrl });
  const refsKey = refs.map(entryPathKey).join(',');
  const needed = useMemo(() => {
    const out = new Map<string, CollectionBinding>();
    for (const ref of refs) {
      const route = routeForDefinition(routes, ref.definition);
      if (route && !idRoute(route)) out.set(entriesQuery(route.binding), route.binding);
    }
    return out;
  }, [routes, refsKey]);
  const neededKey = [...needed.keys()].join('|');
  const bindings = useMemo(() => [...needed.values()], [neededKey]);
  const subscribe = useCallback(
    (cb: () => void) => {
      const watched = bindings.map(slot);
      for (const s of watched) s.listeners.add(cb);
      return () => {
        for (const s of watched) s.listeners.delete(cb);
      };
    },
    [bindings],
  );
  const versions = () => bindings.map((b) => slot(b).version).join(',');
  const version = useSyncExternalStore(subscribe, versions, versions);
  useEffect(() => {
    for (const b of bindings) load(b, baseUrl);
  }, [bindings, baseUrl]);
  return useMemo(() => {
    const paths = new Map<string, string>();
    for (const ref of refs) {
      const route = routeForDefinition(routes, ref.definition);
      if (!route) continue;
      const entry = idRoute(route) ? { id: ref.id } : slot(route.binding).entries?.find((e) => e.id === ref.id);
      const path = entry ? entryPath(route, entry) : null;
      if (path) paths.set(entryPathKey(ref), path);
    }
    return paths;
  }, [refsKey, routes, version]);
}

/** Tests only: forget every loaded entry list. */
export function resetEntries(): void {
  slots.clear();
}
