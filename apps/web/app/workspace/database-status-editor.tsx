'use client';

import { useState } from 'react';
import { useT } from '../i18n';

type Row = { key: number; original: string | null; name: string; removed: boolean; moveTo: string };
export type StatusChange = { options: string[]; renames: Record<string, string>; replacements: Record<string, string> };

/** Builds the request from the rows: the new order, renamed statuses (keyed by their old name) and where a removed status's records go. */
export function statusChange(rows: Row[]): StatusChange {
  const kept = rows.filter((row) => !row.removed);
  return {
    options: kept.map((row) => row.name.trim()),
    renames: Object.fromEntries(kept.filter((row) => row.original !== null && row.name.trim() !== row.original).map((row) => [row.original!, row.name.trim()])),
    replacements: Object.fromEntries(rows.filter((row) => row.removed && row.original !== null && row.moveTo).map((row) => [row.original!, row.moveTo])),
  };
}

/** Rename, reorder, add and remove one status property's statuses. The server refuses removing a status that records still use unless a destination is chosen. */
export function StatusEditor({ name, options, busy, onSave }: { name: string; options: string[]; busy: boolean; onSave: (change: StatusChange) => Promise<void> }) {
  const t = useT();
  const [open, setOpen] = useState(false);
  const [rows, setRows] = useState<Row[]>([]);
  const [next, setNext] = useState('');
  const start = () => { setRows(options.map((option, key) => ({ key, original: option, name: option, removed: false, moveTo: '' }))); setNext(''); setOpen(true); };
  const update = (key: number, patch: Partial<Row>) => setRows((current) => current.map((row) => (row.key === key ? { ...row, ...patch } : row)));
  const move = (index: number, by: -1 | 1) => setRows((current) => { const copy = [...current]; const [row] = copy.splice(index, 1); copy.splice(index + by, 0, row); return copy; });
  const kept = rows.filter((row) => !row.removed && row.name.trim());
  if (!open) return <button type="button" className="rd-btn rd-btn--soft rd-btn--small" disabled={busy} onClick={start}>{t('db.status.edit', { name })}</button>;
  return <form className="database-status-editor" aria-label={t('db.status.edit', { name })} onSubmit={(event) => { event.preventDefault(); void onSave(statusChange(rows)).then(() => setOpen(false)).catch(() => undefined); }}>
    <ol>{rows.map((row, index) => <li key={row.key}>
      {row.removed
        ? <><s>{row.original}</s><label>{t('db.status.moveTo')}<select value={row.moveTo} onChange={(event) => update(row.key, { moveTo: event.target.value })}><option value="">{t('db.status.moveNone')}</option>{kept.map((option) => <option key={option.key} value={option.name.trim()}>{option.name}</option>)}</select></label><button type="button" onClick={() => update(row.key, { removed: false })}>{t('db.status.undo')}</button></>
        : <><input aria-label={t('db.status.name')} value={row.name} maxLength={40} required onChange={(event) => update(row.key, { name: event.target.value })} />
          <button type="button" aria-label={t('db.status.up', { name: row.name })} disabled={index === 0} onClick={() => move(index, -1)}>↑</button>
          <button type="button" aria-label={t('db.status.down', { name: row.name })} disabled={index === rows.length - 1} onClick={() => move(index, 1)}>↓</button>
          <button type="button" disabled={kept.length <= 1} onClick={() => update(row.key, { removed: true })}>{t('db.status.remove')}</button></>}
    </li>)}</ol>
    <div className="database-status-editor__add"><input aria-label={t('db.status.new')} placeholder={t('db.status.new')} value={next} maxLength={40} onChange={(event) => setNext(event.target.value)} />
      <button type="button" disabled={!next.trim() || rows.length >= 20} onClick={() => { setRows((current) => [...current, { key: Date.now(), original: null, name: next.trim(), removed: false, moveTo: '' }]); setNext(''); }}>{t('db.status.add')}</button></div>
    <p className="database-rollup-hint">{t('db.status.hint')}</p>
    <div className="database-status-editor__actions"><button type="button" onClick={() => setOpen(false)} disabled={busy}>{t('msg.cancel')}</button><button type="submit" disabled={busy || kept.length === 0}>{busy ? t('set.saving') : t('db.status.save')}</button></div>
  </form>;
}
