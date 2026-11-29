'use client';

import { useState } from 'react';
import { useT } from '../../i18n';
import { papers, readPaper, savePaper, type Paper } from './paper';

/** Paper size as a row of choices inside a menu; picking one keeps the menu open so Print or Download follows. */
export function PaperChoice({ onChange }: { onChange?: (paper: Paper) => void }) {
  const t = useT();
  const [paper, setPaper] = useState<Paper>(readPaper);
  return <div className="paper-choice" role="group" aria-label={t('paper.label')}>
    <span className="paper-choice__label" aria-hidden="true">{t('paper.label')}</span>
    <div className="et-segment">
      {papers.map((entry) => <button key={entry.id} type="button" role="menuitemradio" aria-checked={paper === entry.id} className={`et-btn${paper === entry.id ? ' is-active' : ''}`} title={`${t(`paper.${entry.id}`)} (${entry.size})`}
        onMouseDown={(event) => event.preventDefault()} onClick={() => { setPaper(entry.id); savePaper(entry.id); onChange?.(entry.id); }}>{t(`paper.${entry.id}`)}</button>)}
    </div>
  </div>;
}
