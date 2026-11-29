import Link from 'next/link';
import { Fragment, type ReactNode } from 'react';
import { anchor, type Block } from './help-model';

/** Renders the two inline marks help text may use: [text](/path) and **bold**. Only site paths become links. */
export function Rich({ text }: { text: string }) {
  const out: ReactNode[] = [];
  const pattern = /\[([^\]]+)\]\(([^)]+)\)|\*\*([^*]+)\*\*/g;
  let last = 0; let match: RegExpExecArray | null; let key = 0;
  while ((match = pattern.exec(text))) {
    if (match.index > last) out.push(text.slice(last, match.index));
    if (match[1] !== undefined) out.push(match[2].startsWith('/') ? <Link key={key++} href={match[2]}>{match[1]}</Link> : match[1]);
    else out.push(<strong key={key++}>{match[3]}</strong>);
    last = match.index + match[0].length;
  }
  if (last < text.length) out.push(text.slice(last));
  return <>{out.map((part, i) => <Fragment key={i}>{part}</Fragment>)}</>;
}

/** One article section's content. Tables scroll sideways inside their own frame on narrow screens. */
export function Blocks({ blocks }: { blocks: Block[] }) {
  return <>{blocks.map((block, i) => {
    switch (block.kind) {
      case 'p': return <p key={i}><Rich text={block.text} /></p>;
      case 'steps': return <ol key={i} className="hc-steps">{block.items.map((item, j) => <li key={j}><Rich text={item} /></li>)}</ol>;
      case 'list': return <ul key={i} className="hc-list">{block.items.map((item, j) => <li key={j}><Rich text={item} /></li>)}</ul>;
      case 'note': return <aside key={i} className={`hc-note hc-note--${block.tone}`} aria-label={block.tone === 'tip' ? 'Tip' : 'Good to know'}><strong>{block.tone === 'tip' ? 'Tip' : 'Good to know'}</strong><p><Rich text={block.text} /></p></aside>;
      case 'table': return (
        <div key={i} className="hc-table" role="region" aria-label={block.caption} tabIndex={0}>
          <table>
            <caption>{block.caption}</caption>
            <thead><tr>{block.head.map((cell, j) => <th key={j} scope="col">{cell}</th>)}</tr></thead>
            <tbody>{block.rows.map((row, r) => <tr key={r}>{row.map((cell, c) => (c === 0 ? <th key={c} scope="row"><Rich text={cell} /></th> : <td key={c}><Rich text={cell} /></td>))}</tr>)}</tbody>
          </table>
        </div>
      );
    }
  })}</>;
}

export const sectionId = anchor;
