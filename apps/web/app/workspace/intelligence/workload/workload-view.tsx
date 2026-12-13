'use client';

import { useState } from 'react';
import { useT } from '../../../i18n';
import { EmptyState, PageHeader, Panel, Pill } from '../../ui';
import { Fact, HubNav, Status, day, hours, useLoad } from '../hub';

type Cell = { week: string; due: number; estimated: number; unestimated: number; overloaded: boolean | null };
type Person = { userId: string; name: string; role: string; estimated: { openTasks: number; overdue: number; estimatedMinutes: number; unestimated: number; capacityMinutesPerWeek: number | null; weeks: Cell[] }; measured: { completedLast4Weeks: number; focusMinutesLast4Weeks: number } };
type Data = { weeks: string[]; people: Person[]; projects: { projectId: string; name: string; weeks: Omit<Cell, 'overloaded'>[] }[]; imbalance: { cv: number; imbalanced: boolean; basis: string } | null; concentrations: { assigneeId: string; name: string; day: string; count: number }[]; forecast: { week: string; due: number; estimatedMinutes: number }[]; unassigned: number; scope: string; labels: { estimated: string; measured: string } };

const heat = (cell: { due: number; estimated: number }, capacity: number | null) => capacity ? Math.min(4, Math.floor((cell.estimated / capacity) * 4)) : Math.min(4, Math.floor(cell.due / 2));

/** Workload Intelligence: who has what due when, against the working time they set; estimated and measured numbers kept apart. */
export function WorkloadView() {
  const t = useT();
  const [weeks, setWeeks] = useState(6);
  const data = useLoad<Data>(`/workload?weeks=${weeks}`);
  return <div className="dc-page mo-comms sy-page sy-page--workload">
    <HubNav />
    <PageHeader title={t('sy.workload.title')} description={t('sy.workload.lead')}>
      <label className="sy-inline">{t('sy.workload.weeks')}<select value={weeks} onChange={(event) => setWeeks(Number(event.target.value))}>{[4, 6, 8, 12].map((value) => <option key={value} value={value}>{value}</option>)}</select></label>
    </PageHeader>
    <Status error={data.error} loading={data.loading} />
    {data.data ? <>
      <div className="sy-legend"><p><em className="sy-basis sy-basis--estimated">{t('sy.estimated')}</em> {data.data.labels.estimated}</p><p><em className="sy-basis sy-basis--measured">{t('sy.measured')}</em> {data.data.labels.measured}</p>{data.data.scope === 'you' ? <p className="dc-muted">{t('sy.workload.onlyYou')}</p> : null}</div>
      {data.data.imbalance?.imbalanced ? <p className="dc-banner">{t('sy.workload.imbalanced', { cv: data.data.imbalance.cv })} {data.data.imbalance.basis}</p> : null}
      <Panel title={t('sy.workload.heatmap')} subtitle={t('sy.workload.heatHelp')}>
        {data.data.people.length ? <div className="sy-table-wrap"><table className="sy-table sy-heat"><caption className="sr-only">{t('sy.workload.heatmap')}</caption><thead><tr><th scope="col">{t('sy.person')}</th>{data.data.weeks.map((week) => <th key={week} scope="col">{day(week)}</th>)}<th scope="col">{t('sy.workload.capacity')}</th></tr></thead>
          <tbody>{data.data.people.map((person) => <tr key={person.userId}><th scope="row">{person.name}</th>{person.estimated.weeks.map((cell) => <td key={cell.week} className={`sy-h${heat(cell, person.estimated.capacityMinutesPerWeek)}`} title={t('sy.workload.cellTitle', { due: cell.due, est: hours(cell.estimated), un: cell.unestimated })}>{cell.due}{cell.estimated ? <small>{hours(cell.estimated)}</small> : null}{cell.overloaded ? <span className="sr-only">{t('sy.workload.over')}</span> : null}</td>)}<td>{person.estimated.capacityMinutesPerWeek !== null ? hours(person.estimated.capacityMinutesPerWeek) : <span className="dc-muted">{t('sy.workload.notSet')}</span>}</td></tr>)}</tbody></table></div> : <EmptyState compact title={t('sy.workload.none')} />}
      </Panel>
      <div className="sy-columns">
        {data.data.people.map((person) => <Panel key={person.userId} title={person.name} subtitle={person.role.toLowerCase()}>
          <div className="sy-facts">
            <Fact label={t('sy.workload.open')} value={person.estimated.openTasks} basis="estimated" />
            <Fact label={t('sy.workload.overdue')} value={person.estimated.overdue} basis="estimated" />
            <Fact label={t('sy.workload.estimatedWork')} value={hours(person.estimated.estimatedMinutes)} basis="estimated" />
            <Fact label={t('sy.workload.unestimated')} value={person.estimated.unestimated} basis="estimated" />
            <Fact label={t('sy.workload.completed')} value={person.measured.completedLast4Weeks} basis="measured" />
            <Fact label={t('sy.workload.focused')} value={hours(person.measured.focusMinutesLast4Weeks)} basis="measured" />
          </div>
        </Panel>)}
      </div>
      {data.data.concentrations.length ? <Panel title={t('sy.workload.crowded')}><ul className="dc-history">{data.data.concentrations.map((item) => <li key={item.assigneeId + item.day}><span>{day(item.day)}</span><p>{t('sy.workload.crowdedLine', { name: item.name, n: item.count })}</p></li>)}</ul></Panel> : null}
      <Panel title={t('sy.workload.forecast')} subtitle={t('sy.workload.forecastHelp', { n: data.data.unassigned })}>
        <ul className="sy-bars">{data.data.forecast.map((week) => { const max = Math.max(1, ...data.data!.forecast.map((item) => item.due)); return <li key={week.week}><span>{day(week.week)}</span><i style={{ inlineSize: `${(week.due / max) * 100}%` }} aria-hidden="true" /><b>{week.due}</b>{week.estimatedMinutes ? <small>{hours(week.estimatedMinutes)}</small> : null}</li>; })}</ul>
      </Panel>
      {data.data.projects.length ? <Panel title={t('sy.workload.byProject')}><div className="sy-table-wrap"><table className="sy-table"><thead><tr><th scope="col">{t('sy.project')}</th>{data.data.weeks.map((week) => <th key={week} scope="col">{day(week)}</th>)}</tr></thead><tbody>{data.data.projects.slice(0, 20).map((project) => <tr key={project.projectId}><th scope="row">{project.name}</th>{project.weeks.map((cell) => <td key={cell.week}>{cell.due || ''}</td>)}</tr>)}</tbody></table></div></Panel> : null}
      {data.data.people.some((person) => person.estimated.capacityMinutesPerWeek === null) ? <p className="dc-muted"><Pill tone="neutral">{t('sy.workload.tip')}</Pill> {t('sy.workload.tipText')}</p> : null}
    </> : null}
  </div>;
}
