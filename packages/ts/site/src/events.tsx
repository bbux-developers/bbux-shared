import { useCallback, useEffect, useMemo, useSyncExternalStore, type ComponentType } from 'react';
import { entryPathKey, useEntryPaths } from './entries-store';
import { defineBlock } from './registry';
import type { BlockDefinition, EntryRef, FieldsFor } from './types';

export interface PublicEvent {
  id: string;
  definition?: string;
  title: string;
  startsAt: string;
  endsAt?: string;
  allDay: boolean;
  timeZone?: string;
  where?: string;
  onlineUrl?: string;
  summary?: string;
  tags: string[];
  past: boolean;
  calendar: string;
}

export interface EventsQuery {
  limit?: number;
  includePast?: boolean;
  tag?: string;
}

export const EVENTS_MAX = 50;
const EVENTS_DEFAULT = 10;
const TAG_MAX = 100;
const ID = /^[0-9]{1,20}$/;

export function eventsLimit(n: unknown): number {
  const v = typeof n === 'string' ? Number(n) : n;
  if (typeof v !== 'number' || !Number.isFinite(v)) return EVENTS_DEFAULT;
  return Math.min(EVENTS_MAX, Math.max(1, Math.trunc(v)));
}

export function eventsQuery({ limit, includePast, tag }: EventsQuery = {}): string {
  const q = new URLSearchParams({ limit: String(eventsLimit(limit)) });
  if (includePast) q.set('past', 'true');
  const t = typeof tag === 'string' ? tag.trim().slice(0, TAG_MAX) : '';
  if (t) q.set('tag', t);
  return q.toString();
}

function optionalString(v: unknown): string | undefined {
  return typeof v === 'string' && v !== '' ? v : undefined;
}

function publicEvent(raw: unknown): PublicEvent | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  if (typeof r.id !== 'string' || !ID.test(r.id) || typeof r.title !== 'string' || typeof r.startsAt !== 'string') return null;
  const definition = optionalString(r.definition);
  return {
    id: r.id,
    ...(definition && ID.test(definition) ? { definition } : {}),
    title: r.title,
    startsAt: r.startsAt,
    endsAt: optionalString(r.endsAt),
    allDay: r.allDay === true,
    timeZone: optionalString(r.timeZone),
    where: optionalString(r.where),
    onlineUrl: optionalString(r.onlineUrl),
    summary: optionalString(r.summary),
    tags: Array.isArray(r.tags) ? r.tags.filter((t): t is string => typeof t === 'string') : [],
    past: r.past === true,
    calendar: `/_bbux/events/${r.id}.ics`,
  };
}

export function eventsFromResponse(body: unknown): PublicEvent[] | null {
  const rows = (body as { events?: unknown } | null)?.events;
  if (!Array.isArray(rows)) return null;
  return rows.flatMap((r) => {
    const ev = publicEvent(r);
    return ev ? [ev] : [];
  });
}

export async function fetchEvents(
  query: EventsQuery,
  { baseUrl, signal }: { baseUrl?: string; signal?: AbortSignal } = {},
): Promise<PublicEvent[] | null> {
  const url = `${baseUrl ?? ''}/_bbux/events?${eventsQuery(query)}`;
  try {
    const res = await fetch(url, { signal, headers: { Accept: 'application/json' } });
    if (!res.ok) {
      console.warn(`@bbux/site: GET ${url} failed with ${res.status}`);
      return null;
    }
    const events = eventsFromResponse(await res.json());
    if (!events) console.warn(`@bbux/site: GET ${url} returned an unexpected shape`);
    return events;
  } catch (err) {
    if (!signal?.aborted) console.warn(`@bbux/site: GET ${url} failed`, err);
    return null;
  }
}

export function prerenderedEventsId(query: EventsQuery): string {
  return `bbux-events-${eventsQuery(query)}`;
}

interface Slot {
  events: PublicEvent[] | null;
  status: 'idle' | 'loading' | 'done';
  listeners: Set<() => void>;
}

const slots = new Map<string, Slot>();

function slot(key: string): Slot {
  let s = slots.get(key);
  if (!s) {
    s = { events: prerendered(key), status: 'idle', listeners: new Set() };
    slots.set(key, s);
  }
  return s;
}

function prerendered(key: string): PublicEvent[] | null {
  if (typeof document === 'undefined') return null;
  const el = document.getElementById(`bbux-events-${key}`);
  if (!el) return null;
  try {
    return eventsFromResponse(JSON.parse(el.textContent ?? ''));
  } catch {
    return null;
  }
}

function load(key: string, query: EventsQuery, baseUrl?: string): void {
  const s = slot(key);
  if (s.status !== 'idle') return;
  s.status = 'loading';
  fetchEvents(query, { baseUrl }).then((events) => {
    s.status = 'done';
    if (events) s.events = events;
    else if (!s.events) s.events = [];
    for (const l of s.listeners) l();
  });
}

export interface EventsState {
  events: PublicEvent[];
  loading: boolean;
}

export function useEvents(query: EventsQuery, { baseUrl }: { baseUrl?: string } = {}): EventsState {
  const key = eventsQuery(query);
  const s = slot(key);
  const subscribe = useCallback(
    (cb: () => void) => {
      s.listeners.add(cb);
      return () => {
        s.listeners.delete(cb);
      };
    },
    [s],
  );
  const events = useSyncExternalStore(subscribe, () => s.events, () => s.events);
  useEffect(() => load(key, query, baseUrl), [key, baseUrl]);
  return { events: events ?? [], loading: events === null };
}

export function resetEvents(): void {
  slots.clear();
}

function zone(timeZone: string | undefined): string | undefined {
  if (!timeZone) return undefined;
  try {
    new Intl.DateTimeFormat('en', { timeZone });
    return timeZone;
  } catch {
    return undefined;
  }
}

function isMidnight(d: Date, timeZone: string | undefined): boolean {
  const parts = new Intl.DateTimeFormat('en', { timeZone, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(d);
  const get = (type: string) => parts.find((p) => p.type === type)?.value;
  return get('hour') === '00' && get('minute') === '00';
}

export function eventWhen(
  event: Pick<PublicEvent, 'startsAt' | 'endsAt' | 'allDay' | 'timeZone'>,
  locale?: string,
): string {
  const start = new Date(event.startsAt);
  if (Number.isNaN(start.getTime())) return '';
  const timeZone = zone(event.timeZone);
  const format = new Intl.DateTimeFormat(locale, {
    timeZone,
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    ...(event.allDay ? {} : { hour: 'numeric', minute: '2-digit' }),
  });
  let end = event.endsAt ? new Date(event.endsAt) : null;
  if (!end || Number.isNaN(end.getTime()) || end <= start) return format.format(start);
  if (event.allDay && isMidnight(end, timeZone)) end = new Date(end.getTime() - 1);
  return format.formatRange(start, end);
}

export interface EventItem extends PublicEvent {
  href: string;
  when: string;
  calendarHref: string;
}

export interface EventItemsState {
  events: EventItem[];
  loading: boolean;
}

export function useEventItems(
  query: EventsQuery,
  { baseUrl, locale }: { baseUrl?: string; locale?: string } = {},
): EventItemsState {
  const { events, loading } = useEvents(query, { baseUrl });
  const refs = useMemo(
    () => events.flatMap((e): EntryRef[] => (e.definition ? [{ definition: e.definition, id: e.id }] : [])),
    [events],
  );
  const paths = useEntryPaths(refs, { baseUrl });
  const items = useMemo(
    () =>
      events.map(
        (e): EventItem => ({
          ...e,
          href: (e.definition && paths.get(entryPathKey({ definition: e.definition, id: e.id }))) || '',
          when: eventWhen(e, locale),
          calendarHref: `${baseUrl ?? ''}${e.calendar}`,
        }),
      ),
    [events, paths, baseUrl, locale],
  );
  return { events: items, loading };
}

export interface EventsListProps {
  heading: string;
  count: number;
  includePast: boolean;
  tag: string;
  showCalendarLink: boolean;
}

export interface EventsListViewProps extends EventsListProps {
  events: EventItem[];
  loading: boolean;
}

export const EVENTS_LIST_FIELDS: FieldsFor<EventsListProps> = {
  heading: { kind: 'text', label: 'Heading', maxLength: 120, placeholder: 'No heading' },
  count: { kind: 'number', label: 'How many', min: 1, max: EVENTS_MAX, step: 1 },
  includePast: {
    kind: 'toggle',
    label: 'Include past events',
    hint: 'Upcoming events first, then the most recent past ones.',
  },
  tag: {
    kind: 'text',
    label: 'Only events tagged',
    maxLength: TAG_MAX,
    placeholder: 'Any tag',
    hint: "A tag's name. Leave empty to show every event.",
  },
  showCalendarLink: { kind: 'toggle', label: 'Show "Add to calendar"' },
};

export const EVENTS_LIST_DEFAULTS: EventsListProps = {
  heading: 'Upcoming events',
  count: 5,
  includePast: false,
  tag: '',
  showCalendarLink: true,
};

function EventsUl({ events, showCalendarLink }: { events: EventItem[]; showCalendarLink: boolean }) {
  return (
    <ul className="bbux-events__list">
      {events.map((ev) => (
        <li key={ev.id} className="bbux-events__item">
          <article>
            <p className="bbux-events__title">
              <strong>{ev.href ? <a href={ev.href}>{ev.title}</a> : ev.title}</strong>
            </p>
            {ev.when ? (
              <p className="bbux-events__when">
                <time dateTime={ev.startsAt}>{ev.when}</time>
              </p>
            ) : null}
            {ev.where ? <p className="bbux-events__where">{ev.where}</p> : null}
            {ev.summary ? <p className="bbux-events__summary">{ev.summary}</p> : null}
            {showCalendarLink && !ev.past ? (
              <p className="bbux-events__calendar">
                <a href={ev.calendarHref}>Add to calendar</a>
              </p>
            ) : null}
          </article>
        </li>
      ))}
    </ul>
  );
}

export function EventsListView({ heading, includePast, showCalendarLink, events, loading }: EventsListViewProps) {
  const upcoming = events.filter((e) => !e.past);
  const past = events.filter((e) => e.past);
  return (
    <section className="bbux-events" aria-busy={loading || undefined}>
      {heading ? <h2>{heading}</h2> : null}
      {!loading && events.length === 0 ? (
        <p className="bbux-events__empty">{includePast ? 'No events yet.' : 'No upcoming events.'}</p>
      ) : null}
      {upcoming.length > 0 ? <EventsUl events={upcoming} showCalendarLink={showCalendarLink} /> : null}
      {past.length > 0 ? (
        <section className="bbux-events__past">
          <h3>Past events</h3>
          <EventsUl events={past} showCalendarLink={showCalendarLink} />
        </section>
      ) : null}
    </section>
  );
}

export interface EventsListBlockOptions {
  type?: string;
  label?: string;
  description?: string;
  defaults?: Partial<EventsListProps>;
  component?: ComponentType<EventsListViewProps>;
  baseUrl?: string;
  locale?: string;
}

export function defineEventsListBlock({
  type = 'EventsList',
  label = 'Events list',
  description = "Your published events from bbux, each linked to its page when the site has one.",
  defaults,
  component: View = EventsListView,
  baseUrl,
  locale,
}: EventsListBlockOptions = {}): BlockDefinition<EventsListProps> {
  function EventsList(props: EventsListProps) {
    const shown: EventsListProps = {
      heading: typeof props.heading === 'string' ? props.heading : '',
      count: eventsLimit(props.count),
      includePast: props.includePast === true,
      tag: typeof props.tag === 'string' ? props.tag.trim() : '',
      showCalendarLink: props.showCalendarLink !== false,
    };
    const { events, loading } = useEventItems(
      { limit: shown.count, includePast: shown.includePast, tag: shown.tag },
      { baseUrl, locale },
    );
    return <View {...shown} events={events} loading={loading} />;
  }
  return defineBlock<EventsListProps>({
    type,
    label,
    description,
    fields: EVENTS_LIST_FIELDS,
    defaults: { ...EVENTS_LIST_DEFAULTS, ...defaults },
    component: EventsList,
  });
}

export const eventsListBlock = defineEventsListBlock();
