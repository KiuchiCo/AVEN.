/** Repeating events turned into the occurrences inside a range, in the event's own time zone. Used by the Calendar and the dashboard's calendar widgets. */
export type ExpandableEvent = { id: string; title: string; startsAt: string; endsAt: string | null; recurrence: 'DAILY' | 'WEEKLY' | 'MONTHLY' | null; recurrenceInterval: number; recurrenceUntil: string | null; recurrenceTimeZone: string | null; task?: { title: string } | null };
export type ExpandedEvent = { id: string; eventId: string; title: string; startsAt: string; endsAt: string | null; kind: 'Event'; taskTitle: string | null; recurrence: string | null };

export function localDateKey(date: Date) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

export type ZonedParts = { year: number; month: number; day: number; hour: number; minute: number; second: number };

export function zonedParts(date: Date, timeZone: string): ZonedParts {
  const parts = new Intl.DateTimeFormat('en-US', { timeZone, year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric', second: 'numeric', hourCycle: 'h23' }).formatToParts(date);
  const values = Object.fromEntries(parts.map(({ type, value }) => [type, Number(value)]));
  return { year: values.year, month: values.month, day: values.day, hour: values.hour, minute: values.minute, second: values.second };
}

export function dateInTimeZone(parts: ZonedParts, timeZone: string) {
  const desired = Date.UTC(parts.year, parts.month - 1, parts.day, parts.hour, parts.minute, parts.second);
  let timestamp = desired;
  for (let attempt = 0; attempt < 5; attempt += 1) {
    const actual = zonedParts(new Date(timestamp), timeZone);
    const represented = Date.UTC(actual.year, actual.month - 1, actual.day, actual.hour, actual.minute, actual.second);
    const correction = desired - represented;
    if (correction === 0) break;
    timestamp += correction;
  }
  return new Date(timestamp);
}

function advanceZonedParts(parts: ZonedParts, frequency: string, interval: number, anchorDay: number): ZonedParts {
  const date = new Date(Date.UTC(parts.year, parts.month - 1, parts.day));
  if (frequency === 'DAILY') date.setUTCDate(date.getUTCDate() + interval);
  else if (frequency === 'WEEKLY') date.setUTCDate(date.getUTCDate() + interval * 7);
  else {
    date.setUTCDate(1); date.setUTCMonth(date.getUTCMonth() + interval);
    date.setUTCDate(Math.min(anchorDay, new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + 1, 0)).getUTCDate()));
  }
  return { ...parts, year: date.getUTCFullYear(), month: date.getUTCMonth() + 1, day: date.getUTCDate() };
}

export function expandCalendarEvent(event: ExpandableEvent, rangeStart: Date, rangeEnd: Date): ExpandedEvent[] {
  const first = new Date(event.startsAt);
  const duration = event.endsAt ? new Date(event.endsAt).getTime() - first.getTime() : null;
  const makeItem = (start: Date, id: string): ExpandedEvent => ({ id, eventId: event.id, title: event.title, startsAt: start.toISOString(), endsAt: duration === null ? null : new Date(start.getTime() + duration).toISOString(), kind: 'Event', taskTitle: event.task?.title ?? null, recurrence: event.recurrence });
  if (!event.recurrence) return first >= rangeStart && first < rangeEnd ? [makeItem(first, event.id)] : [];
  const until = event.recurrenceUntil ? new Date(event.recurrenceUntil) : first;
  const timeZone = event.recurrenceTimeZone ?? 'UTC';
  let parts = zonedParts(first, timeZone);
  let cursor = first;
  const anchorDay = parts.day;
  const occurrences: ExpandedEvent[] = [];
  let attempts = 0;
  while (cursor <= until && cursor < rangeEnd && attempts < 800) {
    if (cursor >= rangeStart) occurrences.push(makeItem(cursor, `${event.id}-${localDateKey(cursor)}`));
    const nextParts = advanceZonedParts(parts, event.recurrence, event.recurrenceInterval, anchorDay);
    const next = dateInTimeZone(nextParts, timeZone);
    if (next <= cursor) break;
    cursor = next; parts = nextParts; attempts += 1;
  }
  return occurrences;
}
