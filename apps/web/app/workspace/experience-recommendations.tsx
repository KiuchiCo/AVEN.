'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { track } from '../experience/shared';
import '../experience/experience.css';
import { useT } from '../i18n';
import { useExperience } from './experience-context';
import { useWorkspaceApi } from './use-api';

type Widget = { widget: string; reason: string };
type Dashboard = { id: string; version: number; isHome: boolean; canEdit: boolean; scope: string; layout: { id: string; widget: string; x: number; y: number; w: number; h: number }[] };

/** "learningForecast" → "Learning forecast": the catalogue's keys read well enough as names. */
const widgetName = (key: string) => key.replace(/([A-Z])/g, ' $1').toLowerCase().replace(/^./, (first) => first.toUpperCase());

/**
 * Optional suggestions with their reasons. Adding a widget is the person's click and only appends to a dashboard; nothing is moved or
 * removed, and the dashboard side saves it through its own versioned API.
 */
export function Recommendations({ compact = false }: Readonly<{ compact?: boolean }>) {
  const t = useT();
  const experience = useExperience();
  const { call, readOnly } = useWorkspaceApi();
  const [widgets, setWidgets] = useState<Widget[]>([]);
  const [notice, setNotice] = useState('');
  const data = experience?.data;
  const version = data?.version;

  useEffect(() => {
    let live = true;
    call<{ recommendations: Widget[] }>('/experience/recommendations').then((found) => { if (live) setWidgets(found.recommendations ?? []); }, () => undefined);
    return () => { live = false; };
  }, [call, version]);

  if (!experience || !data?.config.personalised) return null;
  const dismissed = data.profile?.dismissed ?? [];
  const features = data.config.recommended.filter((item) => !dismissed.includes(`feature.${item.feature}`));
  const shown = widgets.filter((item) => !dismissed.includes(`widget.${item.widget}`)).slice(0, compact ? 3 : 8);
  if (!features.length && !shown.length) return null;
  const fail = (reason: unknown) => setNotice(reason instanceof Error ? reason.message : t('exp.failed'));
  const dismiss = (id: string) => { track('recommendation_dismissed', data.config.audience, '/workspace'); experience.dismiss(id).catch(fail); };

  async function add(widget: string) {
    const { dashboards } = await call<{ dashboards: Dashboard[] }>('/dashboards');
    const target = dashboards.find((item) => item.isHome && item.canEdit) ?? dashboards.find((item) => item.canEdit && item.scope === 'PERSONAL');
    const entry = { id: crypto.randomUUID(), widget, x: 0, y: Math.min(600, Math.max(0, ...(target?.layout ?? []).map((item) => item.y + item.h))) };
    if (target) await call(`/dashboards/${target.id}`, { method: 'PATCH', body: { layout: [...target.layout, entry], version: target.version } });
    else await call('/dashboards', { method: 'POST', body: { name: t('exp.forYou'), layout: [entry] } });
    setWidgets((current) => current.filter((item) => item.widget !== widget));
    track('recommendation_accepted', data!.config.audience, '/workspace');
    setNotice(t('exp.added'));
  }

  return <section className="xp-panel" aria-label={t('exp.forYou')}>
    <div className="xp-row"><h2>{t('exp.forYou')}</h2>{compact ? <button type="button" className="xp-link" onClick={() => experience.dismiss('home').catch(fail)}>{t('exp.dismiss')}</button> : null}</div>
    <ul>{features.slice(0, compact ? 3 : 5).map((item) => <li key={item.feature}>
      <span><Link className="xp-link" href={item.href} onClick={() => track('feature_opened', data.config.audience, '/workspace')}>{item.label}</Link> <small>{item.reason}</small></span>
      {compact ? null : <button type="button" className="xp-link" onClick={() => dismiss(`feature.${item.feature}`)}>{t('exp.dismiss')}</button>}
    </li>)}</ul>
    {shown.length ? <>
      <h3>{t('exp.widgets')}</h3>
      <ul>{shown.map((item) => <li key={item.widget}>
        <span>{widgetName(item.widget)} <small>{item.reason}</small></span>
        {readOnly ? null : <button type="button" className="xp-btn" onClick={() => add(item.widget).catch(fail)}>{t('exp.add')}</button>}
        <button type="button" className="xp-link" onClick={() => dismiss(`widget.${item.widget}`)}>{t('exp.dismiss')}</button>
      </li>)}</ul>
    </> : null}
    {notice ? <p role="status">{notice}</p> : null}
  </section>;
}
