import type { Block } from '../types';

export type RegionDrafts = Readonly<Record<string, Block[]>>;

const EMPTY: RegionDrafts = {};
let snapshot: RegionDrafts = EMPTY;
const listeners = new Set<() => void>();

export function setRegionDrafts(drafts: RegionDrafts | null): void {
  const next = drafts ?? EMPTY;
  if (next === snapshot) return;
  snapshot = next;
  for (const l of listeners) l();
}

export function getRegionDrafts(): RegionDrafts {
  return snapshot;
}

export function subscribeRegionDrafts(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}
