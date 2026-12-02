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
- `<BbuxPage path registry fallback loading? initialData? baseUrl? />` — shows
  `fallback` while reading (or `loading`, if given), then each non-hidden block's
  component with `{...defaults, ...props}`; unknown types are skipped with a
  console warning; no page / a failed read keeps `fallback`.
- `renderBlocks(blocks, registry)` — the same rendering, for previews/prerender.
- `isPreviewMode()`, `serializeRegistry(registry)`, `useBbuxPreview(path,
  registry, { color? })` and the `PreviewMessage` / `EditorMessage` /
  `SerializedBlockDefinition` types — see "Editor preview mode".
- Types: `Block`, `PageData`, `FieldDef` (and each field kind), `LinkValue`,
  `ImageValue`, `BlockDefinition`.

## Editor preview mode

Nothing to configure: a site that renders its pages through `<BbuxPage>` is
editable in bbux's site editor as soon as it runs `@bbux/site` ≥ 0.1.0.

The editor (served by bbux at `/_bbux/edit/` on the site's own host) loads the
page in an iframe at `/<path>?bbux-preview=1`. `isPreviewMode()` is true only
with that param **and** inside a frame; `<BbuxPage>` then:

- **doesn't fetch**; it posts `ready` `{ path, registry }` to the parent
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
