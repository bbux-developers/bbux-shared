import { createContext, useContext } from 'react';
import { entryTitle, mediaSrc, roleField, type Entry } from './collections';
import type { CollectionRoute } from './routes';
import type { CollectionBinding } from './types';
import type { FieldDef } from './types';

/**
 * A block prop bound to the current entry (bbux cms-design/29): stored in the
 * page document as `{ "$entry": "hero" }` and replaced by the entry's value
 * (coerced to the prop's field kind) when an entry page renders. The first
 * segment may be a role (`image`) the template's binding maps to a field.
 */
export interface EntryBinding {
  $entry: string;
}

const BINDING_PATH = /^[A-Za-z][A-Za-z0-9]{0,63}(\.[A-Za-z][A-Za-z0-9]{0,63})*$/;

export function isEntryBinding(v: unknown): v is EntryBinding {
  return (
    !!v &&
    typeof v === 'object' &&
    !Array.isArray(v) &&
    typeof (v as { $entry?: unknown }).$entry === 'string' &&
    BINDING_PATH.test((v as EntryBinding).$entry)
  );
}

/** Bind a prop to an entry field (dotted for nested: `location.name`). */
export function bindEntry(field: string): EntryBinding {
  return { $entry: field };
}

export interface EntryContextValue {
  binding: CollectionBinding;
  entry: Entry;
  /** The template route the entry's page is served at. */
  route: CollectionRoute;
}

export const EntryContext = createContext<EntryContextValue | null>(null);

/** The entry an entry page is showing, or null outside `<BbuxEntryPage>`. */
export function useEntry(): EntryContextValue | null {
  return useContext(EntryContext);
}

function lookup(binding: CollectionBinding, entry: Entry, path: string): unknown {
  const [head, ...rest] = path.split('.');
  let v: unknown = entry;
  for (const key of [roleField(binding, head!) ?? head!, ...rest]) {
    if (!v || typeof v !== 'object') return undefined;
    v = (v as Record<string, unknown>)[key];
  }
  return v;
}

function mediaAlt(value: unknown): string {
  const a = (value as { alt?: unknown } | null)?.alt;
  return typeof a === 'string' ? a.trim() : '';
}

function isMediaRef(item: unknown): boolean {
  if (typeof item === 'string') return mediaSrc(item) !== null;
  return (
    mediaSrc(item) !== null &&
    Object.keys(item as object).every((k) => ['id', 'alt', 'url', 'kind', 'title'].includes(k))
  );
}

function coerce(value: unknown, field: FieldDef | undefined, alt: string): unknown {
  if (value === null || value === undefined) return undefined;
  switch (field?.kind) {
    case undefined:
      return value;
    case 'image': {
      if (value && typeof value === 'object' && typeof (value as { src?: unknown }).src === 'string') return value;
      const src = mediaSrc(value);
      if (src) return { src, alt: mediaAlt(value) || alt };
      return typeof value === 'string' ? { src: value, alt } : undefined;
    }
    case 'number':
      return typeof value === 'number' ? value : Number.isFinite(Number(value)) ? Number(value) : undefined;
    case 'toggle':
      return value === true;
    case 'list': {
      if (!Array.isArray(value)) return [];
      const itemFields = field.itemFields as Record<string, FieldDef>;
      const imageKey = Object.keys(itemFields).find((k) => itemFields[k]?.kind === 'image');
      return value
        .filter((item) => item && (typeof item === 'object' || typeof item === 'string'))
        .map((item) => {
          if (imageKey && isMediaRef(item)) return { [imageKey]: coerce(item, itemFields[imageKey], alt) };
          const out: Record<string, unknown> = {};
          for (const [key, sub] of Object.entries(item as Record<string, unknown>)) {
            const v = coerce(sub, itemFields[key], alt);
            if (v !== undefined) out[key] = v;
          }
          return out;
        });
    }
    case 'link':
      return value && typeof value === 'object' ? value : undefined;
    default:
      return typeof value === 'string' || typeof value === 'number' ? String(value) : undefined;
  }
}

/**
 * Replace a block's `{ "$entry": … }` props with the entry's values, coerced
 * to each prop's field kind: media → `{ src: /_bbux/media/<id>, alt }` for
 * images (the media's alt text, else the entry's title), lists item by item;
 * a list of media (a gallery) fills each item's image field. Without an entry (or an empty value) a bound
 * prop is dropped, so the block's default shows.
 */
export function resolveBindings(
  props: Record<string, unknown>,
  fields: Record<string, FieldDef>,
  current: EntryContextValue | null,
): Record<string, unknown> {
  let out: Record<string, unknown> | null = null;
  for (const [key, value] of Object.entries(props)) {
    if (!isEntryBinding(value)) continue;
    out ??= { ...props };
    const resolved = current
      ? coerce(
          lookup(current.binding, current.entry, value.$entry),
          fields[key],
          entryTitle(current.binding, current.entry),
        )
      : undefined;
    if (resolved === undefined) delete out[key];
    else out[key] = resolved;
  }
  return out ?? props;
}
