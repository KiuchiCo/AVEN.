'use client';

import { useState } from 'react';
import { useT } from '../../i18n';
import { Panel, Pill } from '../ui';
import { Status, useAction, useLoad } from '../intelligence/hub';

type Template = { key: string; name: string; description: string; trigger: string };
type Suggestion = { id: string; title: string; reason: string; evidence: { titles: string[] } };
type Version = { id: string; version: number; name: string; note: string | null; createdAt: string };
type TestStep = { id: string; type: string; outcome: string; detail: string };

/** Adaptive automations around the builder: templates, suggestions from your own history (never switched on by themselves), version history, test runs and webhook addresses. */
export function AutomationExtras() {
  const t = useT();
  const action = useAction();
  const templates = useLoad<Template[]>('/workflows/templates');
  const suggestions = useLoad<Suggestion[]>('/workflows/suggestions');
  const workflows = useLoad<{ id: string; name: string; trigger: { type: string }; canManage: boolean }[]>('/workflows');
  const [selected, setSelected] = useState('');
  const versions = useLoad<Version[]>(selected ? `/workflows/${selected}/versions` : null);
  const [test, setTest] = useState<{ steps: TestStep[]; note: string; sample: boolean } | null>(null);
  const [hook, setHook] = useState('');
  const chosen = workflows.data?.find((item) => item.id === selected);
  const refresh = () => { workflows.reload(); suggestions.reload(); };

  return <div className="sy-columns">
    <Panel title={t('sy.auto.templates')} subtitle={t('sy.auto.templatesHelp')}>
      <ul className="dc-links">{(templates.data ?? []).map((template) => <li key={template.key}><span><strong>{template.name}</strong><br /><small className="dc-muted">{template.description}</small></span>{action.readOnly ? null : <button type="button" className="rd-btn rd-btn--soft rd-btn--small" disabled={action.busy} onClick={() => void action.run((call) => call(`/workflows/templates/${template.key}`, { method: 'POST', body: {} }), () => { action.setNotice(t('sy.auto.installed')); refresh(); })}>{t('sy.auto.use')}</button>}</li>)}</ul>
    </Panel>
    <Panel title={t('sy.auto.suggestions')} subtitle={t('sy.auto.suggestionsHelp')} actions={action.readOnly ? undefined : <button type="button" className="rd-btn rd-btn--soft rd-btn--small" disabled={action.busy} onClick={() => void action.run((call) => call<{ created: number }>('/workflows/suggestions/detect', { method: 'POST' }), (result) => { action.setNotice(t('sy.auto.found', { n: result.created })); suggestions.reload(); })}>{t('sy.auto.look')}</button>}>
      {suggestions.data?.length ? <ul className="dc-impacts">{suggestions.data.map((item) => <li key={item.id}><div className="dc-impact-head"><Pill tone="bronze">{t('sy.auto.suggested')}</Pill><strong>{item.title}</strong></div><p>{item.reason}</p><p className="dc-muted">{item.evidence.titles.slice(0, 4).join(' · ')}</p>{action.readOnly ? null : <div className="dc-impact-actions"><button type="button" className="rd-btn rd-btn--small" disabled={action.busy} onClick={() => void action.run((call) => call(`/workflows/suggestions/${item.id}`, { method: 'POST', body: { decision: 'accept' } }), () => { action.setNotice(t('sy.auto.accepted')); refresh(); })}>{t('sy.auto.create')}</button><button type="button" className="rd-btn rd-btn--soft rd-btn--small" disabled={action.busy} onClick={() => void action.run((call) => call(`/workflows/suggestions/${item.id}`, { method: 'POST', body: { decision: 'dismiss' } }), refresh)}>{t('sy.dismiss')}</button></div>}</li>)}</ul> : <p className="dc-muted">{t('sy.auto.noSuggestions')}</p>}
    </Panel>
    <Panel title={t('sy.auto.tools')} subtitle={t('sy.auto.toolsHelp')}>
      <label className="sy-inline">{t('sy.auto.workflow')}<select value={selected} onChange={(event) => { setSelected(event.target.value); setTest(null); setHook(''); }}><option value="">{t('sy.choose')}</option>{(workflows.data ?? []).map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label>
      {chosen ? <>
        <div className="sy-card-actions">
          <button type="button" className="rd-btn rd-btn--soft rd-btn--small" disabled={action.busy} onClick={() => void action.run((call) => call<{ steps: TestStep[]; note: string; sample: boolean }>(`/workflows/${chosen.id}/test`, { method: 'POST', body: {} }), setTest)}>{t('sy.auto.test')}</button>
          {chosen.trigger.type === 'webhook' && chosen.canManage ? <button type="button" className="rd-btn rd-btn--soft rd-btn--small" disabled={action.busy} onClick={() => { if (window.confirm(t('sy.auto.hookConfirm'))) void action.run((call) => call<{ path: string; note: string }>(`/workflows/${chosen.id}/webhook`, { method: 'POST' }), (result) => setHook(`${process.env.NEXT_PUBLIC_API_BASE_URL?.replace(/\/api\/v1\/?$/, '') ?? ''}${result.path}`)); }}>{t('sy.auto.hook')}</button> : null}
        </div>
        {hook ? <p className="sy-notice"><code>{hook}</code><br />{t('sy.auto.hookNote')}</p> : null}
        {test ? <><p className="dc-muted">{test.note}{test.sample ? ` ${t('sy.auto.sample')}` : ''}</p><ol className="sy-steps">{test.steps.map((step, index) => <li key={index}><strong>{step.id}</strong> <span className="dc-muted">{step.outcome}</span><p>{step.detail}</p></li>)}</ol></> : null}
        <h3>{t('sy.auto.versions')}</h3>
        {versions.data?.length ? <ul className="dc-history">{versions.data.map((version) => <li key={version.id}><span>v{version.version} · {new Date(version.createdAt).toLocaleString()}{version.note ? ` · ${version.note}` : ''}</span><p>{version.name}</p>{chosen.canManage ? <button type="button" className="rd-btn rd-btn--soft rd-btn--small" disabled={action.busy} onClick={() => void action.run((call) => call(`/workflows/${chosen.id}/versions/${version.version}/restore`, { method: 'POST' }), () => { action.setNotice(t('sy.auto.restored', { n: version.version })); versions.reload(); workflows.reload(); })}>{t('sy.restore')}</button> : null}</li>)}</ul> : <p className="dc-muted">{t('sy.auto.noVersions')}</p>}
      </> : null}
      <Status error={action.error} notice={action.notice} />
    </Panel>
  </div>;
}
