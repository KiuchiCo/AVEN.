'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState, type FormEvent } from 'react';
import { useT } from '../../../i18n';
import type { Key } from '../../../i18n/en';
import { Pill } from '../../ui';
import { day, hours, useAction, useLoad } from '../hub';

export type LayoutItem = { id: string; widget: string; x: number; y: number; w: number; h: number; pinned: boolean; hidden: boolean };
type Row = { key: string; text: string; href?: string; meta?: string; tone?: 'red' | 'amber' | 'green' | 'neutral' };

/** One widget's data, read from the system it belongs to, as short rows. Each widget keeps its own loading, empty and error states. */
function useRows(widget: string): { rows: Row[] | null; error: string; more: string } {
  const sources: Record<string, string> = { pulse: '/pulse', tasks: '/tasks?open=true&view=summary', events: '/intelligence/briefing', projects: '/dashboard', portfolio: '/portfolio', workload: '/workload?weeks=2', planner: '/planner/plans', focus: '/focus/stats', approvals: '/approvals?status=pending', mission: '/mission', decisions: '/decisions/insights', learning: '/learning/due', memory: '/memory?status=CANDIDATE', automations: '/workflows/suggestions', governance: '/governance' };
  const more: Record<string, string> = { pulse: '/workspace/intelligence/pulse', tasks: '/workspace/tasks', events: '/workspace/calendar', projects: '/workspace/projects', portfolio: '/workspace/projects', workload: '/workspace/intelligence/workload', planner: '/workspace/intelligence/planner', focus: '/workspace/intelligence/focus', approvals: '/workspace/approvals', mission: '/workspace/intelligence/mission', decisions: '/workspace/decisions', learning: '/workspace/intelligence/learning', memory: '/workspace/intelligence/memory', automations: '/workspace/automations', governance: '/workspace/settings/governance' };
  const { data, error } = useLoad<unknown>(sources[widget] ?? null);
  const d = data as Record<string, unknown> & unknown[];
  let rows: Row[] | null = null;
  if (data) switch (widget) {
    case 'pulse': rows = (d.insights as { key: string; title: string; level: string; action: { href: string } }[]).slice(0, 6).map((item) => ({ key: item.key, text: item.title, href: item.action.href, tone: item.level === 'high' ? 'red' : item.level === 'medium' ? 'amber' : 'neutral' })); break;
    case 'tasks': rows = (data as { id: string; title: string; dueAt: string | null }[]).slice(0, 8).map((item) => ({ key: item.id, text: item.title, href: `/workspace/tasks/${item.id}`, meta: item.dueAt ? day(item.dueAt) : undefined })); break;
    case 'events': rows = (d.events as { id: string; title: string; startsAt: string }[]).slice(0, 6).map((item) => ({ key: item.id, text: item.title, meta: new Date(item.startsAt).toLocaleString(undefined, { weekday: 'short', hour: '2-digit', minute: '2-digit' }) })); break;
    case 'projects': rows = (d.projects as { id: string; name: string; taskCount: number; completedTaskCount: number }[]).slice(0, 6).map((item) => ({ key: item.id, text: item.name, href: `/workspace/projects/${item.id}`, meta: `${item.completedTaskCount}/${item.taskCount}` })); break;
    case 'portfolio': rows = (data as { id: string; name: string; score: number | null; level: string | null }[]).slice(0, 6).map((item) => ({ key: item.id, text: item.name, href: `/workspace/projects/${item.id}?radar=1`, meta: item.score === null ? '—' : String(item.score), tone: item.level === 'critical' || item.level === 'high' ? 'red' : item.level === 'medium' ? 'amber' : 'green' })); break;
    case 'workload': rows = (d.people as { userId: string; name: string; estimated: { openTasks: number; overdue: number } }[]).slice(0, 6).map((item) => ({ key: item.userId, text: item.name, meta: `${item.estimated.openTasks} / ${item.estimated.overdue}`, tone: item.estimated.overdue ? 'amber' : 'neutral' })); break;
    case 'planner': rows = ((data as { id: string; status: string; blocks: { id: string; title: string; startsAt: string }[] }[]).find((plan) => plan.status !== 'REJECTED')?.blocks ?? []).slice(0, 6).map((block) => ({ key: block.id, text: block.title, meta: new Date(block.startsAt).toLocaleString(undefined, { weekday: 'short', hour: '2-digit', minute: '2-digit' }) })); break;
    case 'focus': rows = [{ key: 'total', text: hours(d.totalMinutes as number), meta: String(d.sessions) }, ...((d.projects as { name: string; minutes: number }[]).slice(0, 4).map((item) => ({ key: item.name, text: item.name, meta: hours(item.minutes) })))]; break;
    case 'approvals': rows = (data as { id: string; summary: string; source: string }[]).slice(0, 6).map((item) => ({ key: item.id, text: item.summary, href: '/workspace/approvals', meta: item.source.toLowerCase() })); break;
    case 'mission': rows = (d.runs as { id: string; title: string; status: string }[]).slice(0, 6).map((item) => ({ key: item.id, text: item.title, meta: item.status.toLowerCase(), tone: item.status === 'FAILED' ? 'red' : item.status.startsWith('WAITING') ? 'amber' : 'neutral' })); break;
    case 'decisions': rows = [...(d.reviewDue as { id: string; title: string }[]).map((item) => ({ key: item.id, text: item.title, href: `/workspace/decisions/${item.id}`, tone: 'amber' as const })), ...(d.conflicts as { a: string; aTitle: string; bTitle: string }[]).map((item) => ({ key: item.a + item.bTitle, text: `${item.aTitle} ≈ ${item.bTitle}`, href: `/workspace/decisions/${item.a}`, tone: 'red' as const }))].slice(0, 6); break;
    case 'learning': rows = (d.cards as { id: string; prompt: string }[]).slice(0, 6).map((item) => ({ key: item.id, text: item.prompt, href: '/workspace/intelligence/learning' })); break;
    case 'memory': rows = (d.items as { id: string; subject: string; scope: string }[]).slice(0, 6).map((item) => ({ key: item.id, text: item.subject, meta: item.scope.toLowerCase(), href: '/workspace/intelligence/memory' })); break;
    case 'automations': rows = (data as { id: string; title: string }[]).slice(0, 6).map((item) => ({ key: item.id, text: item.title, href: '/workspace/automations' })); break;
    case 'governance': rows = (d.alerts as { key: string; title: string; severity: string; href: string }[]).slice(0, 6).map((item) => ({ key: item.key, text: item.title, href: item.href, tone: item.severity === 'high' ? 'red' : item.severity === 'medium' ? 'amber' : 'neutral' })); break;
  }
  return { rows, error: error ? (/owners|administrators|managers/i.test(error) ? 'permission' : error) : '', more: more[widget] ?? '/workspace' };
}

function CommandWidget() {
  const t = useT();
  const router = useRouter();
  const action = useAction();
  const [text, setText] = useState('');
  const submit = (event: FormEvent) => { event.preventDefault(); if (text.trim()) router.push(`/workspace/search?q=${encodeURIComponent(text.trim())}&command=1`); };
  return <form className="sy-command-mini" onSubmit={submit}><label><span className="sr-only">{t('sy.command.label')}</span><input value={text} onChange={(event) => setText(event.target.value)} placeholder={t('sy.command.placeholder')} disabled={action.readOnly} /></label><button className="rd-btn rd-btn--small" type="submit">{t('sy.command.go')}</button></form>;
}

export function Widget({ item }: { item: LayoutItem }) {
  const t = useT();
  const { rows, error, more } = useRows(item.widget === 'command' ? '' : item.widget);
  return <section className="sy-widget" aria-labelledby={`w-${item.id}`} style={{ gridColumn: `span ${item.w}`, minBlockSize: `${item.h * 110}px` }}>
    <header><h2 id={`w-${item.id}`}>{t(`sy.widget.${item.widget}` as Key)}</h2>{item.widget !== 'command' ? <Link href={more}>{t('sy.open')}</Link> : null}</header>
    {item.widget === 'command' ? <CommandWidget /> : error === 'permission' ? <p className="dc-muted">{t('sy.widget.noAccess')}</p> : error ? <p className="form-error">{error}</p> : rows === null ? <p className="dc-muted" aria-busy="true">{t('dc.loading')}</p> : rows.length === 0 ? <p className="dc-muted">{t('sy.widget.empty')}</p> : <ul className="sy-widget-rows">{rows.map((row) => <li key={row.key}>{row.tone ? <Pill tone={row.tone}>{' '}</Pill> : null}{row.href ? <Link href={row.href}>{row.text}</Link> : <span>{row.text}</span>}{row.meta ? <small>{row.meta}</small> : null}</li>)}</ul>}
  </section>;
}

/** A dashboard as Home shows it: visible widgets, pinned first, on a 12-column grid that becomes one column on small screens. */
export function DashboardGrid({ layout }: { layout: LayoutItem[] }) {
  const ordered = [...layout].filter((item) => !item.hidden).sort((a, b) => Number(b.pinned) - Number(a.pinned) || a.y - b.y || a.x - b.x);
  return <div className="sy-dash">{ordered.map((item) => <Widget key={item.id} item={item} />)}</div>;
}
