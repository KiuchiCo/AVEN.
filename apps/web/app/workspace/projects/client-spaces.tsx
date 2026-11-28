'use client';

import { useEffect, useState } from 'react';
import { useT } from '../../i18n';
import { Panel, Pill } from '../ui';
import { useWorkspaceApi } from '../use-api';
import { Modal } from './project-ui';

type Summary = { id: string; name: string; revokedAt: string | null; items: number; people: number; joined: number };
type Candidate = { id: string; shared: boolean; title?: string; name?: string };
type Detail = { id: string; name: string; intro: string; revokedAt: string | null; canManage: boolean; candidates: { milestones: Candidate[]; documents: Candidate[]; files: Candidate[] }; people: { id: string; email: string; invitedAt: string; acceptedAt: string | null; revokedAt: string | null; expiresAt: string }[]; trail: { id: string; at: string; actor: string | null; message: string }[] };
const groups = [['milestones', 'MILESTONE', 'cs.milestones'], ['documents', 'DOCUMENT', 'cs.documents'], ['files', 'FILE', 'cs.files']] as const;

/** A project's client and partner spaces: what each shares, who can open it, and its audit trail. Nothing is shared until chosen here. */
export function ClientSpaces({ projectId }: { projectId: string }) {
  const t = useT();
  const { call, readOnly } = useWorkspaceApi();
  const [spaces, setSpaces] = useState<Summary[] | null>(null);
  const [open, setOpen] = useState<Detail | null>(null);
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [name, setName] = useState(''); const [email, setEmail] = useState(''); const [link, setLink] = useState('');
  const [error, setError] = useState(''); const [busy, setBusy] = useState(false); const [tick, setTick] = useState(0);
  useEffect(() => {
    if (readOnly) return;
    let live = true;
    call<Summary[]>(`/projects/${projectId}/client-spaces`).then((found) => { if (live) setSpaces(found); }, () => { if (live) setSpaces([]); });
    return () => { live = false; };
  }, [call, projectId, readOnly, tick]);
  if (readOnly || spaces === null) return null;

  const show = (detail: Detail) => { setOpen(detail); setPicked(new Set(groups.flatMap(([key, type]) => detail.candidates[key].filter((row) => row.shared).map((row) => `${type}:${row.id}`)))); };
  const run = async (work: () => Promise<Detail | void>) => {
    setBusy(true); setError('');
    try { const next = await work(); if (next) show(next); setTick((n) => n + 1); } catch (reason) { setError(reason instanceof Error ? reason.message : String(reason)); } finally { setBusy(false); }
  };
  const toggle = (key: string) => setPicked((current) => { const next = new Set(current); if (next.has(key)) next.delete(key); else next.add(key); return next; });

  return (
    <Panel icon="users" title={t('cs.title')} subtitle={t('cs.lead')}>
      {error && !open ? <p className="productivity-error" role="alert">{error}</p> : null}
      {spaces.length ? <ul className="pw-rows">{spaces.map((space) => <li key={space.id}><button type="button" className="pw-rowlink" onClick={() => void run(() => call<Detail>(`/client-spaces/${space.id}`))}><strong>{space.name}</strong><small>{t('cs.summary', { items: space.items, people: space.joined })}</small></button>{space.revokedAt ? <Pill tone="neutral">{t('cs.closed')}</Pill> : null}</li>)}</ul> : <p className="pw-muted">{t('cs.none')}</p>}
      <form className="cs-new" onSubmit={(event) => { event.preventDefault(); void run(async () => { const made = await call<Detail>(`/projects/${projectId}/client-spaces`, { method: 'POST', body: { name } }); setName(''); return made; }); }}>
        <label>{t('cs.name')}<input value={name} maxLength={120} onChange={(event) => setName(event.target.value)} placeholder={t('cs.namePh')} /></label>
        <button type="submit" className="rd-btn rd-btn--soft rd-btn--small" disabled={busy || !name.trim()}>{t('cs.create')}</button>
      </form>
      {open ? <Modal title={open.name} onClose={() => { setOpen(null); setLink(''); setError(''); }}>
        <div className="cs-detail">
          {error ? <p className="productivity-error" role="alert">{error}</p> : null}
          {open.revokedAt ? <p className="dc-banner">{t('cs.closedHelp')}</p> : null}
          <h3>{t('cs.shares')}</h3>
          <p className="pw-muted">{t('cs.sharesHelp')}</p>
          {groups.map(([key, type, label]) => <fieldset key={key} className="cs-group"><legend>{t(label)}</legend>{open.candidates[key].length ? open.candidates[key].map((row) => <label key={row.id} className="pw-check"><input type="checkbox" disabled={!open.canManage || Boolean(open.revokedAt)} checked={picked.has(`${type}:${row.id}`)} onChange={() => toggle(`${type}:${row.id}`)} /> {row.title ?? row.name}</label>) : <p className="pw-muted">{t('cs.nothingHere')}</p>}</fieldset>)}
          {open.canManage && !open.revokedAt ? <button type="button" className="rd-btn rd-btn--dark rd-btn--small" disabled={busy} onClick={() => void run(() => call<Detail>(`/client-spaces/${open.id}/items`, { method: 'POST', body: { items: [...picked].map((value) => { const [type, id] = value.split(':'); return { type, id }; }) } }))}>{t('cs.saveShares')}</button> : null}
          <h3>{t('cs.people')}</h3>
          {open.people.length ? <ul className="cs-people">{open.people.map((person) => <li key={person.id}><span>{person.email}</span><Pill tone={person.revokedAt ? 'neutral' : person.acceptedAt ? 'green' : 'amber'}>{t(person.revokedAt ? 'cs.removed' : person.acceptedAt ? 'cs.joined' : 'cs.invited')}</Pill>{open.canManage && !person.revokedAt && !open.revokedAt ? <button type="button" className="rd-btn rd-btn--soft rd-btn--small" disabled={busy} onClick={() => void run(() => call<Detail>(`/client-spaces/${open.id}/people/${person.id}/revoke`, { method: 'POST', body: {} }))}>{t('cs.remove')}</button> : null}</li>)}</ul> : <p className="pw-muted">{t('cs.noPeople')}</p>}
          {open.canManage && !open.revokedAt ? <form className="cs-new" onSubmit={(event) => { event.preventDefault(); void run(async () => { const sent = await call<{ link: string }>(`/client-spaces/${open.id}/invites`, { method: 'POST', body: { email } }); setEmail(''); setLink(sent.link); return call<Detail>(`/client-spaces/${open.id}`); }); }}>
            <label>{t('cs.inviteEmail')}<input type="email" value={email} maxLength={320} onChange={(event) => setEmail(event.target.value)} /></label>
            <button type="submit" className="rd-btn rd-btn--soft rd-btn--small" disabled={busy || !email.includes('@')}>{t('cs.invite')}</button>
          </form> : null}
          {link ? <p className="cs-link" role="status">{t('cs.linkHelp')} <input readOnly aria-label={t('cs.inviteLink')} value={link} onFocus={(event) => event.currentTarget.select()} /></p> : null}
          <p className="pw-muted">{t('cs.boundary')}</p>
          <h3>{t('cs.trail')}</h3>
          <ol className="pw-activity">{open.trail.map((row) => <li key={row.id}><p>{row.actor ? <strong>{row.actor}</strong> : null} {row.message}</p><small>{new Date(row.at).toLocaleString()}</small></li>)}</ol>
          {open.canManage && !open.revokedAt ? <button type="button" className="rd-btn rd-btn--soft rd-btn--small" disabled={busy} onClick={() => { if (window.confirm(t('cs.closeConfirm'))) void run(() => call<Detail>(`/client-spaces/${open.id}/close`, { method: 'POST', body: {} })); }}>{t('cs.close')}</button> : null}
        </div>
      </Modal> : null}
    </Panel>
  );
}
