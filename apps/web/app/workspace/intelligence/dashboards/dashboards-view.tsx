'use client';

import { DashboardWorkspace } from '../../dashboard-builder/dashboard-workspace';
import { HubNav } from '../hub';

/** The dashboard builder under Intelligence; Home opens the one chosen as Home. */
export function DashboardsView() {
  return <div className="dc-page sy-page sy-page--dashboards">
    <HubNav />
    <DashboardWorkspace />
  </div>;
}
