import type { Block } from '../types';

export interface RegionPreview {
  target: string | null;
  blocks: Block[] | null;
}

const EMPTY: RegionPreview = { target: null, blocks: null };
let snapshot: RegionPreview = EMPTY;
const listeners = new Set<() => void>();

export function setRegionPreview(target: string | null, blocks: Block[] | null): void {
  const next = target ? { target, blocks } : EMPTY;
  if (next.target === snapshot.target && next.blocks === snapshot.blocks) return;
  snapshot = next;
  for (const l of listeners) l();
}

export function getRegionPreview(): RegionPreview {
  return snapshot;
}

export function subscribeRegionPreview(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}
