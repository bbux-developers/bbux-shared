# @bbux/site

Blocks for sites edited in bbux's site editor (bbux `cms-design/27`). A site
declares its blocks with `defineBlock`, collects them in a registry, and wraps a
route in `<BbuxPage>`: visitors see the page's published blocks from bbux, or
the site's hardcoded page when bbux has none (or the read fails).

```jsonc
// package.json (raw TS source, compiled by the site's Vite; peer: react 19)
"@bbux/site": "github:bbux-developers/bbux-shared#path:packages/ts/site"
```

```tsx
import { BbuxPage, createRegistry, defineBlock, type LinkValue } from '@bbux/site';

function Hero({ heading, cta }: { heading: string; cta: LinkValue }) {
  return <section><h1>{heading}</h1><a href={cta.href}>{cta.label}</a></section>;
}
function Steps({ items }: { items: { title: string }[] }) {
  return <ol>{items.map((s) => <li key={s.title}>{s.title}</li>)}</ol>;
}

export const registry = createRegistry([
  defineBlock({
    type: 'Hero', label: 'Hero', component: Hero,
    fields: { heading: { kind: 'text', label: 'Heading', maxLength: 80 }, cta: { kind: 'link', label: 'Button' } },
    defaults: { heading: 'Welcome', cta: { label: 'Book now', href: '/book' } },
  }),
  defineBlock({
    type: 'Steps', label: 'Steps', component: Steps,
    fields: { items: { kind: 'list', label: 'Steps', itemLabel: 'Step', itemFields: { title: { kind: 'text', label: 'Title' } } } },
    defaults: { items: [{ title: 'Call us' }] },
  }),
]);

// In the router:
<Route path="/" element={<BbuxPage path="/" registry={registry} fallback={<HomePage />} />} />
```

## API

- `defineBlock({ type, label, description?, fields, defaults, component })` —
  props `P` are inferred from `component`; `defaults` must match `P`, and
  `fields` needs one field per prop whose kind fits the prop's type (strings:
  `text` / `longText` / `choice` / `phone` / `email`; `number`; `toggle`;
  `link` (`LinkValue`); `image` (`ImageValue`); arrays: `list` with `itemFields`).
- `createRegistry(blocks)` → `{ get(type), has(type), list() }`; throws on a
  duplicate or invalid type (`^[A-Z][A-Za-z0-9]{0,63}$`).
- `fetchPage(path, { baseUrl?, signal? })` → `GET /_bbux/page?path=…`;
  resolves `PageData | null` (404 or any failure → `null`), never throws.
- `<BbuxPage path registry fallback? defaultBlocks? loading? initialData? baseUrl? />` — shows
  `fallback` while reading (or `loading`, if given), then each non-hidden block's
  component with `{...defaults, ...props}`; unknown types are skipped with a
  console warning; no page / a failed read keeps `fallback`. `defaultBlocks` is
  the page's hardcoded block list: rendered as the fallback when `fallback` is
  unset, and sent to the editor so the page can be made editable from it.
- `<BbuxCatchAll path registry notFound layout? loading? initialData? baseUrl? />` —
  the site's **last** route: renders the page bbux has published at `path`
  (pages created in the editor at new addresses) through
  `layout(content, { path, title, description } | null)`, or `notFound` when
  bbux has none. In the editor's preview it renders the draft and reports
  `catchAll: true` in `ready`.
- `configureSite({ pages: [{ path, title }], catchAll? })` — call once (e.g. in
  `main.tsx`) to list the site's pages in the editor's page switcher;
  `catchAll: true` says the router ends with `<BbuxCatchAll>`, which enables the
  editor's "New page" from any page. `getSitePages()` / `getSiteCatchAll()` read
  it back. `regions: { header: { label?, registry, defaultBlocks }, … }` declares
  site-wide regions (names: lowercase letters, digits and dashes, starting with
  a letter); `getSiteRegions()` / `getSiteRegion(name)` read them back.
- `<BbuxRegion name loading? initialData? baseUrl? />` — a site-wide region
  (header, footer) declared in `configureSite({ regions })`: renders its
  published blocks (`GET /_bbux/region?name=…`, `fetchRegion(name)`), else its
  `defaultBlocks`. bbux stores it as the reserved page path `@<name>`, so it is
  drafted, published and discarded like a page. Render it outside `<BbuxPage>`
  (e.g. in the site's layout); give it a registry of its own so its blocks are
  not offered on pages.
- `<BbuxEntryPage route value registry notFound defaultBlocks? loading?
  layout? />` — one entry's page from its template page; `<BbuxCatchAll>`
  renders it for you. See "Collections".
- `renderBlocks(blocks, registry, entry?)` — the same rendering, for previews/prerender
  and the site's hardcoded fallback.
- `eventsListBlock`, `defineEventsListBlock({ type?, label?, defaults?,
  component?, baseUrl?, locale? })`, `useEvents`, `useEventItems`,
  `eventWhen` — see "Events list".
- `useBlockPosition()`, `<BlockPositionProvider value>` and the `BlockPosition`
  / `BlockNeighbour` types — see "Block position".
- `isPreviewMode()`, `serializeRegistry(registry)`, `serializeBlocks(blocks)`,
  `useBbuxPreview(path, registry, { color?, defaultBlocks?, catchAll? })` and the `PreviewMessage` / `EditorMessage` /
  `PreviewTheme` / `SerializedBlockDefinition` types — see "Editor preview mode".
- Types: `Block`, `PageData`, `RegionData`, `FieldDef` (and each field kind), `LinkValue`,
  `ImageValue`, `BlockDefinition`.

## Collections

Nothing in the site's code names a bbux definition. Which definition a block
or page reads is **data in bbux**, chosen in the editor (bbux cms-design/29):

- a block's `collection` field value (`CollectionSource`) carries a
  `CollectionBinding`: `{ definition, fields?, orderBy? }` plus which entries
  to show;
- a **template page** (a bbux page whose path has one `:param`, e.g.
  `/projects/:slug`) carries a `collection` binding; each published entry of
  that definition then has a page at the path with the param filled in.

`fields` maps the roles the site reads — `title`, `slug`, `image`, `gallery`,
`body` (and a route's `:param`) — to the definition's property names where
they differ (`{ image: 'hero' }`). Unmapped roles read the property of the
same name, so a differently named definition works by changing the mapping in
the editor, never the code.

### Entry pages

End the router with `<BbuxCatchAll>`: when the path matches a bound template
page it renders `<BbuxEntryPage>` (the template's published blocks with the
entry's values), and `layout` gets `{ path, title, description, image, entry }`
from the entry's `title`, `body` and `image` roles.

```tsx
const template: Block[] = [
  { id: 'intro', type: 'Banner', props: { title: bindEntry('title'), points: bindEntry('facts') } },
  { id: 'image', type: 'FullImage', props: { image: bindEntry('image') } },
];
```

- `useCollectionRoutes()` → `{ routes, loaded }` reads the template pages from
  `GET /_bbux/pages` once per page load (a prerender may inline the response
  as `<script type="application/json" id="bbux-pages">`, `PRERENDERED_PAGES_ID`).
  `matchCollectionRoute(routes, path)`, `routeForDefinition(routes, id)` and
  `entryPath(route, entry)` are the pure helpers.
- Entries are read keylessly (published only) from
  `GET /_bbux/entries?definition=<id>[&orderBy=<field>&direction=ASC|DESC]` →
  `{ definition, entries: [{ id, …every field }] }`. `useEntries(binding)`
  shares one read per binding per page load; a prerender may inline the
  response as `<script type="application/json" id="bbux-entries-<id>[-<field>-<asc|desc>]">`
  (`prerenderedEntriesId(binding)`), shown first and then refreshed.
- `bindEntry(field)` (`{ $entry: field }`) binds a block prop to the entry's
  field; the first segment may be a role (`image`), read through the
  template's field map. It is coerced by the prop's kind: an `image` takes a
  media `{ id }` as `{ src: '/_bbux/media/<id>', alt }` (the media's alt text,
  else the entry's title), a `list` maps its items (a list of media fills each
  item's `image` field), text kinds become strings. Without an entry, or when
  the field is empty, the prop falls back to the block's default. `useEntry()`
  gives a block the current `{ binding, entry, route }`.
- A link to an entry is `{ label, href, entry: { definition, id } }`;
  `useLinkHref(link)` resolves it to the entry's current page, so a renamed
  slug keeps working (falls back to `href`).
- In preview, an entry page's `ready` carries `path` = the template's pattern
  and `entry` (`{ definition, id, title, path }`). The editor's `render` may
  carry `collections` (draft bindings by template path), so an unpublished
  binding already routes in the preview.

### Blocks that show a collection

A block that lists entries (a grid, a slider) never takes hand-typed items: it
has one `collection` field. `requires` lists the roles it needs; the editor
greys out definitions that can't fill them.

```tsx
function CollectionGrid({ items }: { items: CollectionSource }) {
  const { items: shown } = useCollectionItems(items);
  return <Grid tiles={shown.map((i) => ({ title: i.title, href: i.href, image: i.image }))} />;
}

defineBlock({
  type: 'CollectionGrid',
  label: 'Collection grid',
  fields: { items: { kind: 'collection', label: 'Entries', requires: ['title', 'slug', 'image'], maxLimit: 24 } },
  defaults: { items: { mode: 'all' } },
  component: CollectionGrid,
});
```

- `useCollectionItems(source)` → `{ items, loading, binding }`; each item has
  `id, title, href` (its page, when a template is bound to the definition),
  `image, gallery, body, link, entry`. Without a `definition` it shows nothing.
- `{ mode: 'all', limit? }` shows every published entry in the binding's order
  (the first `limit`); `{ mode: 'pick', ids }` shows those entries in that
  order, skipping any no longer published. `pick: false` on the field hides
  the choice; `maxLimit` offers "Show at most". `selectEntries(entries,
  source)` is the pure version.

### Events list

A ready-made block that lists the account's published events. Register it
like any block; pass `component` to render the items in the site's own style
(the default view is unstyled markup with `bbux-events*` class names).

```tsx
import { createRegistry, defineEventsListBlock, eventsListBlock } from '@bbux/site';

const registry = createRegistry([...siteBlocks, eventsListBlock]);
const WhatsOn = defineEventsListBlock({
  type: 'WhatsOn',
  defaults: { heading: "What's on", count: 3 },
  component: ({ heading, events }) => <Cards title={heading} cards={events} />,
});
```

- Fields: `heading`, `count` (how many, 1–50), `includePast` (upcoming first,
  then the most recent past ones), `tag` (a tag's name; empty = every event)
  and `showCalendarLink` ("Add to calendar", never on past events).
- Reads `GET /_bbux/events?limit=<n>[&past=true][&tag=<name>]` →
  `{ events: [{ id, definition, title, startsAt, endsAt?, allDay, timeZone?,
  where?, onlineUrl?, summary?, tags, past, calendar }] }`: published events
  the domain may read, upcoming by start time. `useEvents(query)` shares one
  read per query per page load; a prerender may inline it as
  `<script type="application/json" id="bbux-events-<query>">`
  (`prerenderedEventsId(query)`).
- `useEventItems(query, { baseUrl?, locale? })` adds `href` (the event's page
  when a template page is bound to its definition, else `''`), `when` (formatted
  in the event's own time zone; all-day events without a time) and
  `calendarHref` (`/_bbux/events/<id>.ics`). `useEntryPaths(refs)` is the
  general version: entry `{ definition, id }` refs → their page paths, keyed
  by `entryPathKey(ref)`.

## Block position

A block can read where it sits on the page, e.g. to draw a decorative connector
into whatever block follows it:

```tsx
import { useBlockPosition } from '@bbux/site';

function Steps({ items }: { items: { title: string }[] }) {
  const { next } = useBlockPosition();
  return (
    <section>
      <ol>{items.map((s) => <li key={s.title}>{s.title}</li>)}</ol>
      {/* The pipe joins only blocks that accept one; it follows reorders/hides. */}
      {next && next.type !== 'Footer' ? <div className="pipe" aria-hidden /> : null}
    </section>
  );
}
```

`useBlockPosition()` → `{ index, count, prev?: { type, id }, next?: { type, id } }`.
It's provided for every block that `renderBlocks` / `<BbuxPage>` render, for
visitors and in the editor's preview. Positions count **visible blocks only**:
hidden blocks (and types the registry doesn't have) are skipped, so the blocks
either side of a hidden one see each other as `prev` / `next`; in preview mode a
hidden block still shows as the striped placeholder but is nobody's neighbour.
After the editor reorders blocks, every block re-renders with its new position.

Outside a page it never throws: it returns `{ index: -1, count: 0 }`.

**Fallback pages.** For positions on the site's hardcoded page too, give the
page its default block list; it renders through the same path (recommended),
and lets the editor's "Make editable" import the page:

```tsx
const homeBlocks: Block[] = [
  { id: 'hero', type: 'Hero', props: {} },   // props {} → the block's defaults
  { id: 'steps', type: 'Steps', props: {} },
];
<BbuxPage path="/" registry={registry} defaultBlocks={homeBlocks} />
```

If a block must be rendered by hand, wrap it in
`<BlockPositionProvider value={{ index, count, prev?, next? }}>`.

## Editor preview mode

Nothing to configure: a site that renders its pages through `<BbuxPage>` is
editable in bbux's site editor as soon as it runs `@bbux/site` ≥ 0.1.0.

The editor (served by bbux at `/_bbux/edit/` on the site's own host) loads the
page in an iframe at `/<path>?bbux-preview=1`. `isPreviewMode()` is true only
with that param **and** inside a frame; `<BbuxPage>` then:

- **doesn't fetch**; it posts `ready` `{ path, registry, sitePages?, defaultBlocks?, catchAll? }` to the parent
  (`serializeRegistry`: each block's `type`, `label`, `description`, `fields`,
  `defaults` as plain JSON; functions and other non-JSON values are dropped
  with a console warning) and shows `loading ?? fallback` until the editor's
  first `render`;
- renders exactly the blocks each `render` `{ blocks, selectedId?, hoverId? }`
  carries (draft, unsaved edits included). Hidden blocks show as a striped
  placeholder with the block's label; a block that throws shows "<Label>
  couldn't be shown" (its own error boundary) and posts `error` `{ id, message }`;
  an unknown type shows a placeholder instead of being skipped;
- posts `select` `{ id }` on a click in a block (the click's default, e.g. a
  link's navigation, is prevented; links outside blocks don't navigate either)
  and `hover` `{ id | null }` as the mouse moves (only on change, ≤ 1 per 50 ms);
- draws the outlines itself: hover dashed, selected solid, each with a name tag,
  in `#2563eb` (override with `<BbuxPage previewColor="…">`); `scrollTo` `{ id }`
  smooth-scrolls the block into view.

Messages are `postMessage`d to `location.origin` only, and incoming ones are
ignored unless `event.origin === location.origin` and `source: "bbux-editor"`.
**Regions.** `ready` also carries `regions` `[{ name, label, registry,
defaultBlocks }]` when the site declares any. Each `<BbuxRegion>` wraps itself
in `<div data-bbux-region="name" style="display: contents">`. A `render` may
carry `regions: { header: Block[], … }`, the editor's draft of each region: they
render inside their `<BbuxRegion>` with block ids, so their blocks are selected,
hovered and outlined exactly like the page's (block ids are unique across the
page and its regions). A region without a draft shows its published content,
not selectable. `blocks` may be absent (the editor has no draft of the page): the
page keeps its own content. `dropIndicator.region` draws an end-of-list drop line
(`beforeId: null`) after that region's last block instead of the page's.

Outside preview mode none of this runs (no listeners, no overlay, E1
behaviour); during hydration the page renders as for visitors, then switches.

**Overlay approach (layout stays pixel-identical).** Each block is wrapped in a
`<div data-bbux-block-id style="display: contents">`, which generates no box, so
the block's elements lay out exactly as without it. The outlines live in one
`position: fixed; pointer-events: none` layer appended to `<body>` (outside the
site's tree, so no transformed or `overflow: hidden` ancestor clips it); a
block's box is the union of its children's rects, re-measured on scroll,
resize, image loads and body size changes. Caveat: the wrapper is still a DOM
node, so child-combinator / `:nth-child` selectors between a page container and
its blocks (`main > section`) see it in preview mode; style blocks by their own
classes.

Tests: `make test-ts PKG=site`; types (incl. `*.types.test.ts`):
`make typecheck-ts PKG=site`.
