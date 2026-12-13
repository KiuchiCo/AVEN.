'use client';

import Link from 'next/link';
import { useT } from '../../../i18n';
import type { Key } from '../../../i18n/en';
import { PageHeader, Panel, Pill } from '../../ui';
import { Status, time, useLoad } from '../../intelligence/hub';

type Provider = { key: string; name: string; category: string; status: 'AVAILABLE' | 'NEEDS_CONFIGURATION' | 'NOT_BUILT'; scopes: string[]; maps: string[]; triggers: string[]; needs?: string; connectHref?: string };
type Connection = { id: string; providerKey: string; accountEmail: string; status: string; health: string; scopes: string | null; lastSyncedAt: string | null; lastError: string | null; failureCount: number; mapping: { shareEvents: boolean; pushEnabled: boolean }; connectedBy: { displayName: string }; _count: { importedEvents: number; links: number }; reconnectHref: string };
type Hub = { providers: Provider[]; connections: Connection[]; webhooks: { id: string; name: string; enabled: boolean }[]; logs: { id: string; provider: string; kind: string; status: string; message: string; createdAt: string }[]; scope: string; conflictRule: string };
const statusTone = { AVAILABLE: 'green', NEEDS_CONFIGURATION: 'amber', NOT_BUILT: 'neutral' } as const;
const healthTone = (health: string) => (health === 'HEALTHY' ? 'green' : health === 'NEEDS_RECONNECT' ? 'red' : 'amber');

/** The Integration Hub: what AVEN can connect to (and what it cannot yet), each connection's health, mapping, logs and reconnect. */
export default function IntegrationsPage() {
  const t = useT();
  const hub = useLoad<Hub>('/integrations');
  return <div className="dc-page mo-comms">
    <PageHeader title={t('sy.int.title')} description={t('sy.int.lead')} />
    <Status error={hub.error} loading={hub.loading} />
    {hub.data ? <>
      <Panel title={t('sy.int.connections')} subtitle={hub.data.scope === 'workspace' ? t('sy.int.allConnections') : t('sy.int.yourConnections')}>
        {hub.data.connections.length ? <ul className="dc-impacts">{hub.data.connections.map((connection) => <li key={connection.id}>
          <div className="dc-impact-head"><strong>{hub.data!.providers.find((provider) => provider.key === connection.providerKey)?.name} · {connection.accountEmail}</strong><Pill tone={healthTone(connection.health)}>{t(`sy.int.health.${connection.health}` as Key)}</Pill></div>
          <p>{t('sy.int.lastSync')}: {connection.lastSyncedAt ? time(connection.lastSyncedAt) : '—'} · {t('sy.int.imported', { n: connection._count.importedEvents })} · {t('sy.int.by', { name: connection.connectedBy.displayName })}</p>
          <p>{t('sy.int.mapping')}: {connection.mapping.shareEvents ? t('sy.int.shared') : t('sy.int.private')} · {connection.mapping.pushEnabled ? t('sy.int.twoWay') : t('sy.int.oneWay')}</p>
          {connection.scopes ? <p className="dc-muted">{t('sy.int.scopes')}: {connection.scopes}</p> : null}
          {connection.lastError ? <p className="form-error">{connection.lastError}</p> : null}
          <div className="dc-impact-actions"><Link className="rd-btn rd-btn--soft rd-btn--small" href={connection.reconnectHref}>{connection.health === 'NEEDS_RECONNECT' ? t('sy.int.reconnect') : t('sy.int.manage')}</Link></div>
        </li>)}</ul> : <p className="dc-muted">{t('sy.int.none')}</p>}
        <p className="dc-muted">{hub.data.conflictRule}</p>
      </Panel>
      <Panel title={t('sy.int.registry')} subtitle={t('sy.int.registryHelp')}>
        <ul className="sy-presets">{hub.data.providers.map((provider) => <li key={provider.key}>
          <div className="sy-card-head"><span className="dc-type">{provider.category}</span><Pill tone={statusTone[provider.status]}>{t(`sy.int.status.${provider.status}` as Key)}</Pill></div>
          <strong>{provider.name}</strong>
          <p className="dc-muted">{t('sy.int.would')}: {provider.maps.join('; ')}</p>
          <p className="dc-muted">{t('sy.int.triggers')}: {provider.triggers.join(', ') || '—'}{provider.scopes.length ? ` · ${t('sy.int.scopes')}: ${provider.scopes.join(', ')}` : ''}</p>
          {provider.status === 'NEEDS_CONFIGURATION' && provider.needs ? <p className="dc-muted">{t('sy.int.needs', { list: provider.needs })}</p> : null}
          {provider.status === 'AVAILABLE' && provider.connectHref ? <Link className="rd-btn rd-btn--small" href={provider.connectHref}>{t('sy.int.connect')}</Link> : null}
        </li>)}</ul>
      </Panel>
      <Panel title={t('sy.int.webhooks')}>{hub.data.webhooks.length ? <ul className="dc-history">{hub.data.webhooks.map((hook) => <li key={hook.id}><p>{hook.name} · {hook.enabled ? t('sy.on') : t('sy.off')}</p></li>)}</ul> : <p className="dc-muted">{t('sy.int.noWebhooks')}</p>}</Panel>
      <Panel title={t('sy.int.logs')}>{hub.data.logs.length ? <ul className="dc-history">{hub.data.logs.map((log) => <li key={log.id}><span>{time(log.createdAt)} · {log.provider.toLowerCase()} · {log.kind.toLowerCase()} · {log.status.toLowerCase()}</span><p>{log.message}</p></li>)}</ul> : <p className="dc-muted">{t('sy.int.noLogs')}</p>}</Panel>
    </> : null}
  </div>;
}
