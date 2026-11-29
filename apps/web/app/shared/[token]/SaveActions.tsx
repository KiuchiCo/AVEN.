'use client';

import { useEffect, useState, useSyncExternalStore } from 'react';
import { applyPrintPaper, papers, readPaper, savePaper, type Paper } from '../../workspace/documents/paper';

const noChange = () => () => {};
type Labels = { paper: string; pdf: string; word: string; print: string; names: Record<Paper, string> };

/** PDF, Word and Print for a shared link, with the paper the reader chooses for PDF and Print (remembered in their browser). */
export function SaveActions({ download, allowDownload, allowPrint, labels }: { download: string; allowDownload: boolean; allowPrint: boolean; labels: Labels }) {
  const [picked, setPicked] = useState<Paper | null>(null);
  const saved = useSyncExternalStore(noChange, readPaper, () => 'a4' as const); // the server cannot know this browser's choice
  const paper = picked ?? saved;
  useEffect(() => { const before = () => applyPrintPaper(); window.addEventListener('beforeprint', before); return () => window.removeEventListener('beforeprint', before); }, []);
  const choose = (value: Paper) => { setPicked(value); savePaper(value); };
  return <>
    <label className="shared-doc__paper"><span>{labels.paper}</span>
      <select value={paper} onChange={(event) => choose(event.target.value as Paper)}>{papers.map((entry) => <option key={entry.id} value={entry.id}>{labels.names[entry.id]} · {entry.size}</option>)}</select>
    </label>
    {allowDownload && <a className="shared-doc__action" href={`${download}?format=pdf&paper=${paper}`} download rel="nofollow">{labels.pdf}</a>}
    {allowDownload && <a className="shared-doc__action" href={`${download}?format=docx`} download rel="nofollow">{labels.word}</a>}
    {allowPrint && <button type="button" className="shared-doc__action" onClick={() => { applyPrintPaper(paper); window.print(); }}>{labels.print}</button>}
  </>;
}
