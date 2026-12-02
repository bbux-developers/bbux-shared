import type { AnyBlockDefinition, BlockDefinition, FieldsFor } from './types';
import type { ComponentType } from 'react';

/** Block type names, as the bbux API validates them. */
export const BLOCK_TYPE_PATTERN = /^[A-Z][A-Za-z0-9]{0,63}$/;

/**
 * Declare a block: its component, the editable fields of its props and the
 * defaults (today's content). `P` is inferred from the component's props;
 * `defaults` must match them and `fields` must name a matching field kind for
 * every prop (text-like for strings, number, toggle, link, image, list).
 */
export function defineBlock<P extends object>(def: {
  type: string;
  label: string;
  description?: string;
  fields: NoInfer<FieldsFor<P>>;
  defaults: NoInfer<P>;
  component: ComponentType<P>;
}): BlockDefinition<P> {
  return def;
}

export interface BlockRegistry {
  /** The block for a stored `type`, or undefined when the site no longer has it. */
  get(type: string): AnyBlockDefinition | undefined;
  has(type: string): boolean;
  /** Every block, in the order given to `createRegistry` (the picker's order). */
  list(): readonly AnyBlockDefinition[];
}

/**
 * Index blocks by type. Throws on an invalid or duplicate type name, so a
 * mistake fails the site's build/tests rather than silently shadowing a block.
 */
export function createRegistry(blocks: readonly AnyBlockDefinition[]): BlockRegistry {
  const byType = new Map<string, AnyBlockDefinition>();
  for (const block of blocks) {
    if (!BLOCK_TYPE_PATTERN.test(block.type)) {
      throw new Error(
        `@bbux/site: invalid block type "${block.type}" (must match ${BLOCK_TYPE_PATTERN})`,
      );
    }
    if (byType.has(block.type)) {
      throw new Error(`@bbux/site: duplicate block type "${block.type}"`);
    }
    byType.set(block.type, block);
  }
  const ordered = Object.freeze([...blocks]);
  return {
    get: (type) => byType.get(type),
    has: (type) => byType.has(type),
    list: () => ordered,
  };
}
