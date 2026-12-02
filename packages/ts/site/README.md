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
- Types: `Block`, `PageData`, `FieldDef` (and each field kind), `LinkValue`,
  `ImageValue`, `BlockDefinition`.

Tests: `make test-ts PKG=site`; types (incl. `*.types.test.ts`):
`make typecheck-ts PKG=site`.
