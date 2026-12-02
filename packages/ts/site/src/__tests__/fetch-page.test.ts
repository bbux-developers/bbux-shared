import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fetchPage } from '../fetch-page';

const page = {
  path: '/services',
  title: 'Services',
  description: 'What we do',
  blocks: [{ id: 'b1', type: 'Hero', props: { heading: 'Hi' } }],
  publishedAt: '2026-12-02T00:00:00Z',
};

function respond(status: number, body: unknown) {
  return vi.fn().mockResolvedValue(
    new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } }),
  );
}

describe('fetchPage', () => {
  let warn: ReturnType<typeof vi.spyOn>;
  beforeEach(() => {
    warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    warn.mockRestore();
  });

  it('GETs /_bbux/page with the path encoded and returns the page', async () => {
    const fetchMock = respond(200, page);
    vi.stubGlobal('fetch', fetchMock);
    await expect(fetchPage('/services')).resolves.toEqual(page);
    expect(fetchMock.mock.calls[0][0]).toBe('/_bbux/page?path=%2Fservices');
  });

  it('prefixes baseUrl', async () => {
    const fetchMock = respond(200, page);
    vi.stubGlobal('fetch', fetchMock);
    await fetchPage('/', { baseUrl: 'https://psp.example' });
    expect(fetchMock.mock.calls[0][0]).toBe('https://psp.example/_bbux/page?path=%2F');
  });

  it('returns null on 404 without warning', async () => {
    vi.stubGlobal('fetch', respond(404, { error: 'not found' }));
    await expect(fetchPage('/x')).resolves.toBeNull();
    expect(warn).not.toHaveBeenCalled();
  });

  it('returns null and warns on other HTTP failures', async () => {
    vi.stubGlobal('fetch', respond(500, { error: 'boom' }));
    await expect(fetchPage('/x')).resolves.toBeNull();
    expect(warn).toHaveBeenCalled();
  });

  it('returns null and warns on a network error', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('Failed to fetch')));
    await expect(fetchPage('/x')).resolves.toBeNull();
    expect(warn).toHaveBeenCalled();
  });

  it('returns null and warns on an unexpected body', async () => {
    vi.stubGlobal('fetch', respond(200, { nope: true }));
    await expect(fetchPage('/x')).resolves.toBeNull();
    expect(warn).toHaveBeenCalled();
  });

  it('returns null quietly when aborted', async () => {
    const controller = new AbortController();
    controller.abort();
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new DOMException('aborted', 'AbortError')));
    await expect(fetchPage('/x', { signal: controller.signal })).resolves.toBeNull();
    expect(warn).not.toHaveBeenCalled();
  });
});
