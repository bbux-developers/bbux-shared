import type { CollectionSource, LinkValue } from './types';

/** One content entry of a collection, as `/_bbux/graphql` returns it. */
export type Entry = { id: string } & Record<string, unknown>;

/**
 * A collection: the published entries of one bbux definition, each with its
 * own page at `path` (bbux cms-design/29). `path` has exactly one `:param`
 * segment, filled from the entry field of the same name (`/projects/:slug`).
 */
export interface SiteCollection {
  /** What the editor calls it ("Projects"); defaults to the name, capitalised. */
  label?: string;
  /** The definition's property name in bbux (`project`). */
  definitionKey: string;
  /** The definition's GraphQL list field; defaults to `articles`. */
  list?: string;
  /** The entry page's route, e.g. `/projects/:slug`. */
  path: string;
  /** The page that lists the entries; the editor's page switcher nests the
   *  entries under it. Defaults to `path` without its trailing `:param`
   *  segment (`/projects`). */
  listPath?: string;
  /** The entry field the editor and links show; defaults to `title`. */
  titleField?: string;
  /** Extra GraphQL selection for each entry (`hero { id } facts { title text }`). */
  fields?: string;
  /** Sort order, as the list's `orderBy` enum (`{ field: 'SORT_ORDER', direction: 'ASC' }`). */
  orderBy?: { field: string; direction: 'ASC' | 'DESC' };
  /** Whether the editor's link picker offers its entries (default true). */
  linkable?: boolean;
}

/** A collection as `getSiteCollections` returns it. */
export interface ConfiguredSiteCollection extends Required<Omit<SiteCollection, 'orderBy' | 'fields' | 'listPath'>> {
  name: string;
  /** The list page's path, or null when the entry path has none (`/:slug`). */
  listPath: string | null;
  /** The `:param` in `path` (`slug`). */
  param: string;
  fields: string;
  orderBy?: SiteCollection['orderBy'];
}

/** A link to a collection entry: resolved to the entry's current path when rendered. */
export interface EntryRef {
  collection: string;
  id: string;
}

export const COLLECTION_NAME_PATTERN = /^[a-z][A-Za-z0-9]{0,39}$/;
const IDENT = /^[a-z][A-Za-z0-9]{0,63}$/;
const ENUM = /^[A-Z][A-Z0-9_]{0,63}$/;
const SEGMENT = /^([a-z0-9-]+|:[a-z][A-Za-z0-9]{0,39})$/;
const SELECTION = /^[A-Za-z0-9_\s{}:]*$/;
const LIST_PATH = /^\/([a-z0-9-]+(\/[a-z0-9-]+)*)?$/;
const MAX_ENTRIES = 500;

function inferredListPath(segments: string[]): string | null {
  if (!segments[segments.length - 1]?.startsWith(':') || segments.length < 2) return null;
  return `/${segments.slice(0, -1).join('/')}`;
}

function capitalise(name: string): string {
  return name.charAt(0).toUpperCase() + name.slice(1);
}

/** Check and fill in a collection's config; a reason string when it is unusable. */
export function configureCollection(name: string, c: SiteCollection): ConfiguredSiteCollection | string {
  if (!COLLECTION_NAME_PATTERN.test(name)) return 'use letters and digits, starting with a lowercase letter';
  if (!IDENT.test(c.definitionKey)) return `definitionKey "${c.definitionKey}" is not a property name`;
  const list = c.list ?? 'articles';
  const titleField = c.titleField ?? 'title';
  if (!IDENT.test(list) || !IDENT.test(titleField)) return 'list and titleField must be GraphQL field names';
  const segments = c.path.split('/').slice(1);
  if (!c.path.startsWith('/') || segments.some((s) => !SEGMENT.test(s))) return `path "${c.path}" is not a page path`;
  const params = segments.filter((s) => s.startsWith(':'));
  if (params.length !== 1) return `path "${c.path}" needs exactly one :param`;
  if (c.fields !== undefined && !SELECTION.test(c.fields)) return 'fields must be a plain GraphQL selection';
  if (c.orderBy && !ENUM.test(c.orderBy.field)) return `orderBy field "${c.orderBy.field}" is not an enum value`;
  const listPath = c.listPath ?? inferredListPath(segments);
  if (listPath !== null && !LIST_PATH.test(listPath)) return `listPath "${listPath}" is not a page path`;
  return {
    name,
    label: c.label ?? capitalise(name),
    definitionKey: c.definitionKey,
    list,
    path: c.path,
    titleField,
    fields: c.fields ?? '',
    linkable: c.linkable !== false,
    listPath,
    param: params[0]!.slice(1),
    ...(c.orderBy ? { orderBy: { field: c.orderBy.field, direction: c.orderBy.direction === 'DESC' ? 'DESC' : 'ASC' } } : {}),
  };
}

/** The GraphQL operation name a collection's read uses (the prerender keys on it). */
export function collectionOperation(name: string): string {
  return `bbuxCollection_${name}`;
}

/** The GraphQL document that reads a collection's published entries. */
export function collectionQuery(c: ConfiguredSiteCollection): string {
  const orderBy = c.orderBy ? `, orderBy: { field: ${c.orderBy.field}, direction: ${c.orderBy.direction} }` : '';
  const fields = c.fields.replace(/\s+/g, ' ').trim();
  return `query ${collectionOperation(c.name)}($key: String!) { list: ${c.list}(definitionKey: $key, limit: ${MAX_ENTRIES}${orderBy}) { data { id ${c.param} ${c.titleField}${fields ? ` ${fields}` : ''} } } }`;
}

/** The entries in a `/_bbux/graphql` response body, or null when it isn't one. */
export function entriesFromResponse(body: unknown): Entry[] | null {
  if (!body || typeof body !== 'object') return null;
  const data = (body as { data?: { list?: { data?: unknown } } }).data;
  const rows = data?.list?.data;
  if (!Array.isArray(rows)) return null;
  return rows.filter(
    (r): r is Entry => !!r && typeof r === 'object' && typeof (r as { id?: unknown }).id === 'string',
  );
}

function paramValue(c: ConfiguredSiteCollection, entry: Entry): string | null {
  const v = entry[c.param];
  if (typeof v === 'number') return String(v);
  return typeof v === 'string' && /^[a-z0-9-]+$/.test(v) ? v : null;
}

/** The entry's page path (`/projects/kew-residence`), or null when its param is empty or unsafe. */
export function entryPath(c: ConfiguredSiteCollection, entry: Entry): string | null {
  const value = paramValue(c, entry);
  return value === null ? null : c.path.replace(`:${c.param}`, value);
}

/** The entry's title, as links and the editor show it. */
export function entryTitle(c: ConfiguredSiteCollection, entry: Entry): string {
  const v = entry[c.titleField];
  return typeof v === 'string' ? v : '';
}

/** The entry whose param equals `value`, or null. */
export function findEntry(c: ConfiguredSiteCollection, entries: readonly Entry[], value: string): Entry | null {
  return entries.find((e) => paramValue(c, e) === value) ?? null;
}

/** A link to the entry (label = its title), resolved to its current path when rendered. */
export function entryLink(c: ConfiguredSiteCollection, entry: Entry): LinkValue {
  return { label: entryTitle(c, entry), href: entryPath(c, entry) ?? '', entry: { collection: c.name, id: entry.id } };
}

/** `/_bbux/media/<id>` for a media value (`{ id }` or an id), else null. */
export function mediaSrc(value: unknown): string | null {
  const id = typeof value === 'string' ? value : (value as { id?: unknown } | null)?.id;
  return typeof id === 'string' && /^[0-9]+$/.test(id) ? `/_bbux/media/${id}` : null;
}

export function isEntryRef(v: unknown): v is EntryRef {
  if (!v || typeof v !== 'object') return false;
  const r = v as Record<string, unknown>;
  return typeof r.collection === 'string' && typeof r.id === 'string';
}

export function isCollectionSource(v: unknown): v is CollectionSource {
  if (!v || typeof v !== 'object' || Array.isArray(v)) return false;
  const s = v as Record<string, unknown>;
  return (
    (s.mode === 'all' || s.mode === 'pick') &&
    (s.ids === undefined || (Array.isArray(s.ids) && s.ids.every((id) => typeof id === 'string'))) &&
    (s.limit === undefined || typeof s.limit === 'number')
  );
}

/**
 * The entries a `collection` field's value shows: the picked ones in their
 * order (skipping any no longer published), or every entry up to `limit`.
 * Anything that isn't a `CollectionSource` (e.g. a value saved before the
 * block had this field) shows every entry.
 */
export function selectEntries(entries: readonly Entry[], source: unknown): Entry[] {
  if (!isCollectionSource(source)) return [...entries];
  if (source.mode === 'pick') {
    const byId = new Map(entries.map((e) => [e.id, e]));
    return (source.ids ?? []).flatMap((id) => {
      const e = byId.get(id);
      return e ? [e] : [];
    });
  }
  const limit = source.limit;
  return typeof limit === 'number' && Number.isInteger(limit) && limit > 0 ? entries.slice(0, limit) : [...entries];
}
