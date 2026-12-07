'use client';

import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { useAuth } from '../../use-token';
import { useT } from '../../../i18n';
import { useWorkspaceSession } from '../../workspace-shell';
import { apiFetch, connectionError } from '../../connection-error';
import { apiMessage } from '../../api-error';

const apiBase = process.env.NEXT_PUBLIC_API_BASE_URL?.replace(/\/$/, '');
type Key = { id: string; name: string; prefix: string; createdAt: string; lastUsedAt: string | null; revokedAt: string | null; createdBy: { displayName: string } };
const when = (iso: string | null) => (iso ? new Intl.DateTimeFormat(undefined, { dateStyle: 'medium' }).format(new Date(iso)) : '—');

/** Keys for the read-only public API. A new key is shown once; after that only its first characters are. */
export function ApiKeysCard() {
  const t = useT();
  const { workspace } = useWorkspaceSession();
  const { getToken } = useAuth();
  const [keys, setKeys] = useState<Key[] | null>(null);
  const [fresh, setFresh] = useState<{ name: string; key: string } | null>(null);
  const [name, setName] = useState('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const call = useCallback(async <T,>(path = '', method = 'GET', body?: unknown): Promise<T> => {
    const token = await getToken();
    if (!token || !apiBase) throw connectionError(token);
    const response = await apiFetch(`${apiBase}/workspaces/${workspace.id}/api-keys${path}`, { method, cache: 'no-store', headers: { Authorization: `Bearer ${token}`, ...(body ? { 'Content-Type': 'application/json' } : {}) }, body: body ? JSON.stringify(body) : undefined });
    const json = await response.json().catch(() => null);
    if (!response.ok) throw new Error(apiMessage(json, 'AVEN could not complete that request.'));
    return json as T;
  }, [getToken, workspace.id]);
  const load = useCallback(() => call<Key[]>().then(setKeys).catch((error) => setMessage(error instanceof Error ? error.message : '')), [call]);
  useEffect(() => { void load(); }, [load]);

  async function create(event: FormEvent) {
    event.preventDefault(); setBusy(true); setMessage('');
    try { const made = await call<{ key: string; name: string }>('', 'POST', { name }); setFresh(made); setName(''); await load(); }
    catch (error) { setMessage(error instanceof Error ? error.message : ''); }
    finally { setBusy(false); }
  }
  async function revoke(key: Key) {
    if (!window.confirm(t('apikey.confirmRevoke', { name: key.name }))) return;
    setBusy(true); setMessage('');
    try { await call(`/${key.id}`, 'DELETE'); await load(); } catch (error) { setMessage(error instanceof Error ? error.message : ''); } finally { setBusy(false); }
  }

  return <div className="workspace-settings-card">
    <div><h2>{t('apikey.title')}</h2><p>{t('apikey.hint')}</p></div>
    <form className="connection-add" onSubmit={(event) => void create(event)}>
      <label className="api-key-name">{t('apikey.name')}<input value={name} maxLength={80} required onChange={(event) => setName(event.target.value)} placeholder={t('apikey.namePh')} /></label>
      <button className="workspace-settings-save" disabled={busy || !name.trim()}>{t('apikey.create')}</button>
    </form>
    {fresh && <div className="members-invite-link" role="status"><strong>{t('apikey.ready', { name: fresh.name })}</strong><p>{t('apikey.once')}</p><code>{fresh.key}</code><button type="button" onClick={() => { void navigator.clipboard?.writeText(fresh.key).then(() => setMessage(t('apikey.copied'))).catch(() => undefined); }}>{t('mem.copy')}</button></div>}
    {keys && keys.length > 0 && <ul className="api-key-list">{keys.map((key) => <li key={key.id}>
      <span><strong>{key.name}</strong><small>{key.prefix}… · {t('apikey.meta', { name: key.createdBy.displayName, created: when(key.createdAt), used: when(key.lastUsedAt) })}</small></span>
      {key.revokedAt ? <small>{t('apikey.revoked', { date: when(key.revokedAt) })}</small> : <button type="button" disabled={busy} onClick={() => void revoke(key)}>{t('apikey.revoke')}</button>}
    </li>)}</ul>}
    {message && <p className="workspace-settings-status" role="status">{message}</p>}
  </div>;
}
