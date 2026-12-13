'use client';

import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { useT } from '../../i18n';
import type { Key } from '../../i18n/en';
import { EmptyState, PageHeader, Panel, Pill, PillTabs } from '../ui';
import { useWorkspaceApi } from '../use-api';
import { useCaptureQueue } from '../capture-sync';
import { NetworkError } from '../connection-error';
import { newCaptureKey } from '../capture-offline';

type Suggestion = { type: 'TASK' | 'DECISION' | 'QUESTION'; title: string; projectId: string | null; ownerId: string | null; priority: 'LOW' | 'MEDIUM' | 'HIGH' | 'URGENT'; dueAt: string | null; reasons: string[]; confidence: 'low' | 'medium' | 'high' };
type Item = { id: string; channel: 'QUICK' | 'FORM' | 'PORTAL'; title: string; content: string; status: 'NEW' | 'ROUTED' | 'DISMISSED'; createdAt: string; submitterName: string | null; submitterId: string | null; assigneeId: string | null; routedType: string | null; routedId: string | null; suggestion: Suggestion; history: { at: string; actor: string; action: string }[]; project?: { id: string; name: string } | null; duplicates?: { type: 'TASK' | 'CAPTURE'; id: string; title: string; why: string; href: string }[] };
type Member = { userId: string; displayName: string; role: string };
type Project = { id: string; name: string };
type Draft = { as: 'TASK' | 'DECISION'; title: string; projectId: string; ownerId: string; priority: Suggestion['priority']; dueAt: string };

/** Capture a request, then triage: confirm, edit or ignore the suggested route. Nothing is created until "Route". */
export function IntakeWorkspace() {
  const t = useT();
  const params = useSearchParams();
  const { call, readOnly } = useWorkspaceApi();
  const captures = useCaptureQueue();
  const [status, setStatus] = useState<'NEW' | 'ROUTED' | 'DISMISSED'>('NEW');
  const [mine, setMine] = useState(false);
  const [query, setQuery] = useState('');
  const [items, setItems] = useState<Item[] | null>(null);
  const [selected, setSelected] = useState<Item | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(params.get('item'));
  const [members, setMembers] = useState<Member[]>([]);
  const [projects, setProjects] = useState<Project[]>([]);
  const [text, setText] = useState('');
  const [draft, setDraft] = useState<Draft | null>(null);
  const [notice, setNotice] = useState(''); const [error, setError] = useState(''); const [busy, setBusy] = useState(false);
  const [reload, setReload] = useState(0);

  useEffect(() => {
    let live = true;
    call<Member[]>('/members').then((found) => { if (live) setMembers(found.filter((member) => member.role !== 'GUEST')); }, () => undefined);
    call<Project[] | { projects: Project[] }>('/projects').then((found) => { if (live) setProjects((Array.isArray(found) ? found : found.projects).map((project) => ({ id: project.id, name: project.name }))); }, () => undefined);
    return () => { live = false; };
  }, [call]);
  useEffect(() => {
    let live = true;
    const search = new URLSearchParams({ status, ...(mine ? { mine: 'true' } : {}), ...(query.trim() ? { q: query.trim() } : {}) });
    const timer = window.setTimeout(() => { call<Item[]>(`/captures?${search}`).then((found) => { if (live) setItems(found); }, (reason: unknown) => { if (live) { setItems([]); setError(String(reason instanceof Error ? reason.message : reason)); } }); }, 200);
    return () => { live = false; window.clearTimeout(timer); };
  }, [call, status, mine, query, reload]);
  useEffect(() => {
    if (!selectedId) return;
    let live = true;
    call<Item>(`/captures/${selectedId}`).then((found) => {
      if (!live) return;
      setSelected(found);
      setDraft({ as: found.suggestion.type === 'DECISION' ? 'DECISION' : 'TASK', title: found.suggestion.title, projectId: found.suggestion.projectId ?? '', ownerId: found.suggestion.ownerId ?? '', priority: found.suggestion.priority, dueAt: found.suggestion.dueAt?.slice(0, 10) ?? '' });
    }, (reason: unknown) => { if (live) setError(String(reason instanceof Error ? reason.message : reason)); });
    return () => { live = false; };
  }, [call, selectedId, reload]);
  const memberName = useMemo(() => new Map(members.map((member) => [member.userId, member.displayName])), [members]);

  async function capture(event: FormEvent) {
    event.preventDefault(); setBusy(true); setError(''); setNotice('');
    const key = newCaptureKey();
    // Without a connection the capture stays on this device under the same key, so sending it later can never make two.
    const keepHere = () => { if (captures.keep(text, null, key)) { setText(''); setNotice(t('ci.keptOffline')); } else setError(t('ci.notKept')); };
    try {
      if (!navigator.onLine) { keepHere(); return; }
      const created = await call<Item>('/captures', { method: 'POST', body: { content: text, channel: 'QUICK', idempotencyKey: key } });
      setText(''); setNotice(t('ci.captured')); setStatus('NEW'); setSelectedId(created.id); setReload((n) => n + 1);
    } catch (reason) { if (reason instanceof NetworkError) keepHere(); else setError(reason instanceof Error ? reason.message : String(reason)); } finally { setBusy(false); }
  }
  async function act(body: Record<string, unknown>) {
    if (!selected) return;
    setBusy(true); setError('');
    try { setSelected(await call<Item>(`/captures/${selected.id}/route`, { method: 'POST', body })); setReload((n) => n + 1); } catch (reason) { setError(reason instanceof Error ? reason.message : String(reason)); } finally { setBusy(false); }
  }
  const set = <K extends keyof Draft>(key: K, value: Draft[K]) => setDraft((current) => (current ? { ...current, [key]: value } : current));

  return (
    <div className="dc-page mo-comms">
      <PageHeader eyebrow={t('ci.eyebrow')} title={t('ci.title')} description={t('ci.lead')} />
      {readOnly ? null : (
        <form className="ci-capture" onSubmit={capture}>
          <label className="visually-hidden" htmlFor="ci-text">{t('ci.placeholder')}</label>
          <textarea id="ci-text" rows={2} value={text} maxLength={10000} placeholder={t('ci.placeholder')} onChange={(event) => setText(event.target.value)} onKeyDown={(event) => { if (event.key === 'Enter' && (event.metaKey || event.ctrlKey)) event.currentTarget.form?.requestSubmit(); }} />
          <button type="submit" className="rd-btn rd-btn--dark" disabled={busy || !text.trim()}>{t('ci.capture')}</button>
          <p className="dc-muted ci-note">{notice ? <span role="status">{notice} </span> : null}{t('ci.unsupported')}</p>
        </form>
      )}
      {error ? <p className="form-error" role="alert">{error}</p> : null}
      <div className="dc-toolbar">
        <PillTabs label={t('dc.f.status')} value={status} onChange={setStatus} items={(['NEW', 'ROUTED', 'DISMISSED'] as const).map((key) => ({ key, label: t(`ci.st.${key}` as Key) }))} />
        <label className="ci-mine"><input type="checkbox" checked={mine} onChange={(event) => setMine(event.target.checked)} />{t('ci.mine')}</label>
        <input type="search" className="dc-search" value={query} placeholder={t('ci.search')} aria-label={t('ci.search')} onChange={(event) => setQuery(event.target.value)} />
      </div>
      <div className="dc-grid ci-grid">
        <div>
          {items === null ? <p className="dc-muted">{t('dc.loading')}</p> : items.length === 0 ? <EmptyState compact art="envelope" title={t('ci.empty')} /> : (
            <ul className="ci-list">{items.map((item) => (
              <li key={item.id}><button type="button" aria-pressed={selected?.id === item.id} onClick={() => setSelectedId(item.id)}>
                <strong>{item.title}</strong>
                <span className="dc-list-meta"><span>{t(`ci.ch.${item.channel}` as Key)}</span><span>{new Date(item.createdAt).toLocaleDateString()}</span>{item.assigneeId ? <span>{memberName.get(item.assigneeId) ?? ''}</span> : null}<Pill tone="neutral">{t(`ci.as.${item.suggestion.type === 'DECISION' ? 'DECISION' : 'TASK'}` as Key)}</Pill></span>
              </button></li>
            ))}</ul>
          )}
        </div>
        <aside className="dc-side ci-triage">
          {!selected || !draft ? <p className="dc-muted">{t('ci.pick')}</p> : (
            <>
              <div><h2 className="ci-title">{selected.title}</h2><p className="dc-muted">{t('ci.from', { who: selected.submitterName ?? memberName.get(selected.submitterId ?? '') ?? '—', channel: t(`ci.ch.${selected.channel}` as Key) })}{selected.project ? ` · ${selected.project.name}` : ''}</p></div>
              <p className="dc-text ci-content">{selected.content}</p>
              <Panel title={t('ci.suggestion')} actions={<Pill tone={selected.suggestion.confidence === 'high' ? 'green' : selected.suggestion.confidence === 'medium' ? 'amber' : 'neutral'}>{t('ci.confidence', { level: t(`ci.c.${selected.suggestion.confidence}` as Key) })}</Pill>}>
                <p className="rr-label">{t('ci.why')}</p>
                <ul className="rr-facts">{selected.suggestion.reasons.map((reason) => <li key={reason}>{reason}</li>)}</ul>
              </Panel>
              {selected.status === 'NEW' && !readOnly ? (
                <div className="dc-form">
                  <label>{t('ci.triager')}<select value={selected.assigneeId ?? ''} onChange={(event) => { const assigneeId = event.target.value || null; void call<Item>(`/captures/${selected.id}/assignee`, { method: 'PATCH', body: { assigneeId } }).then(setSelected, (reason: unknown) => setError(String(reason instanceof Error ? reason.message : reason))); }}><option value="">{t('ci.unassigned')}</option>{members.map((member) => <option key={member.userId} value={member.userId}>{member.displayName}</option>)}</select></label>
                  <label>{t('ci.as')}<select value={draft.as} onChange={(event) => set('as', event.target.value as Draft['as'])}><option value="TASK">{t('ci.as.TASK')}</option><option value="DECISION">{t('ci.as.DECISION')}</option></select></label>
                  <label>{t('dc.f.title')}<input value={draft.title} maxLength={200} onChange={(event) => set('title', event.target.value)} /></label>
                  {draft.as === 'TASK' ? <>
                    <label>{t('ci.project')}<select value={draft.projectId} onChange={(event) => set('projectId', event.target.value)}><option value="">{t('ci.noProject')}</option>{projects.map((project) => <option key={project.id} value={project.id}>{project.name}</option>)}</select></label>
                    <div className="dc-form-row">
                      <label>{t('mt.owner')}<select value={draft.ownerId} onChange={(event) => set('ownerId', event.target.value)}><option value="">{t('mt.noOwner')}</option>{members.map((member) => <option key={member.userId} value={member.userId}>{member.displayName}</option>)}</select></label>
                      <label>{t('ci.priority')}<select value={draft.priority} onChange={(event) => set('priority', event.target.value as Draft['priority'])}>{(['LOW', 'MEDIUM', 'HIGH', 'URGENT'] as const).map((value) => <option key={value} value={value}>{t(`ci.p.${value}` as Key)}</option>)}</select></label>
                      <label>{t('mt.due')}<input type="date" value={draft.dueAt} onChange={(event) => set('dueAt', event.target.value)} /></label>
                    </div>
                  </> : null}
                  {selected.duplicates?.length ? (
                    <div className="mt-dup"><strong>{t('ci.duplicates')}</strong><ul>{selected.duplicates.map((candidate) => <li key={candidate.id}><Link href={candidate.href}>{candidate.title}</Link> <small className="dc-muted">{candidate.why}</small>{candidate.type === 'TASK' ? <> <button type="button" className="rd-btn rd-btn--soft rd-btn--small" disabled={busy} onClick={() => void act({ as: 'LINK', taskId: candidate.id })}>{t('ci.useTask')}</button></> : null}</li>)}</ul></div>
                  ) : null}
                  <div className="dc-impact-actions">
                    <button type="button" className="rd-btn rd-btn--dark" disabled={busy || !draft.title.trim()} onClick={() => void act({ as: draft.as, title: draft.title, ...(draft.as === 'TASK' ? { projectId: draft.projectId || null, ownerId: draft.ownerId || null, priority: draft.priority, dueAt: draft.dueAt ? `${draft.dueAt}T12:00:00.000Z` : null } : {}) })}>{t('ci.route')}</button>
                    <button type="button" className="rd-btn rd-btn--soft" disabled={busy} onClick={() => void act({ as: 'DISMISS' })}>{t('ci.dismiss')}</button>
                  </div>
                </div>
              ) : selected.status === 'ROUTED' && selected.routedId ? (
                <p>{t('ci.routedTo')}: <Link href={selected.routedType === 'DECISION' ? `/workspace/decisions/${selected.routedId}` : `/workspace/tasks/${selected.routedId}`}>{t(`ci.as.${selected.routedType === 'DECISION' ? 'DECISION' : 'TASK'}` as Key)}</Link></p>
              ) : selected.status === 'DISMISSED' && !readOnly ? <button type="button" className="rd-btn rd-btn--soft" disabled={busy} onClick={() => void act({ as: 'REOPEN' })}>{t('ci.reopen')}</button> : null}
              <div className="dc-side-block"><h2>{t('dc.history')}</h2><ol className="dc-history">{selected.history.map((entry, i) => <li key={i}><span>{entry.actor} · {new Date(entry.at).toLocaleString()}</span><p>{entry.action}</p></li>)}</ol></div>
            </>
          )}
        </aside>
      </div>
    </div>
  );
}
