// Type-level tests: checked by `tsc` (make typecheck-ts), excluded from vitest.
// Each @ts-expect-error must flag a real error or tsc fails.
import { defineBlock } from '../registry';
import type { CollectionSource, ImageValue, LinkValue } from '../types';

type Props = {
  heading: string;
  body?: string;
  count: number;
  dark: boolean;
  cta: LinkValue;
  image: ImageValue;
  steps: { title: string; done: boolean }[];
};
const Comp = (_: Props) => null;

const good = defineBlock({
  type: 'Everything',
  label: 'Everything',
  fields: {
    heading: { kind: 'text', label: 'Heading', maxLength: 60 },
    body: { kind: 'longText', label: 'Body' },
    count: { kind: 'number', label: 'Count', min: 0, max: 9 },
    dark: { kind: 'toggle', label: 'Dark' },
    cta: { kind: 'link', label: 'Button' },
    image: { kind: 'image', label: 'Image' },
    steps: {
      kind: 'list',
      label: 'Steps',
      itemFields: { title: { kind: 'text', label: 'Title' }, done: { kind: 'toggle', label: 'Done' } },
    },
  },
  defaults: {
    heading: 'h',
    count: 1,
    dark: false,
    cta: { label: 'Go', href: '/' },
    image: { src: '/a.png', alt: '' },
    steps: [],
  },
  component: Comp,
});
// P is inferred from the component.
good.defaults.count satisfies number;

// string props accept choice / phone / email too.
defineBlock({
  type: 'Contact',
  label: 'Contact',
  fields: {
    tone: { kind: 'choice', label: 'Tone', options: [{ value: 'a', label: 'A' }] },
    phone: { kind: 'phone', label: 'Phone' },
    email: { kind: 'email', label: 'Email' },
  },
  defaults: { tone: 'a' as 'a' | 'b', phone: '', email: '' },
  component: (_: { tone: 'a' | 'b'; phone: string; email: string }) => null,
});

defineBlock({
  type: 'Grid',
  label: 'Grid',
  fields: { projects: { kind: 'collection', label: 'Projects', requires: ['title', 'image'], maxLimit: 12 } },
  defaults: { projects: { mode: 'all' } },
  component: (_: { projects: CollectionSource }) => null,
});

defineBlock({
  type: 'HandTyped',
  label: 'HandTyped',
  fields: {
    // @ts-expect-error a collection prop can't be a hand-entered list
    projects: { kind: 'list', label: 'Projects', itemFields: {} },
  },
  defaults: { projects: { mode: 'all' } },
  component: (_: { projects: CollectionSource }) => null,
});

defineBlock({
  type: 'Missing',
  label: 'Missing',
  // @ts-expect-error every prop needs a field (`count` missing)
  fields: { heading: { kind: 'text', label: 'Heading' } },
  defaults: { heading: 'h', count: 1 },
  component: (_: { heading: string; count: number }) => null,
});

defineBlock({
  type: 'WrongKind',
  label: 'WrongKind',
  fields: {
    // @ts-expect-error a number prop can't use a text field
    count: { kind: 'text', label: 'Count' },
  },
  defaults: { count: 1 },
  component: (_: { count: number }) => null,
});

defineBlock({
  type: 'BadDefaults',
  label: 'BadDefaults',
  fields: { heading: { kind: 'text', label: 'Heading' } },
  // @ts-expect-error defaults must match the component's props
  defaults: { heading: 1 },
  component: (_: { heading: string }) => null,
});

defineBlock({
  type: 'BadItem',
  label: 'BadItem',
  fields: {
    steps: {
      kind: 'list',
      label: 'Steps',
      // @ts-expect-error list item fields follow the element type
      itemFields: { title: { kind: 'number', label: 'Title' } },
    },
  },
  defaults: { steps: [] as { title: string }[] },
  component: (_: { steps: { title: string }[] }) => null,
});
