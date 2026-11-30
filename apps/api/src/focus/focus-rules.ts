/**
 * Focus analytics from logged sessions only (measured, not estimated): minutes per week for the last 8 weeks, per project, how sessions
 * ended, average length, and the hours of the day sessions start in (the person's time zone). Sessions still running are left out.
 */
export const outcomes = ['DONE', 'PROGRESS', 'BLOCKED', 'STOPPED'] as const;
export type Session = { startedAt: Date; endedAt: Date | null; minutes: number | null; plannedMinutes: number; outcome: string | null; projectId: string | null; projectName: string | null };

export function focusStats(sessions: Session[], now: Date, timeZone = 'UTC') {
  const ended = sessions.filter((session) => session.endedAt && session.minutes !== null);
  const weekStart = (date: Date) => { const day = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate())); day.setUTCDate(day.getUTCDate() - ((day.getUTCDay() + 6) % 7)); return day; };
  const thisWeek = weekStart(now);
  const weeks = Array.from({ length: 8 }, (_, index) => { const start = new Date(thisWeek.getTime() - (7 - index) * 7 * 86_400_000); return { week: start.toISOString().slice(0, 10), minutes: 0, sessions: 0 }; });
  for (const session of ended) { const index = 7 - Math.round((thisWeek.getTime() - weekStart(session.startedAt).getTime()) / (7 * 86_400_000)); if (index >= 0 && index < 8) { weeks[index].minutes += session.minutes!; weeks[index].sessions += 1; } }
  const projects = new Map<string, { projectId: string | null; name: string; minutes: number }>();
  for (const session of ended) { const key = session.projectId ?? 'none'; const row = projects.get(key) ?? { projectId: session.projectId, name: session.projectName ?? 'No project', minutes: 0 }; row.minutes += session.minutes!; projects.set(key, row); }
  const byOutcome = Object.fromEntries(outcomes.map((outcome) => [outcome, ended.filter((session) => session.outcome === outcome).length]));
  const hours = Array.from({ length: 24 }, () => 0);
  for (const session of ended) hours[Number(new Intl.DateTimeFormat('en-GB', { timeZone, hour: '2-digit', hourCycle: 'h23' }).format(session.startedAt))] += session.minutes!;
  const total = ended.reduce((sum, session) => sum + session.minutes!, 0);
  return {
    totalMinutes: total, sessions: ended.length, averageMinutes: ended.length ? Math.round(total / ended.length) : 0,
    completionRate: ended.length ? Number((byOutcome.DONE / ended.length).toFixed(2)) : null,
    keptToPlan: ended.length ? Number((ended.filter((session) => session.minutes! >= session.plannedMinutes * 0.8).length / ended.length).toFixed(2)) : null,
    weeks, projects: [...projects.values()].sort((a, b) => b.minutes - a.minutes), byOutcome, hours,
    basis: 'Measured from the focus sessions you logged. Minutes run from start to end; breaks inside a session are not tracked.',
  };
}
