import type { ComponentType } from 'react';

// ── Page data (the shape GET /_bbux/page returns; cms-design/27 "E1 contract") ──

/** One block instance on a page. `id` is stable per instance (editor-generated). */
export interface Block {
  id: string;
  /** A block name from the site's registry (`^[A-Z][A-Za-z0-9]{0,63}$`). */
  type: string;
  /** Any JSON object; merged over the block's `defaults` when rendered. */
  props: Record<string, unknown>;
  hidden?: boolean;
}

/** A published page as `/_bbux/page` serves it. */
export interface PageData {
  path: string;
  title: string;
  description: string;
  blocks: Block[];
  /** ISO timestamp of the last publish. */
  publishedAt: string | null;
}

/** A site-wide region as `GET /_bbux/region` returns it (published only). */
export interface RegionData {
  name: string;
  blocks: Block[];
  /** ISO timestamp of the last publish. */
  publishedAt: string | null;
}

// ── Field values for the structured kinds ──

/** Value of a `link` field (a button or text link). */
export interface LinkValue {
  label: string;
  href: string;
  /** Open in a new tab (the editor's "Open in new tab" switch). */
  newTab?: boolean;
  /** A collection entry this links to: rendered at the entry's current path
   *  (`useLinkHref`), so renaming its slug doesn't break the link. `href` is
   *  the path when the link was picked, used until the collection loads. */
  entry?: { collection: string; id: string };
}

/** Value of an `image` field. */
export interface ImageValue {
  src: string;
  alt: string;
}

/** Value of a `collection` field: which published entries of the field's
 *  collection a block shows (bbux cms-design/29). Never the entries' content:
 *  that always comes from bbux. */
export interface CollectionSource {
  /** `all`: every published entry, in the collection's order. `pick`: the
   *  entries in `ids`, in that order. */
  mode: 'all' | 'pick';
  ids?: string[];
  /** With `all`: show at most this many (absent shows every entry). */
  limit?: number;
}

// ── Field definitions (the editor's properties panel is generated from these) ──

interface FieldBase {
  label: string;
  required?: boolean;
  hint?: string;
}

export interface TextField extends FieldBase {
  kind: 'text';
  maxLength?: number;
  placeholder?: string;
}

/** Long text with basic formatting. */
export interface LongTextField extends FieldBase {
  kind: 'longText';
  maxLength?: number;
}

export interface LinkField extends FieldBase {
  kind: 'link';
  maxLength?: number;
}

export interface ImageField extends FieldBase {
  kind: 'image';
}

export interface ChoiceOption {
  value: string;
  label: string;
}

export interface ChoiceField extends FieldBase {
  kind: 'choice';
  options: ChoiceOption[];
}

export interface ToggleField extends FieldBase {
  kind: 'toggle';
}

export interface NumberField extends FieldBase {
  kind: 'number';
  min?: number;
  max?: number;
  step?: number;
}

export interface PhoneField extends FieldBase {
  kind: 'phone';
}

export interface EmailField extends FieldBase {
  kind: 'email';
}

/** A block's entries from a collection (`configureSite({ collections })`),
 *  chosen by the editor as "all" or "these", never typed in by hand. */
export interface CollectionField extends FieldBase {
  kind: 'collection';
  /** The collection's name in `configureSite({ collections })`. */
  collection: string;
  /** Let editors choose which entries to show (default true). */
  pick?: boolean;
  /** Offer "Show at most" up to this many (absent: no limit option). */
  maxLimit?: number;
}

/** A list of items, each edited with `itemFields` (like a bbux repeater, doc 18). */
export interface ListField<Item = any> extends FieldBase {
  kind: 'list';
  itemFields: FieldsFor<Item>;
  /** Singular noun for one item in the editor ("Card", "Step"). */
  itemLabel?: string;
  min?: number;
  max?: number;
}

/** Any field definition. */
export type FieldDef =
  | TextField
  | LongTextField
  | LinkField
  | ImageField
  | ChoiceField
  | ToggleField
  | NumberField
  | ListField
  | PhoneField
  | EmailField
  | CollectionField;

export type FieldKind = FieldDef['kind'];

type IsAny<T> = 0 extends 1 & T ? true : false;

/**
 * The field kinds that can edit a prop of type `V`: strings take text-like
 * kinds, numbers `number`, booleans `toggle`, `LinkValue` `link`, `ImageValue`
 * `image`, `CollectionSource` `collection`, arrays `list` (with item fields
 * for the element type).
 */
export type FieldFor<V> =
  IsAny<V> extends true
    ? FieldDef
    : unknown extends V
      ? FieldDef
      : [NonNullable<V>] extends [boolean]
        ? ToggleField
        : [NonNullable<V>] extends [number]
          ? NumberField
          : [NonNullable<V>] extends [string]
            ? TextField | LongTextField | ChoiceField | PhoneField | EmailField
            : [NonNullable<V>] extends [readonly (infer Item)[]]
              ? ListField<Item>
              : [NonNullable<V>] extends [LinkValue]
                ? LinkField
                : [NonNullable<V>] extends [ImageValue]
                  ? ImageField
                  : [NonNullable<V>] extends [CollectionSource]
                    ? CollectionField
                    : never;

/** One field definition per prop of `P` (every prop is editable). */
export type FieldsFor<P> =
  IsAny<P> extends true
    ? Record<string, FieldDef>
    : { [K in keyof P & string]-?: FieldFor<P[K]> };

// ── Blocks ──

export interface BlockDefinition<P extends object = any> {
  /** Registry name, stored in each block instance (`^[A-Z][A-Za-z0-9]{0,63}$`). */
  type: string;
  /** Shown in the editor's block picker. */
  label: string;
  description?: string;
  fields: FieldsFor<P>;
  /** Today's content; stored props are merged over these when rendering. */
  defaults: P;
  component: ComponentType<P>;
}

/** A block of any props, as the registry holds it. */
export type AnyBlockDefinition = BlockDefinition<any>;
