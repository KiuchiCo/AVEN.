'use client';

import Link from 'next/link';
import { useRef, useState } from 'react';
import { useFlip } from '../../motion/use-flip';
import { useT } from '../../../i18n';
import type { Key } from '../../../i18n/en';
import { EmptyState, PageHeader, Panel, Pill, PillTabs } from '../../ui';
import { useWorkspaceSession } from '../../workspace-shell';
import { HubNav, Status, day, useAction, useLoad } from '../hub';

type Insight = { key: string; category: string; priority: number; level: 'high' | 'medium' | 'low'; title: string; explanation: string; sources: { type: string; id: string; title: string; href: string | null }[]; dates: { label: string; date: string }[]; projects: { id: string; name: string }[]; action: { label: string; href: string }; evidence: string; rating: string | null };
type Brief = { insights: Insight[]; hiddenCount: number; counts: Record<string, number>; generatedAt: string; frequency: string };
type Prefs = { frequency: string; categories: string[]; allCategories: string[]; scopes: string[] };
const tones = { high: 'red', medium: 'amber', low: 'neutral' } as const;

/** Pulse: today's or this week's insights for you, a project, your team or the workspace, each explained, sourced and actionable. */
export function PulseView() {
  const t = useT();
  const { workspace } = useWorkspaceSession();
  const [scope, setScope] = useState('PERSONAL');
  const [period, setPeriod] = useState<'DAILY' | 'WEEKLY'>('DAILY');
  const [projectId, setProjectId] = useState('');
  const [showPrefs, setShowPrefs] = useState(false);
  const prefs = useLoad<Prefs>('/pulse/preferences');
  const projects = useLoad<{ id: string; name: string }[]>(scope === 'PROJECT' ? '/projects' : null);
  const path = scope === 'PROJECT' && !projectId ? null : `/pulse?scope=${scope}&period=${period}${scope === 'PROJECT' ? `&projectId=${projectId}` : ''}`;
  const brief = useLoad<Brief>(path);
  const action = useAction();
  const list = useRef<HTMLUListElement>(null);
  useFlip(list, (brief.data?.insights ?? []).map((insight) => insight.key).join());
  const respond = (insight: Insight, body: Record<string, unknown>) => void action.run((call) => call('/pulse/feedback', { method: 'POST', body: { key: insight.key, evidence: insight.evidence, ...body } }), brief.reload);
  const savePrefs = (next: Partial<Prefs>) => void action.run((call) => call('/pulse/preferences', { method: 'PUT', body: { frequency: next.frequency ?? prefs.data?.frequency, categories: next.categories ?? prefs.data?.categories ?? [] } }), () => { prefs.reload(); brief.reload(); });
  const scopes = (prefs.data?.scopes ?? ['PERSONAL', 'PROJECT']).map((key) => ({ key, label: t(`sy.pulse.scope.${key}` as Key) }));

  return <div className="dc-page mo-comms sy-page sy-page--pulse">
    <HubNav />
    <PageHeader eyebrow={workspace.name} title={t('sy.pulse.title')} description={t('sy.pulse.lead')}>
      <button type="button" className="rd-btn rd-btn--soft" aria-expanded={showPrefs} onClick={() => setShowPrefs((open) => !open)}>{t('sy.pulse.settings')}</button>
    </PageHeader>
    <div className="sy-toolbar">
      <PillTabs label={t('sy.pulse.scope')} items={scopes} value={scope} onChange={setScope} />
      <PillTabs label={t('sy.pulse.period')} size="small" items={[{ key: 'DAILY', label: t('sy.pulse.daily') }, { key: 'WEEKLY', label: t('sy.pulse.weekly') }]} value={period} onChange={(value) => setPeriod(value as 'DAILY' | 'WEEKLY')} />
      {scope === 'PROJECT' ? <label className="sy-inline">{t('sy.project')}<select value={projectId} onChange={(event) => setProjectId(event.target.value)}><option value="">{t('sy.choose')}</option>{(projects.data ?? []).map((project) => <option key={project.id} value={project.id}>{project.name}</option>)}</select></label> : null}
    </div>
    {showPrefs && prefs.data ? <Panel title={t('sy.pulse.settings')} subtitle={t('sy.pulse.settingsLead')}>
      <fieldset className="sy-checks" disabled={action.busy}>
        <legend>{t('sy.pulse.frequency')}</legend>
        {['DAILY', 'WEEKLY', 'OFF'].map((value) => <label key={value}><input type="radio" name="freq" checked={prefs.data!.frequency === value} onChange={() => savePrefs({ frequency: value })} />{t(`sy.pulse.freq.${value}` as Key)}</label>)}
      </fieldset>
      <fieldset className="sy-checks" disabled={action.busy}>
        <legend>{t('sy.pulse.categories')}</legend>
        {prefs.data.allCategories.map((category) => { const on = !prefs.data!.categories.length || prefs.data!.categories.includes(category); return <label key={category}><input type="checkbox" checked={on} onChange={(event) => { const all = prefs.data!.categories.length ? prefs.data!.categories : prefs.data!.allCategories; savePrefs({ categories: event.target.checked ? [...new Set([...all, category])] : all.filter((item) => item !== category) }); }} />{t(`sy.cat.${category}` as Key)}</label>; })}
      </fieldset>
    </Panel> : null}
    <Status error={brief.error || action.error} loading={brief.loading} />
    {scope === 'PROJECT' && !projectId ? <p className="dc-muted">{t('sy.pulse.pickProject')}</p> : null}
    {brief.data ? (brief.data.insights.length === 0 ? <EmptyState art="check" title={t('sy.pulse.clear')} text={t('sy.pulse.clearText')} /> : <ul ref={list} className="sy-cards">
      {brief.data.insights.map((insight) => <li key={insight.key} data-flip-key={insight.key} className={`sy-card sy-card--${insight.level}`}>
        <div className="sy-card-head"><Pill tone={tones[insight.level]}>{t(`sy.level.${insight.level}` as Key)} · {insight.priority}</Pill><span className="dc-type">{t(`sy.cat.${insight.category}` as Key)}</span>{insight.dates.map((item) => <span key={item.label} className="dc-muted">{item.label} {day(item.date)}</span>)}</div>
        <h3>{insight.title}</h3>
        <p>{insight.explanation}</p>
        {insight.sources.length || insight.projects.length ? <p className="sy-sources"><span>{t('sy.sources')}:</span> {[...insight.sources.map((source) => source.href ? <Link key={source.type + source.id} href={source.href}>{source.title}</Link> : <span key={source.type + source.id}>{source.title}</span>), ...insight.projects.map((project) => <Link key={project.id} href={`/workspace/projects/${project.id}`}>{project.name}</Link>)]}</p> : null}
        <div className="sy-card-actions">
          <Link className="rd-btn rd-btn--small" href={insight.action.href}>{insight.action.label}</Link>
          {action.readOnly ? null : <>
            <button type="button" className="rd-btn rd-btn--soft rd-btn--small" disabled={action.busy} onClick={() => respond(insight, { state: 'DONE' })}>{t('sy.done')}</button>
            <button type="button" className="rd-btn rd-btn--soft rd-btn--small" disabled={action.busy} onClick={() => respond(insight, { state: 'SNOOZED', days: 1 })}>{t('sy.snooze')}</button>
            <button type="button" className="rd-btn rd-btn--soft rd-btn--small" disabled={action.busy} onClick={() => respond(insight, { state: 'DISMISSED' })}>{t('sy.dismiss')}</button>
          </>}
          <span className="sy-rate" role="group" aria-label={t('sy.pulse.useful')}>
            <button type="button" aria-pressed={insight.rating === 'HELPFUL'} disabled={action.busy} onClick={() => respond(insight, { rating: insight.rating === 'HELPFUL' ? null : 'HELPFUL' })}>{t('sy.helpful')}</button>
            <button type="button" aria-pressed={insight.rating === 'NOT_HELPFUL'} disabled={action.busy} onClick={() => respond(insight, { rating: insight.rating === 'NOT_HELPFUL' ? null : 'NOT_HELPFUL' })}>{t('sy.notHelpful')}</button>
          </span>
        </div>
      </li>)}
    </ul>) : null}
    {brief.data?.hiddenCount ? <p className="dc-muted">{t('sy.pulse.hidden', { n: brief.data.hiddenCount })}</p> : null}
    <details className="rr-how"><summary>{t('sy.pulse.how')}</summary><p>{t('sy.pulse.howText')}</p></details>
  </div>;
}
