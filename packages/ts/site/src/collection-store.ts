import { useEffect, useSyncExternalStore } from 'react';
import {
  collectionOperation,
  collectionQuery,
  entriesFromResponse,
  entryPath,
  selectEntries,
  type ConfiguredSiteCollection,
  type Entry,
} from './collections';
import { getSiteCollection } from './site';
import type { LinkValue } from './types';

export interface FetchCollectionOptions {
  /** Origin to read from; defaults to same-origin (the site's `/_bbux/*` proxy). */
  baseUrl?: string;
  signal?: AbortSignal;
}

/**
 * Read a collection's published entries: `POST {baseUrl}/_bbux/graphql`
 * (keyless, published-only, cms-design/19). Resolves `null` when the read
 * fails for any reason. Never throws.
 */
export async function fetchCollection(
  c: ConfiguredSiteCollection,
  { baseUrl, signal }: FetchCollectionOptions = {},
): Promise<Entry[] | null> {
  const url = `${baseUrl ?? ''}/_bbux/graphql`;
  try {
    const res = await fetch(url, {
      method: 'POST',
      signal,
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({
        query: collectionQuery(c),
        operationName: collectionOperation(c.name),
        variables: { key: c.definitionKey },
      }),
    });
    if (!res.ok) {
      console.warn(`@bbux/site: collection ${c.name} read failed with ${res.status}`);
      return null;
    }
    const body = (await res.json()) as { errors?: { message?: string }[] };
    if (body.errors?.length) {
      console.warn(`@bbux/site: collection ${c.name}: ${body.errors.map((e) => e.message).join('; ')}`);
      return null;
    }
    const entries = entriesFromResponse(body);
    if (!entries) console.warn(`@bbux/site: collection ${c.name} returned an unexpected shape`);
    return entries;
  } catch (err) {
    if (signal?.aborted) return null;
    console.warn(`@bbux/site: collection ${c.name} read failed`, err);
    return null;
  }
}

/** The id of the `<script type="application/json">` a prerender inlines a collection's response in. */
export function prerenderedCollectionId(name: string): string {
  return `bbux-collection-${name}`;
}

function prerendered(name: string): Entry[] | null {
  if (typeof document === 'undefined') return null;
  const el = document.getElementById(prerenderedCollectionId(name));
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
  listeners: Set<() => void>;
}

const slots = new Map<string, Slot>();

function slot(name: string): Slot {
  let s = slots.get(name);
  if (!s) {
    s = { entries: prerendered(name), status: 'idle', listeners: new Set() };
    slots.set(name, s);
  }
  return s;
}

function load(name: string, baseUrl?: string): void {
  const s = slot(name);
  const c = getSiteCollection(name);
  if (s.status !== 'idle' || !c) return;
  s.status = 'loading';
  fetchCollection(c, { baseUrl }).then((entries) => {
    s.status = 'done';
    if (entries) s.entries = entries;
    else if (!s.entries) s.entries = [];
    for (const l of s.listeners) l();
  });
}

export interface CollectionState {
  /** The published entries, in the collection's order (empty until loaded). */
  entries: Entry[];
  /** True until the first read lands (false at once when prerendered). */
  loading: boolean;
  collection: ConfiguredSiteCollection | null;
}

/**
 * A collection's published entries, read once per page load and shared by
 * every caller. Starts from the prerendered copy when the page has one, then
 * refreshes, so entries published since the build show without a rebuild.
 */
export function useCollection(name: string, { baseUrl }: { baseUrl?: string } = {}): CollectionState {
  const s = slot(name);
  const entries = useSyncExternalStore(
    (cb) => {
      s.listeners.add(cb);
      return () => s.listeners.delete(cb);
    },
    () => s.entries,
    () => s.entries,
  );
  useEffect(() => load(name, baseUrl), [name, baseUrl]);
  const collection = getSiteCollection(name);
  return { entries: entries ?? [], loading: entries === null && collection !== null, collection };
}

/**
 * The entries a block's `collection` field shows (`selectEntries` over
 * `useCollection(name)`): every published entry, the picked ones, or the
 * first `limit`.
 */
export function useCollectionSource(
  name: string,
  source: unknown,
  options: { baseUrl?: string } = {},
): CollectionState {
  const state = useCollection(name, options);
  return { ...state, entries: selectEntries(state.entries, source) };
}

/** A link's href: the linked entry's current path when it links to one, else `href`. */
export function useLinkHref(link: LinkValue | null | undefined): string {
  const name = link?.entry?.collection ?? '';
  const { entries, collection } = useCollection(name);
  if (!link) return '';
  if (!link.entry || !collection) return link.href;
  const entry = entries.find((e) => e.id === link.entry?.id);
  return (entry && entryPath(collection, entry)) || link.href;
}

/** Tests only: forget every loaded collection. */
export function resetCollections(): void {
  slots.clear();
}
