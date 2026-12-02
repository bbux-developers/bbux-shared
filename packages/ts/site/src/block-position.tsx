import { createContext, useContext, type ReactNode } from 'react';
import type { BlockRegistry } from './registry';
import type { Block } from './types';

/** A neighbouring block, as `useBlockPosition` reports it. */
export interface BlockNeighbour {
  type: string;
  id: string;
}

/** Where a block sits among the page's visible blocks. */
export interface BlockPosition {
  /** 0-based among visible blocks; -1 outside a page. */
  index: number;
  /** Number of visible blocks on the page; 0 outside a page. */
  count: number;
  prev?: BlockNeighbour;
  next?: BlockNeighbour;
}

const OUTSIDE: BlockPosition = Object.freeze({ index: -1, count: 0 });

const BlockPositionContext = createContext<BlockPosition>(OUTSIDE);

/**
 * Provide a position by hand, for a block rendered outside `renderBlocks` /
 * `<BbuxPage>`. Prefer rendering such blocks with `renderBlocks`, which
 * provides positions for you.
 */
export function BlockPositionProvider({ value, children }: { value: BlockPosition; children?: ReactNode }) {
  return <BlockPositionContext.Provider value={value}>{children}</BlockPositionContext.Provider>;
}

/**
 * The current block's place on the page: `index`/`count` among visible blocks
 * and its visible neighbours (`prev`/`next`). Hidden blocks and types the
 * registry doesn't know are skipped, so the blocks either side of one see each
 * other. Outside a page it returns `{ index: -1, count: 0 }` (never throws).
 */
export function useBlockPosition(): BlockPosition {
  return useContext(BlockPositionContext);
}

/**
 * Each block's position, aligned with `blocks` (undefined for a block that
 * isn't visible: hidden, or a type the registry doesn't have).
 */
export function blockPositions(
  blocks: readonly Block[],
  registry: BlockRegistry,
): (BlockPosition | undefined)[] {
  const visible = blocks.flatMap((b, i) => (!b.hidden && registry.has(b.type) ? [i] : []));
  const out: (BlockPosition | undefined)[] = new Array(blocks.length).fill(undefined);
  const neighbour = (i: number | undefined) =>
    i === undefined ? undefined : { type: blocks[i].type, id: blocks[i].id };
  visible.forEach((at, index) => {
    const prev = neighbour(visible[index - 1]);
    const next = neighbour(visible[index + 1]);
    out[at] = { index, count: visible.length, ...(prev && { prev }), ...(next && { next }) };
  });
  return out;
}
