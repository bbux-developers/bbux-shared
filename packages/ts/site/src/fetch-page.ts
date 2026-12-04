import type { Block, PageData, RegionData } from './types';

export interface FetchPageOptions {
  /** Origin to read from; defaults to same-origin (the site's `/_bbux/*` proxy). */
  baseUrl?: string;
  signal?: AbortSignal;
}

/**
 * Read a published page: `GET {baseUrl}/_bbux/page?path=…`. Resolves `null`
 * when there is no published page (404) or the read fails for any reason —
 * the caller then keeps its hardcoded page. Never throws.
 */
export async function fetchPage(
  path: string,
  { baseUrl, signal }: FetchPageOptions = {},
): Promise<PageData | null> {
  const url = `${baseUrl ?? ''}/_bbux/page?path=${encodeURIComponent(path)}`;
  try {
    const res = await fetch(url, { signal, headers: { Accept: 'application/json' } });
    if (res.status === 404) return null;
    if (!res.ok) {
      console.warn(`@bbux/site: GET ${url} failed with ${res.status}`);
      return null;
    }
    const body: unknown = await res.json();
    const page = toPageData(body, path);
    if (!page) console.warn(`@bbux/site: GET ${url} returned an unexpected shape`);
    return page;
  } catch (err) {
    if (signal?.aborted) return null;
    console.warn(`@bbux/site: GET ${url} failed`, err);
    return null;
  }
}

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

function toBlock(v: unknown): Block | null {
  if (!isRecord(v) || typeof v.id !== 'string' || typeof v.type !== 'string') return null;
  return {
    id: v.id,
    type: v.type,
    props: isRecord(v.props) ? v.props : {},
    ...(v.hidden === true ? { hidden: true } : {}),
  };
}

function toPageData(body: unknown, path: string): PageData | null {
  if (!isRecord(body) || !Array.isArray(body.blocks)) return null;
  const blocks: Block[] = [];
  for (const raw of body.blocks) {
    const block = toBlock(raw);
    if (block) blocks.push(block);
  }
  return {
    path: typeof body.path === 'string' ? body.path : path,
    title: typeof body.title === 'string' ? body.title : '',
    description: typeof body.description === 'string' ? body.description : '',
    blocks,
    publishedAt: typeof body.publishedAt === 'string' ? body.publishedAt : null,
  };
}

/**
 * Read a site-wide region's published blocks: `GET {baseUrl}/_bbux/region?name=…`.
 * Resolves `null` when bbux has none (404) or the read fails. Never throws.
 */
export async function fetchRegion(
  name: string,
  { baseUrl, signal }: FetchPageOptions = {},
): Promise<RegionData | null> {
  const url = `${baseUrl ?? ''}/_bbux/region?name=${encodeURIComponent(name)}`;
  try {
    const res = await fetch(url, { signal, headers: { Accept: 'application/json' } });
    if (res.status === 404) return null;
    if (!res.ok) {
      console.warn(`@bbux/site: GET ${url} failed with ${res.status}`);
      return null;
    }
    const body: unknown = await res.json();
    if (!isRecord(body) || !Array.isArray(body.blocks)) {
      console.warn(`@bbux/site: GET ${url} returned an unexpected shape`);
      return null;
    }
    const blocks: Block[] = [];
    for (const raw of body.blocks) {
      const block = toBlock(raw);
      if (block) blocks.push(block);
    }
    return {
      name: typeof body.name === 'string' ? body.name : name,
      blocks,
      publishedAt: typeof body.publishedAt === 'string' ? body.publishedAt : null,
    };
  } catch (err) {
    if (signal?.aborted) return null;
    console.warn(`@bbux/site: GET ${url} failed`, err);
    return null;
  }
}
