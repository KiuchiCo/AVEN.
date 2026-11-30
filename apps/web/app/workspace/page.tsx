'use client';

import Link from 'next/link';
import { useT } from '../i18n';
import { HomeDashboard } from './home-dashboard';
import { useAction, useLoad } from './intelligence/hub';
import { DashboardGrid, type LayoutItem } from './intelligence/dashboards/widgets';

type Dashboards = { homeId: string | null; dashboards: { id: string; name: string; layout: LayoutItem[] }[] };

/** Home is the standard dashboard, or the Command Dashboard a person chose as their Home. */
export default function WorkspaceHomePage() {
  const t = useT();
  const choice = useLoad<Dashboards>('/dashboards');
  const action = useAction();
  const home = choice.data?.homeId ? choice.data.dashboards.find((item) => item.id === choice.data!.homeId) : null;
  if (choice.loading) return <div className="ds-skeleton" aria-busy="true" aria-label={t('home.loading')}><i /><i /><i /></div>;
  if (!home) return <HomeDashboard />;
  return <section className="dc-page" aria-label={home.name}>
    <header className="home-hero"><div><h1>{home.name}</h1><p className="home-hero__sub">{t('sy.dash.homeSub')}</p></div>
      <div className="sy-card-actions"><Link className="rd-btn rd-btn--soft rd-btn--small" href="/workspace/intelligence/dashboards">{t('sy.dash.arrange')}</Link><button type="button" className="rd-btn rd-btn--soft rd-btn--small" disabled={action.busy} onClick={() => void action.run((call) => call('/dashboards/home', { method: 'PUT', body: { dashboardId: null } }), choice.reload)}>{t('sy.dash.standard')}</button></div>
    </header>
    <DashboardGrid layout={home.layout} />
  </section>;
}
