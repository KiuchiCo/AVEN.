'use client';

import Link from 'next/link';
import { useState } from 'react';
import { useT } from '../../../i18n';
import type { Key } from '../../../i18n/en';
import { EmptyState, PageHeader, Panel, Pill } from '../../ui';
import { Status, day, useAction, useLoad } from '../../intelligence/hub';

type Person = { userId: string; name: string; email: string; role: string; lastActive: string | null; inactive: boolean };
type Report = {
  alerts: { key: string; severity: 'high' | 'medium' | 'low'; title: string; detail: string; href: string }[];
  permissions: { byRole: Record<string, number>; people: Person[]; pendingInvites: { id: string; email: string; role: string; createdAt: string }[]; teamOnlyProjects: number; policy: Record<string, string>; rolePermissionsAvailable: boolean };
  access: { inactive: Person[]; clientSpaces: { id: string; name: string; outsiders: number }[]; publicLinks: { id: string; document: { id: string; title: string }; createdAt: string; expiresAt: string | null }[] };
  activity: { actions: { source: string; status: string; count: number }[]; workflowRuns: Record<string, number>; agentRuns: { kind: string; status: string; count: number; credits: number }[]; credits: { byPerson: { name: string; credits: number }[]; byPurpose: { purpose: string; credits: number }[] }; enabledWorkflows: number; webhookWorkflows: number; outboundWorkflows: number };
  documentHistory: { available: boolean; entries: { id: string; entityId: string; message: string; createdAt: string; actor: { displayName: string } }[] | null; note: string };
  policies: { ai: Record<string, boolean | number | null>; retention: Record<string, number>; retentionCovers: string[] };
  health: { plan: string; usage: Record<string, number>; limits: Record<string, number | null> };
  sessions: { note: string; href: string };
  exports: { key: string; label: string; href: string; available?: boolean }[];
};
const tones = { high: 'red', medium: 'amber', low: 'neutral' } as const;
const retentionKeys = ['systemEventsDays', 'agentRunsDays', 'commandRunsDays', 'pulseDigestsDays', 'integrationLogDays'] as const;

/** The Governance Centre: access and permission reviews, AI and automation activity, policies, retention, export, alerts and health. */
export default function GovernancePage() {
  const t = useT();
  const report = useLoad<Report>('/governance');
  const action = useAction();
  const [edits, setRetention] = useState<Record<string, number> | null>(null);
  const retention = edits ?? report.data?.policies.retention ?? {};
  const download = () => void action.run((call) => call<unknown>('/governance/export'), (data) => { const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' })); const link = document.createElement('a'); link.href = url; link.download = 'aven-workspace-export.json'; link.click(); URL.revokeObjectURL(url); });
  if (report.error) return <div className="dc-page mo-comms"><PageHeader title={t('sy.gov.title')} description={t('sy.gov.lead')} /><EmptyState title={t('sy.gov.adminsOnly')} text={report.error} /></div>;
  const data = report.data;
  return <div className="dc-page mo-comms">
    <PageHeader title={t('sy.gov.title')} description={t('sy.gov.lead')} />
    <Status error={action.error} notice={action.notice} loading={report.loading} />
    {data ? <>
      <Panel title={t('sy.gov.alerts')} subtitle={t('sy.gov.alertsHelp')}>{data.alerts.length ? <ul className="dc-impacts">{data.alerts.map((alert) => <li key={alert.key}><div className="dc-impact-head"><Pill tone={tones[alert.severity]}>{t(`sy.level.${alert.severity === 'medium' ? 'medium' : alert.severity}` as Key)}</Pill><Link href={alert.href}>{alert.title}</Link></div><p>{alert.detail}</p></li>)}</ul> : <p className="dc-muted">{t('sy.gov.noAlerts')}</p>}</Panel>
      <div className="sy-columns">
        <Panel title={t('sy.gov.permissions')}>
          <div className="sy-facts">{Object.entries(data.permissions.byRole).map(([role, count]) => <div key={role} className="sy-fact"><span>{role.toLowerCase()}</span><strong>{count}</strong></div>)}<div className="sy-fact"><span>{t('sy.gov.teamOnly')}</span><strong>{data.permissions.teamOnlyProjects}</strong></div></div>
          <p className="dc-muted">{t('sy.gov.policy')}: {Object.entries(data.permissions.policy).map(([key, level]) => `${key} → ${level.toLowerCase()}`).join(' · ')}{data.permissions.rolePermissionsAvailable ? '' : ` (${t('sy.gov.planNote')})`}</p>
          {data.permissions.pendingInvites.length ? <><h3>{t('sy.gov.invites')}</h3><ul className="dc-history">{data.permissions.pendingInvites.map((invite) => <li key={invite.id}><span>{day(invite.createdAt)} · {invite.role.toLowerCase()}</span><p>{invite.email}</p></li>)}</ul></> : null}
          <Link className="rd-btn rd-btn--soft rd-btn--small" href="/workspace/members">{t('sy.gov.manageMembers')}</Link>
        </Panel>
        <Panel title={t('sy.gov.access')}>
          <h3>{t('sy.gov.inactive')}</h3>{data.access.inactive.length ? <ul className="dc-history">{data.access.inactive.map((person) => <li key={person.userId}><span>{person.role.toLowerCase()} · {person.lastActive ? day(person.lastActive) : t('sy.gov.never')}</span><p>{person.name}</p></li>)}</ul> : <p className="dc-muted">{t('sy.gov.allActive')}</p>}
          <h3>{t('sy.gov.links')}</h3>{data.access.publicLinks.length ? <ul className="dc-history">{data.access.publicLinks.map((link) => <li key={link.id}><span>{day(link.createdAt)}{link.expiresAt ? ` → ${day(link.expiresAt)}` : ` · ${t('sy.gov.noExpiry')}`}</span><p><Link href={`/workspace/documents/${link.document.id}`}>{link.document.title}</Link></p></li>)}</ul> : <p className="dc-muted">{t('sy.gov.noLinks')}</p>}
          <h3>{t('sy.gov.spaces')}</h3>{data.access.clientSpaces.length ? <ul className="dc-history">{data.access.clientSpaces.map((space) => <li key={space.id}><p>{space.name} · {t('sy.gov.outsiders', { n: space.outsiders })}</p></li>)}</ul> : <p className="dc-muted">{t('sy.gov.noSpaces')}</p>}
        </Panel>
      </div>
      <Panel title={t('sy.gov.activity')} subtitle={t('sy.gov.last30')}>
        <div className="sy-facts"><div className="sy-fact"><span>{t('sy.gov.workflows')}</span><strong>{data.activity.enabledWorkflows}</strong></div><div className="sy-fact"><span>{t('sy.gov.inbound')}</span><strong>{data.activity.webhookWorkflows}</strong></div><div className="sy-fact"><span>{t('sy.gov.outbound')}</span><strong>{data.activity.outboundWorkflows}</strong></div>{Object.entries(data.activity.workflowRuns).map(([status, count]) => <div key={status} className="sy-fact"><span>{t('sy.gov.runs')} {status.toLowerCase()}</span><strong>{count}</strong></div>)}</div>
        <div className="sy-table-wrap"><table className="sy-table"><thead><tr><th scope="col">{t('sy.gov.source')}</th><th scope="col">{t('sy.status')}</th><th scope="col">{t('sy.gov.count')}</th></tr></thead><tbody>{data.activity.actions.map((row) => <tr key={row.source + row.status}><td>{row.source.toLowerCase()}</td><td>{row.status.toLowerCase()}</td><td>{row.count}</td></tr>)}{data.activity.agentRuns.map((row) => <tr key={row.kind + row.status}><td>{t('sy.gov.aiRun')} {row.kind.toLowerCase()}</td><td>{row.status.toLowerCase()}</td><td>{row.count} · {row.credits} {t('sy.credits')}</td></tr>)}</tbody></table></div>
        <p className="dc-muted">{t('sy.gov.creditsBy')}: {data.activity.credits.byPerson.map((row) => `${row.name} ${row.credits}`).join(' · ') || '—'}</p>
      </Panel>
      <Panel title={t('sy.gov.documents')} subtitle={data.documentHistory.note}>{data.documentHistory.available ? <ul className="dc-history">{(data.documentHistory.entries ?? []).map((entry) => <li key={entry.id}><span>{new Date(entry.createdAt).toLocaleString()}</span><p>{entry.actor.displayName} {entry.message}</p></li>)}</ul> : <p className="dc-muted">{t('sy.gov.auditPlan')}</p>}</Panel>
      <div className="sy-columns">
        <Panel title={t('sy.gov.policies')}>
          <ul className="dc-history">{Object.entries(data.policies.ai).map(([key, value]) => <li key={key}><p>{key}: <strong>{value === null ? '—' : String(value)}</strong></p></li>)}</ul>
          <Link className="rd-btn rd-btn--soft rd-btn--small" href="/workspace/approvals">{t('sy.gov.editAi')}</Link>
          <form className="dc-form" onSubmit={(event) => { event.preventDefault(); void action.run((call) => call('/governance/retention', { method: 'PUT', body: Object.fromEntries(retentionKeys.map((key) => [key, Number(retention[key])])) }), () => { action.setNotice(t('sy.saved')); report.reload(); }); }}>
            <h3>{t('sy.gov.retention')}</h3><p className="dc-muted">{t('sy.gov.retentionHelp', { list: data.policies.retentionCovers.join(', ') })}</p>
            <div className="dc-form-row">{retentionKeys.map((key) => <label key={key}>{t(`sy.gov.ret.${key}` as Key)}<input type="number" min={7} max={3650} value={retention[key] ?? ''} onChange={(event) => setRetention({ ...retention, [key]: Number(event.target.value) })} /></label>)}</div>
            <button className="rd-btn" type="submit" disabled={action.busy}>{t('sy.save')}</button>
          </form>
        </Panel>
        <Panel title={t('sy.gov.health')} subtitle={t('sy.gov.plan', { plan: data.health.plan })}>
          <ul className="dc-history">{Object.entries(data.health.usage).map(([key, value]) => <li key={key}><p>{key}: <strong>{value}</strong>{data.health.limits[key] !== undefined ? ` / ${data.health.limits[key] ?? '∞'}` : ''}</p></li>)}</ul>
          <h3>{t('sy.gov.sessions')}</h3><p className="dc-muted">{data.sessions.note}</p><Link className="rd-btn rd-btn--soft rd-btn--small" href={data.sessions.href}>{t('sy.gov.openSecurity')}</Link>
          <h3>{t('sy.gov.export')}</h3>
          <div className="sy-card-actions"><button type="button" className="rd-btn rd-btn--small" disabled={action.busy} onClick={download}>{t('sy.gov.exportWorkspace')}</button><Link className="rd-btn rd-btn--soft rd-btn--small" href="/workspace/settings/audit">{t('sy.gov.auditLog')}</Link></div>
        </Panel>
      </div>
    </> : null}
  </div>;
}
