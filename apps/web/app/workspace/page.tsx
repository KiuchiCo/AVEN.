'use client';

import { useState } from 'react';
import { useT } from '../i18n';
import { DashboardWorkspace } from './dashboard-builder/dashboard-workspace';
import { HomeDashboard, HomeIntelligence } from './home-dashboard';
import { useLoad } from './intelligence/hub';

/** Home is the standard page until a person makes their own: then it is their dashboard builder, opening on the one chosen as Home. */
export default function WorkspaceHomePage() {
  const t = useT();
  const choice = useLoad<{ homeId: string | null }>('/dashboards');
  const [made, setMade] = useState(false);
  if (choice.loading) return <div className="ds-skeleton" aria-busy="true" aria-label={t('home.loading')}><i /><i /><i /></div>;
  if (!made && !choice.data?.homeId) return <HomeDashboard onCustomised={() => { setMade(true); choice.reload(); }} />;
  return <section className="home" aria-label={t('home.aria')}>
    <div className="home__main"><div className="dc-page"><DashboardWorkspace startEditing={made} onHomeChanged={() => { setMade(false); choice.reload(); }} /></div></div>
    <HomeIntelligence />
  </section>;
}
