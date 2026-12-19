import { render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { resetEntries } from '../entries-store';
import {
  defineEventsListBlock,
  eventWhen,
  eventsFromResponse,
  eventsListBlock,
  eventsQuery,
  resetEvents,
  type EventsListViewProps,
} from '../events';
import { createRegistry } from '../registry';
import { resetCollectionRoutes } from '../routes';

const EVENTS = '900';
const OTHER = '901';

const events = [
  {
    id: '31',
    definition: EVENTS,
    title: 'Market day',
    startsAt: '2026-12-20T23:00:00Z',
    endsAt: '2026-12-21T01:00:00Z',
    allDay: false,
    timeZone: 'Australia/Melbourne',
    where: 'Town hall',
    summary: 'Stalls and music',
    tags: ['Market'],
    past: false,
    calendar: '/_bbux/events/31.ics',
  },
  { id: '32', definition: OTHER, title: 'Quiz night', startsAt: '2027-01-05T09:00:00Z', allDay: false, tags: [], past: false },
  { id: '33', definition: EVENTS, title: 'Old fair', startsAt: '2026-11-01T00:00:00Z', allDay: true, tags: [], past: true },
];

const pages = {
  pages: [{ path: '/events/:slug', title: 'Event', collection: { definition: EVENTS, fields: { slug: 'handle' } } }],
};

const entries = [
  { id: '31', handle: 'market-day' },
  { id: '33', handle: 'old-fair' },
];

function backend(body: unknown = { events }) {
  const fetchMock = vi.fn(async (url: string) => {
    const [path, query = ''] = url.split('?');
    if (path === '/_bbux/events') return new Response(JSON.stringify(body));
    if (path === '/_bbux/pages') return new Response(JSON.stringify(pages));
    if (path === '/_bbux/entries' && new URLSearchParams(query).get('definition') === EVENTS)
      return new Response(JSON.stringify({ definition: EVENTS, entries }));
    return new Response('{"error":"not found"}', { status: 404 });
  });
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

const List = eventsListBlock.component;

describe('events list block', () => {
  let warn: ReturnType<typeof vi.spyOn>;
  beforeEach(() => {
    warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    resetEvents();
    resetEntries();
    resetCollectionRoutes();
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    warn.mockRestore();
  });

  it('builds the read from the block settings, clamping what bbux stores', () => {
    expect(eventsQuery({})).toBe('limit=10');
    expect(eventsQuery({ limit: 3, includePast: true, tag: '  Kids & family ' })).toBe(
      'limit=3&past=true&tag=Kids+%26+family',
    );
    expect(eventsQuery({ limit: 500 })).toBe('limit=50');
    expect(eventsQuery({ limit: 0, tag: 'x'.repeat(150) })).toBe(`limit=1&tag=${'x'.repeat(100)}`);
  });

  it('keeps only well-formed events and never trusts the server for the calendar link', () => {
    const parsed = eventsFromResponse({
      events: [...events, { id: 'x', title: 'Bad', startsAt: '' }, { id: '34', title: 'Evil', startsAt: '2027-01-01', calendar: 'javascript:alert(1)', definition: 'nope' }],
    });
    expect(parsed?.map((e) => e.id)).toEqual(['31', '32', '33', '34']);
    expect(parsed?.[3]).toMatchObject({ calendar: '/_bbux/events/34.ics', tags: [], past: false });
    expect(parsed?.[3]?.definition).toBeUndefined();
    expect(eventsFromResponse({ entries: [] })).toBeNull();
  });

  it("shows when in the event's own time zone, all-day events without a time", () => {
    expect(eventWhen({ startsAt: '2026-12-20T23:00:00Z', allDay: false, timeZone: 'Australia/Melbourne' }, 'en-AU')).toMatch(/21 Dec 2026.*10:00/);
    const allDay = eventWhen(
      { startsAt: '2026-12-19T13:00:00Z', endsAt: '2026-12-20T13:00:00Z', allDay: true, timeZone: 'Australia/Melbourne' },
      'en-AU',
    );
    expect(allDay).toMatch(/20 Dec 2026/);
    expect(allDay).not.toMatch(/21 Dec|:/);
    expect(eventWhen({ startsAt: 'soon', allDay: false })).toBe('');
  });

  it('lists the events, linking each to its page when the site has one', async () => {
    const fetchMock = backend();
    render(<List heading="What's on" count={3} includePast tag=" Market " showCalendarLink />);
    expect(screen.getByRole('heading', { name: "What's on" })).toBeInTheDocument();
    expect(await screen.findByRole('link', { name: 'Market day' })).toHaveAttribute('href', '/events/market-day');
    expect(screen.getByText('Quiz night').closest('a')).toBeNull();
    expect(screen.getByText('Town hall')).toBeInTheDocument();
    expect(screen.getByText('Stalls and music')).toBeInTheDocument();
    const past = screen.getByRole('heading', { name: 'Past events' }).closest('section')!;
    expect(within(past).getByRole('link', { name: 'Old fair' })).toHaveAttribute('href', '/events/old-fair');
    expect(within(past).queryByRole('link', { name: 'Add to calendar' })).toBeNull();
    expect(screen.getAllByRole('link', { name: 'Add to calendar' }).map((a) => a.getAttribute('href'))).toEqual([
      '/_bbux/events/31.ics',
      '/_bbux/events/32.ics',
    ]);
    const reads = fetchMock.mock.calls.map(([u]) => u);
    expect(reads).toContain('/_bbux/events?limit=3&past=true&tag=Market');
    expect(reads.filter((u) => u.startsWith('/_bbux/entries'))).toEqual(['/_bbux/entries?definition=900']);
  });

  it('hides the calendar link and says so when nothing is on', async () => {
    backend({ events: [] });
    render(<List heading="" count={5} includePast={false} tag="" showCalendarLink={false} />);
    expect(await screen.findByText('No upcoming events.')).toBeInTheDocument();
    expect(screen.queryByRole('heading')).toBeNull();
  });

  it('renders through a site component and registers like any block', async () => {
    backend();
    const seen: EventsListViewProps[] = [];
    const block = defineEventsListBlock({
      type: 'WhatsOn',
      defaults: { count: 2 },
      component: (props) => {
        seen.push(props);
        return <ol>{props.events.map((e) => <li key={e.id}>{e.href || e.title}</li>)}</ol>;
      },
    });
    expect(createRegistry([eventsListBlock, block]).list().map((b) => b.type)).toEqual(['EventsList', 'WhatsOn']);
    expect(block.defaults).toMatchObject({ count: 2, heading: 'Upcoming events', showCalendarLink: true });
    render(<block.component {...block.defaults} />);
    expect(await screen.findByText('/events/market-day')).toBeInTheDocument();
    expect(seen.at(-1)?.loading).toBe(false);
  });
});
