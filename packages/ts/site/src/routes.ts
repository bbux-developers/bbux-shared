import { useEffect, useSyncExternalStore } from 'react';
import { collectionBinding, roleField, type Entry } from './collections';
import { isPreviewMode } from './preview/protocol';
import type { CollectionBinding } from './types';

/**
 * A collection page route: a template page in bbux (`/projects/:slug`) bound
 * to a definition, so each published entry has a page at the path with the
 * `:param` filled from the entry (cms-design/29).
 */
export interface CollectionRoute {
  /** The template page's path, e.g. `/projects/:slug`. */
  path: string;
  /** The `:param` (`slug`); filled from the entry field it maps to (`fields.slug`, else `slug`). */
  param: string;
  binding: CollectionBinding;
}

/** `/about/` → `/about`; empty → `/`. */
export function catchAllPath(path: string): string {
  const trimmed = path.replace(/\/+$/, '');
  return trimmed === '' ? '/' : trimmed;
}

const SEGMENT = /^([a-z0-9-]+|:[a-z][A-Za-z0-9]{0,39})$/;
const VALUE = /^[a-z0-9-]+$/;

/** A template path's route, or null when `path` isn't a template with exactly one `:param`. */
export function collectionRoute(path: string, binding: unknown): CollectionRoute | null {
  const b = collectionBinding(binding);
  if (!b || !path.startsWith('/')) return null;
  const segments = path.split('/').slice(1);
  if (segments.some((s) => !SEGMENT.test(s))) return null;
  const params = segments.filter((s) => s.startsWith(':'));
  if (params.length !== 1) return null;
  return { path, param: params[0]!.slice(1), binding: b };
}

/** The route `path` (a concrete URL path) is an entry page of, with its `:param` value. */
export function matchCollectionRoute(
  routes: readonly CollectionRoute[],
  path: string,
): { route: CollectionRoute; value: string } | null {
  const segments = path.split('/').slice(1);
  for (const route of routes) {
    const pattern = route.path.split('/').slice(1);
    if (pattern.length !== segments.length) continue;
    let value: string | null = null;
    const ok = pattern.every((p, i) => {
      const s = segments[i]!;
      if (p.startsWith(':')) {
        value = s;
        return VALUE.test(s);
      }
      return p === s;
    });
    if (ok && value !== null) return { route, value };
  }
  return null;
}

/** The first route whose binding reads `definition`. */
export function routeForDefinition(routes: readonly CollectionRoute[], definition: string): CollectionRoute | null {
  return routes.find((r) => r.binding.definition === definition) ?? null;
}

function paramValue(route: CollectionRoute, entry: Entry): string | null {
  const field = roleField(route.binding, route.param);
  const v = field === undefined ? undefined : entry[field];
  if (typeof v === 'number' && Number.isInteger(v) && v >= 0) return String(v);
  return typeof v === 'string' && VALUE.test(v) ? v : null;
}

/** The entry's page path (`/projects/kew-residence`), or null when its param is empty or unsafe. */
export function entryPath(route: CollectionRoute, entry: Entry): string | null {
  const value = paramValue(route, entry);
  return value === null ? null : route.path.replace(`:${route.param}`, value);
}

/** The entry whose route param equals `value`, or null. */
export function findEntry(route: CollectionRoute, entries: readonly Entry[], value: string): Entry | null {
  return entries.find((e) => paramValue(route, e) === value) ?? null;
}

/** The collection routes in a `/_bbux/pages` response body, or null when it isn't one. */
export function routesFromPages(body: unknown): CollectionRoute[] | null {
  const pages = (body as { pages?: unknown } | null)?.pages;
  if (!Array.isArray(pages)) return null;
  return pages.flatMap((p) => {
    const path = (p as { path?: unknown } | null)?.path;
    const route = typeof path === 'string' ? collectionRoute(path, (p as { collection?: unknown }).collection) : null;
    return route ? [route] : [];
  });
}

/** The paths a `/_bbux/pages` response body marks hidden on the live site; `[]` when it has none. */
export function hiddenFromPages(body: unknown): string[] {
  const hidden = (body as { hidden?: unknown } | null)?.hidden;
  if (!Array.isArray(hidden)) return [];
  return hidden.flatMap((p) => (typeof p === 'string' && p.startsWith('/') ? [catchAllPath(p)] : []));
}

interface PublishedPages {
  routes: CollectionRoute[];
  hidden: string[];
}

function publishedFromPages(body: unknown): PublishedPages | null {
  const routes = routesFromPages(body);
  return routes ? { routes, hidden: hiddenFromPages(body) } : null;
}

/** The id of the `<script type="application/json">` a prerender inlines `/_bbux/pages` in. */
export const PRERENDERED_PAGES_ID = 'bbux-pages';

function prerendered(): PublishedPages | null {
  if (typeof document === 'undefined') return null;
  const el = document.getElementById(PRERENDERED_PAGES_ID);
  if (!el) return null;
  try {
    return publishedFromPages(JSON.parse(el.textContent ?? ''));
  } catch {
    return null;
  }
}

async function fetchPublishedPages({
  baseUrl,
  signal,
}: { baseUrl?: string; signal?: AbortSignal } = {}): Promise<PublishedPages | null> {
  const url = `${baseUrl ?? ''}/_bbux/pages`;
  try {
    const res = await fetch(url, { signal, headers: { Accept: 'application/json' } });
    if (!res.ok) {
      console.warn(`@bbux/site: GET ${url} failed with ${res.status}`);
      return null;
    }
    const pages = publishedFromPages(await res.json());
    if (!pages) console.warn(`@bbux/site: GET ${url} returned an unexpected shape`);
    return pages;
  } catch (err) {
    if (!signal?.aborted) console.warn(`@bbux/site: GET ${url} failed`, err);
    return null;
  }
}

/** Read the site's published collection routes (`GET {baseUrl}/_bbux/pages`); null when the read fails. */
export async function fetchCollectionRoutes(
  options: { baseUrl?: string; signal?: AbortSignal } = {},
): Promise<CollectionRoute[] | null> {
  return (await fetchPublishedPages(options))?.routes ?? null;
}

interface Store {
  published: PublishedPages | null;
  drafts: Readonly<Record<string, unknown>> | null;
  status: 'idle' | 'loading' | 'done';
  snapshot: RoutesState;
  listeners: Set<() => void>;
  subscribe: (listener: () => void) => () => void;
}

export interface RoutesState {
  routes: CollectionRoute[];
  /** False until the published routes are known (at once when prerendered). */
  loaded: boolean;
}

let store: Store | null = null;

function combine(published: PublishedPages | null, drafts: Readonly<Record<string, unknown>> | null): RoutesState {
  const routes = (published?.routes ?? []).filter((r) => !drafts || !(r.path in drafts));
  for (const [path, binding] of Object.entries(drafts ?? {})) {
    const route = collectionRoute(path, binding);
    if (route) routes.push(route);
  }
  return { routes, loaded: published !== null || drafts !== null };
}

function current(): Store {
  if (!store) {
    const published = prerendered();
    const listeners = new Set<() => void>();
    store = {
      published,
      drafts: null,
      status: 'idle',
      snapshot: combine(published, null),
      listeners,
      subscribe: (listener) => {
        listeners.add(listener);
        return () => listeners.delete(listener);
      },
    };
  }
  return store;
}

function changed(s: Store): void {
  s.snapshot = combine(s.published, s.drafts);
  for (const l of s.listeners) l();
}

function load(baseUrl?: string): void {
  const s = current();
  if (s.status !== 'idle') return;
  s.status = 'loading';
  fetchPublishedPages({ baseUrl }).then((pages) => {
    s.status = 'done';
    s.published = pages ?? s.published ?? { routes: [], hidden: [] };
    changed(s);
  });
}

/** Preview only: the editor's draft bindings by template path (null: unbound), over the published ones. */
export function setDraftCollectionRoutes(drafts: Readonly<Record<string, unknown>> | null): void {
  const s = current();
  s.drafts = drafts;
  changed(s);
}

/**
 * The site's collection routes, read once per page load (from the prerendered
 * copy when the page has one, then refreshed) and shared by every caller.
 */
export function useCollectionRoutes({ baseUrl }: { baseUrl?: string } = {}): RoutesState {
  const s = current();
  const state = useSyncExternalStore(s.subscribe, () => s.snapshot, () => s.snapshot);
  useEffect(() => load(baseUrl), [baseUrl]);
  return state;
}

/**
 * Whether bbux hides the code page at `path` on the live site (trailing slash
 * ignored). False before the published list is known and always in preview.
 */
export function useHiddenPath(path: string, { baseUrl }: { baseUrl?: string } = {}): boolean {
  const s = current();
  const normalized = catchAllPath(path);
  const isHidden = () => !!s.published?.hidden.includes(normalized);
  const hidden = useSyncExternalStore(s.subscribe, isHidden, isHidden);
  useEffect(() => load(baseUrl), [baseUrl]);
  return hidden && !isPreviewMode();
}

/** Tests only: forget the loaded routes. */
export function resetCollectionRoutes(): void {
  store = null;
}
