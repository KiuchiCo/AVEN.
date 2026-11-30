import { useState, type FormEvent } from 'react';
import { TaskLabels } from '../../../task-labels';
import type { TaskSummary, WorkspaceMember } from '../types';
import { useT } from '../../../../i18n';

const labelPattern = /^[\p{L}\p{N}_-]+$/u;

/** The same rule as the server (and the project task dialog): up to 10 labels, each 1–32 letters, numbers, underscores or hyphens. Returns null when the text breaks it. */
export function parseLabels(text: string): string[] | null {
  const list = [...new Set(text.split(',').map((label) => label.trim().toLocaleLowerCase()).filter(Boolean))];
  return list.length > 10 || list.some((label) => label.length > 32 || !labelPattern.test(label)) ? null : list;
}

/** Assignee and labels. Labels can be edited here for every task, including tasks that belong to no project. */
export function TaskSummaryCard({ task, members, busy, onUpdate }: { task: TaskSummary; members: WorkspaceMember[]; busy: boolean; onUpdate: (fields: Record<string, string | string[] | null>) => void }) {
  const t = useT();
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState('');
  const [problem, setProblem] = useState('');
  function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const labels = parseLabels(draft);
    if (!labels) { setProblem(t('pw.labelsInvalid')); return; }
    setProblem(''); setEditing(false);
    onUpdate({ labels });
  }
  return <section className="task-detail__summary" aria-label={t('td.detailsAria')}>
    <label className="task-detail__assignee"><span>{t('td.assignee')}</span><select value={task.assignee?.id ?? ''} disabled={busy} onChange={(event) => onUpdate({ assigneeId: event.target.value || null })}><option value="">{t('td.unassigned')}</option>{members.map((member) => <option key={member.userId} value={member.userId}>{member.displayName}</option>)}</select></label>
    <div className="task-detail__labels"><span>{t('td.labels')}</span>
      {editing
        ? <form className="task-edit-panel__form" onSubmit={save} onKeyDown={(event) => { if (event.key === 'Escape') { setEditing(false); setProblem(''); } }}>
            <input autoFocus aria-label={t('td.labels')} maxLength={330} value={draft} onChange={(event) => setDraft(event.target.value)} placeholder={t('pj.labelNamesPh')} />
            <small>{t('pw.labelsHint')}</small>
            {problem && <p role="alert" className="productivity-error">{problem}</p>}
            <div className="task-edit-panel__actions"><button type="button" disabled={busy} onClick={() => { setEditing(false); setProblem(''); }}>{t('td.cancel')}</button><button type="submit" disabled={busy}>{t('td.saveLabels')}</button></div>
          </form>
        : <><TaskLabels labels={task.labels ?? []} compact /><button type="button" className="rd-btn rd-btn--soft rd-btn--small" disabled={busy} onClick={() => { setDraft((task.labels ?? []).join(', ')); setProblem(''); setEditing(true); }}>{t('td.editLabels')}</button></>}
    </div>
  </section>;
}
