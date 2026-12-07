// The editor ⇄ preview protocol (bbux cms-design/27, "E2 contract" → "Preview
// protocol"). The bbux editor at /_bbux/edit/ on the site's own host loads the
// site's page in an iframe at `/<path>?bbux-preview=1`; both sides talk with
// window.postMessage, check `event.origin === location.origin` and tag every
// message with `source`.

import type { BlockRegistry } from '../registry';
import type { SitePage } from '../site';
import { collectionBinding } from '../collections';
import type { Block, CollectionBinding, FieldDef } from '../types';

/** The query parameter (with value "1") that asks a page for preview mode. */
export const PREVIEW_PARAM = 'bbux-preview';
export const PREVIEW_SOURCE = 'bbux-preview';
export const EDITOR_SOURCE = 'bbux-editor';

/** A block definition as the editor receives it (no component, JSON only). */
export interface SerializedBlockDefinition {
  type: string;
  label: string;
  description?: string;
  fields: Record<string, FieldDef>;
  defaults: Record<string, unknown>;
}

/** preview → editor. */
export type PreviewMessage =
  | {
      source: typeof PREVIEW_SOURCE;
      type: 'ready';
      path: string;
      registry: SerializedBlockDefinition[];
      /** The site's pages, from `configureSite` (absent when not configured). */
      sitePages?: SitePage[];
      /** This page's hardcoded blocks, from `<BbuxPage defaultBlocks>` (absent
       *  when the page has none). Plain JSON; non-JSON values stripped. */
      defaultBlocks?: Block[];
      /** Present (true) when the site serves pages bbux creates at new paths
       *  (`<BbuxCatchAll>`, declared with `configureSite({ catchAll: true })`).
       *  Absent on older sites: the editor can't add pages there. */
      catchAll?: true;
      /** The site's regions from `configureSite({ regions })` (absent when none). */
      regions?: PreviewRegion[];
      /** The entry this page shows (an entry page, `path` is then its
       *  template's pattern, e.g. `/projects/:slug`). */
      entry?: PreviewEntry;
    }
  | { source: typeof PREVIEW_SOURCE; type: 'select'; id: string | null }
  | { source: typeof PREVIEW_SOURCE; type: 'escape' }
  | { source: typeof PREVIEW_SOURCE; type: 'hover'; id: string | null }
  | { source: typeof PREVIEW_SOURCE; type: 'error'; id: string; message: string };

/** The entry an entry page is showing. */
export interface PreviewEntry {
  /** The entry's definition id in bbux. */
  definition: string;
  id: string;
  title: string;
  path: string;
}

/** A site-wide region as the editor receives it. */
export interface PreviewRegion {
  name: string;
  label: string;
  registry: SerializedBlockDefinition[];
  defaultBlocks: Block[];
}

/**
 * Where a dragged/inserted block will land: just above block `beforeId`, or
 * after the last block of `region` (the page when absent) when `beforeId` is
 * null. `label` is the tag on the line (e.g. "Drop above Services").
 */
export interface DropIndicator {
  beforeId: string | null;
  label: string;
  region?: string;
}

export interface PreviewTheme {
  color: string;
  foreground: string;
}

/** editor → preview. */
export type EditorMessage =
  | {
      source: typeof EDITOR_SOURCE;
      type: 'render';
      /** The page's draft. Absent → the page keeps its own (not editable) content. */
      blocks?: Block[];
      selectedId?: string | null;
      hoverId?: string | null;
      /** Present only while a block is being dragged or inserted. */
      dropIndicator?: DropIndicator;
      theme?: PreviewTheme;
      /** Draft blocks per region name, rendered selectable inside each
       *  `<BbuxRegion>`. A region left out shows its published content. */
      regions?: Record<string, Block[]>;
      /** Draft collection bindings of template pages by path (null: unbound),
       *  so a binding changed in the editor routes entry pages before it's published. */
      collections?: Record<string, CollectionBinding | null>;
    }
  | { source: typeof EDITOR_SOURCE; type: 'scrollTo'; id: string };

/**
 * True when this page is the editor's preview: `?bbux-preview=1` in the URL and
 * running inside a frame. (Messages are further checked to come from this
 * page's own origin.) Always false on the server.
 */
export function isPreviewMode(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    if (window.parent === window) return false;
    return new URLSearchParams(window.location.search).get(PREVIEW_PARAM) === '1';
  } catch {
    return false;
  }
}

/** Post a message to the editor (the parent frame, same origin only). */
export function postToEditor(message: PreviewMessage): void {
  try {
    window.parent.postMessage(message, window.location.origin);
  } catch {
    // A detached/cross-origin parent: nothing to tell.
  }
}

/**
 * Parse a `message` event into an EditorMessage, or null when it is not one
 * this preview should act on (another origin, another source, a bad shape).
 */
export function readEditorMessage(event: MessageEvent): EditorMessage | null {
  if (event.origin !== window.location.origin) return null;
  const data = event.data as Record<string, unknown> | null;
  if (!data || typeof data !== 'object' || data.source !== EDITOR_SOURCE) return null;
  if (data.type === 'render') {
    if (data.blocks !== undefined && !Array.isArray(data.blocks)) return null;
    const msg: EditorMessage = {
      source: EDITOR_SOURCE,
      type: 'render',
      selectedId: typeof data.selectedId === 'string' ? data.selectedId : null,
      hoverId: typeof data.hoverId === 'string' ? data.hoverId : null,
    };
    if (Array.isArray(data.blocks)) msg.blocks = data.blocks.filter(isBlock);
    // A malformed indicator is ignored (no line), not a reason to drop the render.
    if (isDropIndicator(data.dropIndicator)) {
      const { beforeId, label, region } = data.dropIndicator;
      msg.dropIndicator = { beforeId, label };
      if (typeof region === 'string' && REGION_NAME.test(region)) msg.dropIndicator.region = region;
    }
    const regions = readRegionDrafts(data.regions);
    if (regions) msg.regions = regions;
    const collections = readCollectionDrafts(data.collections);
    if (collections) msg.collections = collections;
    if (isPreviewTheme(data.theme)) {
      msg.theme = { color: data.theme.color.trim(), foreground: data.theme.foreground.trim() };
    }
    return msg;
  }
  if (data.type === 'scrollTo' && typeof data.id === 'string') {
    return { source: EDITOR_SOURCE, type: 'scrollTo', id: data.id };
  }
  return null;
}

const REGION_NAME = /^[a-z][a-z0-9-]{0,39}$/;
const TEMPLATE_PATH = /^\/[a-z0-9:/-]{1,200}$/;

function readCollectionDrafts(value: unknown): Record<string, CollectionBinding | null> | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const out: Record<string, CollectionBinding | null> = {};
  for (const [path, binding] of Object.entries(value as Record<string, unknown>)) {
    if (!TEMPLATE_PATH.test(path) || !path.includes('/:')) continue;
    out[path] = binding === null ? null : collectionBinding(binding);
  }
  return out;
}

function readRegionDrafts(value: unknown): Record<string, Block[]> | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const out: Record<string, Block[]> = {};
  for (const [name, blocks] of Object.entries(value as Record<string, unknown>)) {
    if (REGION_NAME.test(name) && Array.isArray(blocks)) out[name] = blocks.filter(isBlock);
  }
  return out;
}

function isDropIndicator(value: unknown): value is DropIndicator {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const d = value as Record<string, unknown>;
  return (d.beforeId === null || typeof d.beforeId === 'string') && typeof d.label === 'string';
}

const CSS_COLOR = /^(#[0-9a-f]{3,8}|(rgb|rgba|hsl|hsla|oklch|oklab|lab|lch|color)\([0-9a-z\s.,%/+-]*\))$/i;

function isPreviewTheme(value: unknown): value is PreviewTheme {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const t = value as Record<string, unknown>;
  return (
    typeof t.color === 'string' &&
    typeof t.foreground === 'string' &&
    CSS_COLOR.test(t.color.trim()) &&
    CSS_COLOR.test(t.foreground.trim())
  );
}

function isBlock(value: unknown): value is Block {
  if (!value || typeof value !== 'object') return false;
  const b = value as Record<string, unknown>;
  return (
    typeof b.id === 'string' &&
    typeof b.type === 'string' &&
    (b.props === undefined || (typeof b.props === 'object' && b.props !== null && !Array.isArray(b.props)))
  );
}

/**
 * The registry as the editor needs it: `{ type, label, description, fields,
 * defaults }` per block, in registry order, as plain JSON. Functions, symbols,
 * `undefined`, React elements and cycles can't cross postMessage meaningfully,
 * so they are stripped (with one console warning naming each path).
 */
export function serializeRegistry(registry: BlockRegistry): SerializedBlockDefinition[] {
  const stripped: string[] = [];
  const out = registry.list().map((def) => {
    const entry: SerializedBlockDefinition = {
      type: def.type,
      label: def.label,
      fields: toJson(def.fields, `${def.type}.fields`, stripped, new WeakSet()) as Record<
        string,
        FieldDef
      >,
      defaults: (toJson(def.defaults, `${def.type}.defaults`, stripped, new WeakSet()) ??
        {}) as Record<string, unknown>,
    };
    if (def.description !== undefined) entry.description = def.description;
    return entry;
  });
  if (stripped.length > 0) {
    console.warn(
      `@bbux/site: not JSON-serialisable, left out of the editor registry: ${stripped.join(', ')}`,
    );
  }
  return out;
}

/**
 * Blocks as plain JSON for the `ready` message (the same stripping as
 * `serializeRegistry`, with one console warning naming each stripped path).
 * Blocks that come out without a string id/type are dropped.
 */
export function serializeBlocks(blocks: readonly Block[]): Block[] {
  const stripped: string[] = [];
  const out = (toJson(blocks, 'defaultBlocks', stripped, new WeakSet()) as unknown[]).filter(isBlock);
  if (stripped.length > 0) {
    console.warn(
      `@bbux/site: not JSON-serialisable, left out of the default blocks: ${stripped.join(', ')}`,
    );
  }
  return out;
}

const STRIP = Symbol('strip');

function toJson(value: unknown, path: string, stripped: string[], seen: WeakSet<object>): unknown {
  const v = clean(value, path, stripped, seen);
  return v === STRIP ? undefined : v;
}

function clean(value: unknown, path: string, stripped: string[], seen: WeakSet<object>): unknown {
  if (value === null) return null;
  switch (typeof value) {
    case 'string':
    case 'boolean':
      return value;
    case 'number':
      if (Number.isFinite(value)) return value;
      stripped.push(path);
      return STRIP;
    case 'undefined':
      return STRIP; // JSON drops it anyway; not worth a warning
    case 'function':
    case 'symbol':
    case 'bigint':
      stripped.push(path);
      return STRIP;
  }
  const obj = value as object;
  if (seen.has(obj) || '$$typeof' in obj) {
    stripped.push(path);
    return STRIP;
  }
  seen.add(obj);
  try {
    if (Array.isArray(obj)) {
      const arr: unknown[] = [];
      obj.forEach((item, i) => {
        const c = clean(item, `${path}[${i}]`, stripped, seen);
        arr.push(c === STRIP ? null : c);
      });
      return arr;
    }
    const proto = Object.getPrototypeOf(obj);
    if (proto !== Object.prototype && proto !== null) {
      stripped.push(path);
      return STRIP;
    }
    const out: Record<string, unknown> = {};
    for (const [k, item] of Object.entries(obj)) {
      const c = clean(item, `${path}.${k}`, stripped, seen);
      if (c !== STRIP) out[k] = c;
    }
    return out;
  } finally {
    seen.delete(obj);
  }
}
