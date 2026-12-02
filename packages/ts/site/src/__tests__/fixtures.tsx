import { createRegistry, defineBlock } from '../registry';
import type { LinkValue } from '../types';

export const Hero = defineBlock({
  type: 'Hero',
  label: 'Hero',
  fields: {
    heading: { kind: 'text', label: 'Heading', required: true, maxLength: 80 },
    cta: { kind: 'link', label: 'Button' },
  },
  defaults: { heading: 'Default heading', cta: { label: 'Go', href: '/go' } },
  component: ({ heading, cta }: { heading: string; cta: LinkValue }) => (
    <section data-testid="hero">
      <h1>{heading}</h1>
      <a href={cta.href}>{cta.label}</a>
    </section>
  ),
});

export const Cards = defineBlock({
  type: 'Cards',
  label: 'Cards',
  fields: {
    items: {
      kind: 'list',
      label: 'Cards',
      itemLabel: 'Card',
      itemFields: { title: { kind: 'text', label: 'Title' } },
    },
  },
  defaults: { items: [{ title: 'Default card' }] },
  component: ({ items }: { items: { title: string }[] }) => (
    <ul data-testid="cards">
      {items.map((it) => (
        <li key={it.title}>{it.title}</li>
      ))}
    </ul>
  ),
});

export const registry = createRegistry([Hero, Cards]);
