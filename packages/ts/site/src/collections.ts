import type {
  CollectionBinding,
  CollectionOrder,
  CollectionRole,
  CollectionSource,
  EntryRef,
  ImageValue,
} from './types';

/** One published entry of a bbux definition, as `/_bbux/entries` returns it. */
export type Entry = { id: string } & Record<string, unknown>;

export const COLLECTION_ROLES: readonly CollectionRole[] = ['title', 'slug', 'image', 'gallery', 'body'];

const ID = /^[0-9]{1,20}$/;
const PROP = /^[a-z][A-Za-z0-9]{0,63}$/;
const MAX_FIELDS = 32;

function isOrder(v: unknown): v is CollectionOrder {
  if (!v || typeof v !== 'object') return false;
  const o = v as Record<string, unknown>;
  return typeof o.field === 'string' && PROP.test(o.field) && (o.direction === 'ASC' || o.direction === 'DESC');
}

function isFieldMap(v: unknown): v is Record<string, string> {
  if (!v || typeof v !== 'object' || Array.isArray(v)) return false;
  const entries = Object.entries(v as Record<string, unknown>);
  return entries.length <= MAX_FIELDS && entries.every(([k, p]) => PROP.test(k) && typeof p === 'string' && PROP.test(p));
}

/** The binding in `v` (a block's collection value or a page's `collection`), or null. */
export function collectionBinding(v: unknown): CollectionBinding | null {
  if (!v || typeof v !== 'object' || Array.isArray(v)) return null;
  const b = v as Record<string, unknown>;
  if (typeof b.definition !== 'string' || !ID.test(b.definition)) return null;
  if (b.fields !== undefined && !isFieldMap(b.fields)) return null;
  if (b.orderBy !== undefined && !isOrder(b.orderBy)) return null;
  return {
    definition: b.definition,
    ...(b.fields ? { fields: { ...(b.fields as Record<string, string>) } } : {}),
    ...(b.orderBy ? { orderBy: { ...(b.orderBy as CollectionOrder) } } : {}),
  };
}

/** The definition property a role (or route param) reads: its mapping, else the role's own name. */
export function roleField(binding: Pick<CollectionBinding, 'fields'>, role: string): string {
  return binding.fields?.[role] ?? role;
}

/** The entry's value for a role. */
export function entryValue(binding: Pick<CollectionBinding, 'fields'>, entry: Entry, role: string): unknown {
  return entry[roleField(binding, role)];
}

/** The entry's title, as links and the editor show it. */
export function entryTitle(binding: Pick<CollectionBinding, 'fields'>, entry: Entry): string {
  const v = entryValue(binding, entry, 'title');
  return typeof v === 'string' ? v : typeof v === 'number' ? String(v) : '';
}

/** The entry's text for a role (`body`), trimmed; '' when it isn't text. */
export function entryText(binding: Pick<CollectionBinding, 'fields'>, entry: Entry, role: string): string {
  const v = entryValue(binding, entry, role);
  return typeof v === 'string' ? v.trim() : '';
}

/** `/_bbux/media/<id>` for a media value (`{ id }` or an id), else null. */
export function mediaSrc(value: unknown): string | null {
  const id = typeof value === 'string' ? value : (value as { id?: unknown } | null)?.id;
  return typeof id === 'string' && /^[0-9]+$/.test(id) ? `/_bbux/media/${id}` : null;
}

function mediaAlt(value: unknown): string {
  const a = (value as { alt?: unknown } | null)?.alt;
  return typeof a === 'string' ? a.trim() : '';
}

/** A media value as an image (its alt text, else `fallbackAlt`), or null. */
export function mediaImage(value: unknown, fallbackAlt: string): ImageValue | null {
  const src = mediaSrc(value);
  return src ? { src, alt: mediaAlt(value) || fallbackAlt } : null;
}

/** The entry's image for a role (`image` by default), or null. */
export function entryImage(binding: Pick<CollectionBinding, 'fields'>, entry: Entry, role = 'image'): ImageValue | null {
  return mediaImage(entryValue(binding, entry, role), entryTitle(binding, entry));
}

/** The entry's images for a list role (`gallery` by default). */
export function entryGallery(binding: Pick<CollectionBinding, 'fields'>, entry: Entry, role = 'gallery'): ImageValue[] {
  const v = entryValue(binding, entry, role);
  if (!Array.isArray(v)) return [];
  const alt = entryTitle(binding, entry);
  return v.flatMap((m) => {
    const img = mediaImage(m, alt);
    return img ? [img] : [];
  });
}

/** The entries in a `/_bbux/entries` response body, or null when it isn't one. */
export function entriesFromResponse(body: unknown): Entry[] | null {
  const rows = (body as { entries?: unknown } | null)?.entries;
  if (!Array.isArray(rows)) return null;
  return rows.filter(
    (r): r is Entry => !!r && typeof r === 'object' && typeof (r as { id?: unknown }).id === 'string',
  );
}

/** The query a binding's entries are read with (`definition=…&orderBy=…`). */
export function entriesQuery(binding: Pick<CollectionBinding, 'definition' | 'orderBy'>): string {
  const q = new URLSearchParams({ definition: binding.definition });
  if (binding.orderBy) {
    q.set('orderBy', binding.orderBy.field);
    q.set('direction', binding.orderBy.direction);
  }
  return q.toString();
}

export function isEntryRef(v: unknown): v is EntryRef {
  if (!v || typeof v !== 'object') return false;
  const r = v as Record<string, unknown>;
  return typeof r.definition === 'string' && ID.test(r.definition) && typeof r.id === 'string';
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
