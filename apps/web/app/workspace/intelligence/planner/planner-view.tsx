'use client';

import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { useState } from 'react';
import { useT } from '../../../i18n';
import type { Key } from '../../../i18n/en';
import { EmptyState, PageHeader, Panel, Pill, PillTabs } from '../../ui';
import { HubNav, Status, day, hours, time, useAction, useLoad } from '../hub';

type Block = { id: string; taskId: string; title: string; startsAt: string; endsAt: string; locked: boolean; assumed: boolean; late: boolean };
type Plan = { id: string; name: string; strategy: string; status: string; blocks: Block[]; unscheduled: { taskId: string; title: string; reason: string }[]; stats: { planned: number; minutes: number; late: number; assumed: number; freeMinutes: number }; createdAt: string };
type Pref = { timeZone: string; dayStart: string; dayEnd: string; workDays: number[]; focusBlockMinutes: number; protectFocus: boolean; defaultTaskMinutes: number; saved: boolean };
type Candidate = { id: string; title: string; priority: string; dueAt: string | null; estimateMinutes: number | null; blockedBy: string[] };
type Compare = { plans: Record<string, Omit<Plan, 'id' | 'name' | 'status' | 'strategy' | 'createdAt'>>; comparison: { taskId: string; title: string; a: { end: string; late: boolean } | null; b: { end: string; late: boolean } | null }[]; busyRule: string };
const weekdays = [0, 1, 2, 3, 4, 5, 6];
const shift = (iso: string, minutes: number) => new Date(Date.parse(iso) + minutes * 60_000).toISOString();

/** Smart Scheduling: set working hours and estimates, compare strategies, review a draft plan, adjust and lock blocks, then accept. */
export function PlannerView() {
  const t = useT();
  const params = useSearchParams();
  const pref = useLoad<Pref>('/planner/preferences');
  const candidates = useLoad<{ tasks: Candidate[] }>('/planner/candidates');
  const plans = useLoad<Plan[]>('/planner/plans');
  const [chosenPlan, setPlanId] = useState<string | null>(params.get('plan'));
  // Without a choice, the newest draft is shown.
  const planId = chosenPlan ?? (plans.data?.[0]?.status === 'DRAFT' ? plans.data[0].id : null);
  const plan = useLoad<Plan>(planId ? `/planner/plans/${planId}` : null);
  const [days, setDays] = useState(5);
  const [compare, setCompare] = useState<Compare | null>(null);
  const [edits, setForm] = useState<Pref | null>(null);
  const form = edits ?? pref.data;
  const action = useAction();

  const saveBlocks = (blocks: Block[]) => void action.run((call) => call<Plan>(`/planner/plans/${planId}`, { method: 'PATCH', body: { blocks: blocks.map(({ id, startsAt, endsAt, locked }) => ({ id, startsAt, endsAt, locked })) } }), (next) => plan.setData(next));
  const reloadAll = () => { plans.reload(); plan.reload(); candidates.reload(); };

  return <div className="dc-page mo-comms sy-page sy-page--planner">
    <HubNav />
    <PageHeader title={t('sy.planner.title')} description={t('sy.planner.lead')} />
    <Status error={action.error || pref.error || plan.error} notice={action.notice} />
    <div className="dc-grid">
      <div className="dc-main">
        <Panel title={t('sy.planner.make')} subtitle={compare?.busyRule ?? t('sy.planner.busyRule')}>
          <div className="sy-toolbar">
            <label className="sy-inline">{t('sy.planner.days')}<input type="number" min={1} max={14} value={days} onChange={(event) => setDays(Number(event.target.value) || 1)} /></label>
            <button type="button" className="rd-btn rd-btn--soft" disabled={action.busy} onClick={() => void action.run((call) => call<Compare>('/planner/compare', { method: 'POST', body: { days } }), setCompare)}>{t('sy.planner.compare')}</button>
            {action.readOnly ? null : ['BALANCED', 'DEADLINE', 'PRIORITY'].map((strategy) => <button key={strategy} type="button" className="rd-btn" disabled={action.busy} onClick={() => void action.run((call) => call<Plan>('/planner/plans', { method: 'POST', body: { strategy, days } }), (created) => { setPlanId(created.id); plans.reload(); })}>{t(`sy.planner.strategy.${strategy}` as Key)}</button>)}
          </div>
          {compare ? <div className="sy-table-wrap"><table className="sy-table"><caption>{t('sy.planner.comparison')}</caption><thead><tr><th scope="col">{t('sy.task')}</th><th scope="col">{t('sy.planner.strategy.DEADLINE')}</th><th scope="col">{t('sy.planner.strategy.PRIORITY')}</th></tr></thead><tbody>{compare.comparison.map((row) => <tr key={row.taskId}><th scope="row">{row.title}</th>{[row.a, row.b].map((cell, index) => <td key={index}>{cell ? <>{time(cell.end)} {cell.late ? <Pill tone="red">{t('sy.late')}</Pill> : null}</> : <span className="dc-muted">{t('sy.planner.notPlaced')}</span>}</td>)}</tr>)}</tbody></table>
            <p className="dc-muted">{Object.entries(compare.plans).map(([key, value]) => `${t(`sy.planner.strategy.${key}` as Key)}: ${value.stats.planned} ${t('sy.tasks')}, ${value.stats.late} ${t('sy.late')}`).join(' · ')}</p></div> : null}
        </Panel>
        {plan.data ? <Panel title={plan.data.name} subtitle={`${t(`sy.planner.status.${plan.data.status}` as Key)} · ${plan.data.stats.planned} ${t('sy.tasks')} · ${hours(plan.data.stats.minutes)} / ${hours(plan.data.stats.freeMinutes)} ${t('sy.planner.free')}`} actions={plan.data.status === 'DRAFT' && !action.readOnly ? <>
          <button type="button" className="rd-btn rd-btn--soft rd-btn--small" disabled={action.busy} onClick={() => void action.run((call) => call<Plan>(`/planner/plans/${planId}/rebuild`, { method: 'POST', body: {} }), (next) => plan.setData(next))}>{t('sy.planner.rebuild')}</button>
          <button type="button" className="rd-btn rd-btn--soft rd-btn--small" disabled={action.busy} onClick={() => void action.run((call) => call(`/planner/plans/${planId}/reject`, { method: 'POST' }), reloadAll)}>{t('sy.reject')}</button>
          <button type="button" className="rd-btn rd-btn--small" disabled={action.busy} onClick={() => void action.run((call) => call<{ events: number }>(`/planner/plans/${planId}/accept`, { method: 'POST' }), (result) => { action.setNotice(t('sy.planner.accepted', { n: result.events })); reloadAll(); })}>{t('sy.planner.accept')}</button>
        </> : undefined}>
          {plan.data.stats.assumed ? <p className="dc-banner">{t('sy.planner.assumed', { n: plan.data.stats.assumed })}</p> : null}
          {plan.data.blocks.length ? <ol className="sy-blocks">{plan.data.blocks.map((block, index) => <li key={block.id} className={block.locked ? 'is-locked' : ''} draggable={plan.data!.status === 'DRAFT'} onDragStart={(event) => event.dataTransfer.setData('text/plain', block.id)} onDragOver={(event) => event.preventDefault()} onDrop={(event) => { event.preventDefault(); const from = plan.data!.blocks.find((item) => item.id === event.dataTransfer.getData('text/plain')); if (!from || from.id === block.id) return; const length = Date.parse(from.endsAt) - Date.parse(from.startsAt); saveBlocks(plan.data!.blocks.map((item) => item.id === from.id ? { ...item, startsAt: block.endsAt, endsAt: new Date(Date.parse(block.endsAt) + length).toISOString() } : item)); }}>
            <span className="sy-when">{time(block.startsAt)} – {new Date(block.endsAt).toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' })}</span>
            <Link href={`/workspace/tasks/${block.taskId}`}>{block.title}</Link>
            {block.assumed ? <Pill tone="amber">{t('sy.planner.assumedTag')}</Pill> : null}{block.late ? <Pill tone="red">{t('sy.late')}</Pill> : null}
            {plan.data!.status === 'DRAFT' && !action.readOnly ? <span className="sy-block-actions">
              <button type="button" aria-label={t('sy.planner.earlier', { title: block.title })} disabled={action.busy || block.locked} onClick={() => saveBlocks(plan.data!.blocks.map((item, i) => i === index ? { ...item, startsAt: shift(item.startsAt, -15), endsAt: shift(item.endsAt, -15) } : item))}>−15</button>
              <button type="button" aria-label={t('sy.planner.later', { title: block.title })} disabled={action.busy || block.locked} onClick={() => saveBlocks(plan.data!.blocks.map((item, i) => i === index ? { ...item, startsAt: shift(item.startsAt, 15), endsAt: shift(item.endsAt, 15) } : item))}>+15</button>
              <button type="button" aria-pressed={block.locked} disabled={action.busy} onClick={() => saveBlocks(plan.data!.blocks.map((item, i) => i === index ? { ...item, locked: !item.locked } : item))}>{block.locked ? t('sy.planner.unlock') : t('sy.planner.lock')}</button>
            </span> : null}
          </li>)}</ol> : <EmptyState compact art="check" title={t('sy.planner.nothing')} />}
          {plan.data.unscheduled.length ? <><h3>{t('sy.planner.unscheduled')}</h3><ul className="dc-history">{plan.data.unscheduled.map((item) => <li key={item.taskId}><Link href={`/workspace/tasks/${item.taskId}`}>{item.title}</Link><p>{item.reason}</p></li>)}</ul></> : null}
          <p className="dc-muted">{t('sy.planner.dragHelp')}</p>
        </Panel> : null}
        <Panel title={t('sy.planner.tasks')} subtitle={t('sy.planner.estimatesHelp')}>
          {candidates.data?.tasks.length ? <ul className="dc-links">{candidates.data.tasks.map((task) => <li key={task.id}>
            <Link href={`/workspace/tasks/${task.id}`}>{task.title}</Link><span className="dc-rel">{t(`sy.priority.${task.priority}` as Key)}{task.dueAt ? ` · ${day(task.dueAt)}` : ''}</span>
            <label className="sy-inline sy-estimate">{t('sy.planner.estimate')}<input type="number" min={5} max={6000} step={15} defaultValue={task.estimateMinutes ?? ''} disabled={action.readOnly} aria-label={t('sy.planner.estimateFor', { title: task.title })} onBlur={(event) => { const value = event.target.value; if (String(task.estimateMinutes ?? '') === value) return; void action.run((call) => call(`/planner/estimates/${task.id}`, { method: 'PUT', body: { minutes: value ? Number(value) : null } }), candidates.reload); }} /></label>
          </li>)}</ul> : <p className="dc-muted">{candidates.loading ? t('dc.loading') : t('sy.planner.noTasks')}</p>}
        </Panel>
      </div>
      <aside className="dc-side">
        {form ? <form className="dc-form" onSubmit={(event) => { event.preventDefault(); void action.run((call) => call<Pref>('/planner/preferences', { method: 'PUT', body: { timeZone: form.timeZone, dayStart: form.dayStart, dayEnd: form.dayEnd, workDays: form.workDays, focusBlockMinutes: form.focusBlockMinutes, protectFocus: form.protectFocus, defaultTaskMinutes: form.defaultTaskMinutes } }), (saved) => { setForm(saved); action.setNotice(t('sy.saved')); }); }}>
          <h2>{t('sy.planner.hours')}</h2>
          {!form.saved ? <p className="dc-muted">{t('sy.planner.defaults')}</p> : null}
          <div className="dc-form-row"><label>{t('sy.planner.start')}<input type="time" value={form.dayStart} onChange={(event) => setForm({ ...form, dayStart: event.target.value })} /></label><label>{t('sy.planner.end')}<input type="time" value={form.dayEnd} onChange={(event) => setForm({ ...form, dayEnd: event.target.value })} /></label></div>
          <fieldset className="sy-checks"><legend>{t('sy.planner.workDays')}</legend>{weekdays.map((value) => <label key={value}><input type="checkbox" checked={form.workDays.includes(value)} onChange={(event) => setForm({ ...form, workDays: event.target.checked ? [...form.workDays, value] : form.workDays.filter((item) => item !== value) })} />{new Date(Date.UTC(2024, 0, 7 + value)).toLocaleDateString(undefined, { weekday: 'short', timeZone: 'UTC' })}</label>)}</fieldset>
          <label>{t('sy.planner.timeZone')}<input value={form.timeZone} onChange={(event) => setForm({ ...form, timeZone: event.target.value })} /></label>
          <label>{t('sy.planner.focusLength')}<input type="number" min={25} max={240} value={form.focusBlockMinutes} onChange={(event) => setForm({ ...form, focusBlockMinutes: Number(event.target.value) })} /></label>
          <label>{t('sy.planner.defaultLength')}<input type="number" min={15} max={480} value={form.defaultTaskMinutes} onChange={(event) => setForm({ ...form, defaultTaskMinutes: Number(event.target.value) })} /></label>
          <label className="sy-consent"><input type="checkbox" checked={form.protectFocus} onChange={(event) => setForm({ ...form, protectFocus: event.target.checked })} />{t('sy.planner.protect')}</label>
          <button className="rd-btn" type="submit" disabled={action.busy || action.readOnly}>{t('sy.save')}</button>
        </form> : <Status loading />}
        {plans.data?.length ? <div className="dc-side-block"><h2>{t('sy.planner.recent')}</h2><PillTabs label={t('sy.planner.recent')} size="small" value={planId ?? ''} onChange={setPlanId} items={plans.data.slice(0, 6).map((item) => ({ key: item.id, label: `${day(item.createdAt)} · ${t(`sy.planner.status.${item.status}` as Key)}` }))} /></div> : null}
      </aside>
    </div>
  </div>;
}
