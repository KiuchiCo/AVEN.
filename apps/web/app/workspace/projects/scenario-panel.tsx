'use client';

import { useSearchParams } from 'next/navigation';
import { useState } from 'react';
import { useT } from '../../i18n';
import type { Key } from '../../i18n/en';
import { Panel, Pill } from '../ui';
import { Status, useAction, useLoad } from '../intelligence/hub';

type Change = { type: string; taskId?: string; milestoneId?: string; dueAt?: string | null; cascade?: boolean; assigneeId?: string | null; priority?: string; dependsOnId?: string; title?: string };
type Scenario = { id: string; name: string; status: string; changes: Change[]; updatedAt: string };
type Evaluation = { score: number; level: string; openTasks: number; lastDue: string | null; lateMilestones: string[]; criticalPath: string[]; risks: { key: string; title: string }[]; workload: Record<string, { due: number; minutes: number }>; calendar: { weekendDue: string[]; crowdedDays: { day: string; count: number }[] } };
type Simulation = { scenario: Scenario; current: Evaluation; proposed: Evaluation; diff: { kind: string; id: string; title: string; field: string; from: string | null; to: string | null; cascaded?: boolean; added?: boolean }[]; problems: string[]; people: Record<string, string> };
type TaskRow = { id: string; title: string; dueAt: string | null; status: string };

/** What-if planning kept apart from the real project: add changes, simulate, compare current and proposed, then apply only on confirmation. */
export function ScenarioPanel({ projectId }: { projectId: string }) {
  const t = useT();
  const params = useSearchParams();
  const scenarios = useLoad<Scenario[]>(`/projects/${projectId}/scenarios`);
  const tasks = useLoad<TaskRow[]>(`/tasks?projectId=${projectId}&open=true`);
  const members = useLoad<{ userId: string; displayName: string }[]>('/members');
  const [openId, setOpenId] = useState<string | null>(params.get('scenario'));
  const [result, setResult] = useState<Simulation | null>(null);
  const [draft, setDraft] = useState<Change>({ type: 'move_due', cascade: true });
  const action = useAction();
  const current = scenarios.data?.find((item) => item.id === openId) ?? null;
  const simulate = (id: string) => void action.run((call) => call<Simulation>(`/scenarios/${id}/simulate`, { method: 'POST' }), setResult);
  const addChange = () => { if (!current) return; const change = { ...draft, ...(draft.dueAt ? { dueAt: new Date(`${draft.dueAt}T17:00:00`).toISOString() } : {}) }; void action.run((call) => call(`/scenarios/${current.id}`, { method: 'PATCH', body: { changes: [...current.changes, change] } }), () => { scenarios.reload(); setResult(null); }); };
  const row = (label: Key, a: string | number, b: string | number) => <tr><th scope="row">{t(label)}</th><td>{a}</td><td className={a !== b ? 'is-changed' : ''}>{b}</td></tr>;

  return <Panel icon="layers" title={t('sy.scen.title')} subtitle={t('sy.scen.lead')}>
    <Status error={action.error} notice={action.notice} />
    <div className="sy-toolbar">
      {(scenarios.data ?? []).filter((item) => item.status === 'DRAFT').map((item) => <button key={item.id} type="button" className={`rd-btn rd-btn--soft rd-btn--small ${openId === item.id ? 'is-active' : ''}`} aria-pressed={openId === item.id} onClick={() => { setOpenId(item.id); setResult(null); }}>{item.name}</button>)}
      {action.readOnly ? null : <button type="button" className="rd-btn rd-btn--small" disabled={action.busy} onClick={() => void action.run((call) => call<Scenario>(`/projects/${projectId}/scenarios`, { method: 'POST', body: { name: t('sy.scen.newName'), changes: [] } }), (made) => { setOpenId(made.id); scenarios.reload(); })}>{t('sy.scen.new')}</button>}
    </div>
    {current ? <>
      <ul className="dc-history">{current.changes.map((change, index) => <li key={index}><p>{t(`sy.scen.type.${change.type}` as Key)}: {tasks.data?.find((task) => task.id === change.taskId)?.title ?? change.title ?? ''}{change.dueAt ? ` → ${change.dueAt.slice(0, 10)}` : ''}{change.priority ? ` → ${change.priority.toLowerCase()}` : ''}{change.assigneeId !== undefined ? ` → ${members.data?.find((member) => member.userId === change.assigneeId)?.displayName ?? t('sy.nobody')}` : ''}</p></li>)}{current.changes.length ? null : <li className="dc-muted">{t('sy.scen.noChanges')}</li>}</ul>
      {action.readOnly ? null : <div className="dc-picker">
        <div className="dc-form-row">
          <label>{t('sy.scen.change')}<select value={draft.type} onChange={(event) => setDraft({ type: event.target.value, cascade: true })}>{['move_due', 'reassign', 'priority', 'cut_task', 'add_task'].map((type) => <option key={type} value={type}>{t(`sy.scen.type.${type}` as Key)}</option>)}</select></label>
          {draft.type === 'add_task' ? <label>{t('sy.title')}<input value={draft.title ?? ''} onChange={(event) => setDraft({ ...draft, title: event.target.value })} /></label> : <label>{t('sy.task')}<select value={draft.taskId ?? ''} onChange={(event) => setDraft({ ...draft, taskId: event.target.value })}><option value="">{t('sy.choose')}</option>{(tasks.data ?? []).map((task) => <option key={task.id} value={task.id}>{task.title}</option>)}</select></label>}
          {draft.type === 'move_due' || draft.type === 'add_task' ? <label>{t('sy.scen.date')}<input type="date" value={draft.dueAt ?? ''} onChange={(event) => setDraft({ ...draft, dueAt: event.target.value })} /></label> : null}
          {draft.type === 'reassign' ? <label>{t('sy.person')}<select value={draft.assigneeId ?? ''} onChange={(event) => setDraft({ ...draft, assigneeId: event.target.value || null })}><option value="">{t('sy.nobody')}</option>{(members.data ?? []).map((member) => <option key={member.userId} value={member.userId}>{member.displayName}</option>)}</select></label> : null}
          {draft.type === 'priority' ? <label>{t('sy.priority')}<select value={draft.priority ?? 'HIGH'} onChange={(event) => setDraft({ ...draft, priority: event.target.value })}>{['LOW', 'MEDIUM', 'HIGH', 'URGENT'].map((value) => <option key={value} value={value}>{t(`sy.priority.${value}` as Key)}</option>)}</select></label> : null}
        </div>
        {draft.type === 'move_due' ? <label className="sy-consent"><input type="checkbox" checked={draft.cascade !== false} onChange={(event) => setDraft({ ...draft, cascade: event.target.checked })} />{t('sy.scen.cascade')}</label> : null}
        <div className="sy-card-actions"><button type="button" className="rd-btn rd-btn--soft rd-btn--small" disabled={action.busy || (draft.type !== 'add_task' && !draft.taskId) || (draft.type === 'add_task' && !draft.title)} onClick={addChange}>{t('sy.scen.add')}</button><button type="button" className="rd-btn rd-btn--small" disabled={action.busy || !current.changes.length} onClick={() => simulate(current.id)}>{t('sy.scen.simulate')}</button><button type="button" className="rd-btn rd-btn--soft rd-btn--small" disabled={action.busy} onClick={() => void action.run((call) => call(`/scenarios/${current.id}/discard`, { method: 'POST' }), () => { setOpenId(null); setResult(null); scenarios.reload(); })}>{t('sy.scen.discard')}</button></div>
      </div>}
    </> : null}
    {result ? <>
      <div className="sy-table-wrap"><table className="sy-table"><caption>{t('sy.scen.compare')}</caption><thead><tr><th scope="col" /><th scope="col">{t('sy.scen.current')}</th><th scope="col">{t('sy.scen.proposed')}</th></tr></thead><tbody>
        {row('sy.radar.score', `${result.current.score} (${result.current.level})`, `${result.proposed.score} (${result.proposed.level})`)}
        {row('sy.scen.open', result.current.openTasks, result.proposed.openTasks)}
        {row('sy.scen.lastDue', result.current.lastDue ?? '—', result.proposed.lastDue ?? '—')}
        {row('sy.scen.lateMilestones', result.current.lateMilestones.length, result.proposed.lateMilestones.length)}
        {row('sy.scen.risks', result.current.risks.length, result.proposed.risks.length)}
        {row('sy.scen.weekend', result.current.calendar.weekendDue.length, result.proposed.calendar.weekendDue.length)}
        {row('sy.scen.crowded', result.current.calendar.crowdedDays.length, result.proposed.calendar.crowdedDays.length)}
      </tbody></table></div>
      <h3>{t('sy.scen.diff')}</h3>
      <ul className="dc-history">{result.diff.map((item, index) => <li key={index}><span>{item.field}{item.cascaded ? ` · ${t('sy.scen.cascaded')}` : ''}</span><p>{item.title}: {item.from ?? '—'} → <strong>{item.to ?? '—'}</strong></p></li>)}</ul>
      {result.proposed.risks.filter((risk) => !result.current.risks.some((other) => other.key === risk.key)).map((risk) => <p key={risk.key}><Pill tone="red">{t('sy.scen.newRisk')}</Pill> {risk.title}</p>)}
      {result.problems.map((problem) => <p key={problem} className="form-error">{problem}</p>)}
      {action.readOnly || result.scenario.status !== 'DRAFT' ? null : <div className="sy-card-actions"><button type="button" className="rd-btn rd-btn--small" disabled={action.busy} onClick={() => { if (window.confirm(t('sy.scen.confirm', { n: result.diff.length }))) void action.run((call) => call<{ note: string }>(`/scenarios/${result.scenario.id}/apply`, { method: 'POST', body: { confirm: true } }), (applied) => { action.setNotice(applied.note); setResult(null); setOpenId(null); scenarios.reload(); tasks.reload(); }); }}>{t('sy.scen.apply')}</button><span className="dc-muted">{t('sy.scen.applyHelp')}</span></div>}
    </> : null}
  </Panel>;
}
