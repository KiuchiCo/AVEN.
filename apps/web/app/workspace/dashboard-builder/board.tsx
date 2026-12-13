'use client';

import Link from 'next/link';
import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent as ReactPointerEvent } from 'react';
import { useT } from '../../i18n';
import type { Key } from '../../i18n/en';
import { useFlip } from '../motion/use-flip';
import { motionMs } from '../motion/use-motion';
import { useData } from './data';
import { columnsFor, gap, hide, move, ordered, pin, remove, resize, rowHeight, sizeFor, sizeName, sizesFor, step, swap, view, type LayoutItem, type Limits } from './grid';
import { moreHref, pathOf, WidgetBody, widgetName } from './widgets';

export type Def = Limits & { key: string; category: string; settings: string[]; multi: boolean; lead: boolean; available: boolean };
type Drag = { id: string; mode: 'move' | 'e' | 's' | 'se'; startX: number; startY: number; dx: number; dy: number; over: string | null };
type Props = {
  layout: LayoutItem[]; defs: Map<string, Def>; editing: boolean; canEdit: boolean;
  /** `record` is false for typing inside a widget, which Undo leaves alone. */
  onChange: (layout: LayoutItem[], record?: boolean) => void;
  onSettings: (id: string) => void; onDuplicate: (id: string) => void;
};

const fallback: Def = { key: '', category: 'custom', settings: [], multi: false, lead: false, available: true, minW: 3, minH: 2, maxW: 12, maxH: 10 };

/** The grid. Drag and resize with a pointer on wide screens, swap on tablets; every change is also in each widget's menu and on the keyboard. */
export function Board({ layout, defs, editing, canEdit, onChange, onSettings, onDuplicate }: Props) {
  const t = useT();
  const host = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(1200);
  const [drag, setDrag] = useState<Drag | null>(null);
  const [announcement, setAnnouncement] = useState('');
  const grid = useRef<HTMLDivElement>(null);
  // The stagger is for arriving: removed afterwards, so a card moved in the page later does not replay it.
  const [intro, setIntro] = useState(true);
  useEffect(() => { const timer = window.setTimeout(() => setIntro(false), 1500); return () => window.clearTimeout(timer); }, []);
  useEffect(() => {
    const node = host.current;
    if (!node || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(([entry]) => setWidth(entry.contentRect.width));
    observer.observe(node);
    return () => observer.disconnect();
  }, []);
  const cols = columnsFor(width);
  const cellW = (width - gap * (cols - 1)) / cols + gap;
  const cellH = rowHeight + gap;

  /** The layout a drag would leave behind: the placement preview, and what is stored on release. */
  const dragged = (state: Drag) => {
    const item = layout.find((row) => row.id === state.id);
    if (!item) return layout;
    if (cols !== 12) return state.over ? swap(layout, state.id, state.over) : layout;
    const across = Math.round(state.dx / cellW); const down = Math.round(state.dy / cellH);
    if (state.mode === 'move') return across || down ? move(layout, item.id, item.x + across, item.y + down) : layout;
    return resize(layout, item.id, item.w + (state.mode === 's' ? 0 : across), item.h + (state.mode === 'e' ? 0 : down), defs.get(item.widget) ?? fallback);
  };

  const steady = view(layout, cols);
  const preview = drag ? new Map(view(dragged(drag), cols).map((item) => [item.id, item])) : null;

  useFlip(grid, steady.map((item) => { const at = drag?.id === item.id && drag.mode === 'move' ? item : preview?.get(item.id) ?? item; return `${item.id}:${at.x},${at.y},${at.w},${at.h}`; }).join() + cols);

  const start = (event: ReactPointerEvent<HTMLElement>, id: string, mode: Drag['mode']) => {
    if (event.button !== 0) return;
    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);
    event.currentTarget.focus();
    setDrag({ id, mode, startX: event.pageX, startY: event.pageY, dx: 0, dy: 0, over: null });
  };
  const follow = (event: ReactPointerEvent<HTMLElement>) => {
    if (!drag) return;
    if (event.clientY > window.innerHeight - 60) window.scrollBy(0, 14); else if (event.clientY < 60) window.scrollBy(0, -14);
    const over = cols === 6 ? document.elementsFromPoint(event.clientX, event.clientY).map((node) => (node as HTMLElement).dataset?.widgetId).find((value) => value && value !== drag.id) ?? null : null;
    setDrag({ ...drag, dx: event.pageX - drag.startX, dy: event.pageY - drag.startY, over });
  };
  const drop = () => {
    if (!drag) return;
    const next = dragged(drag);
    setDrag(null);
    if (next !== layout) onChange(next);
  };

  const keys = (event: KeyboardEvent, item: LayoutItem) => {
    if (event.key === 'Escape') { setDrag(null); return; }
    const direction = ({ ArrowLeft: 'left', ArrowRight: 'right', ArrowUp: 'up', ArrowDown: 'down' } as Record<string, 'left' | 'right' | 'up' | 'down' | undefined>)[event.key];
    if (!direction) return;
    event.preventDefault();
    const next = event.shiftKey
      ? resize(layout, item.id, item.w + (direction === 'left' ? -1 : direction === 'right' ? 1 : 0), item.h + (direction === 'up' ? -1 : direction === 'down' ? 1 : 0), defs.get(item.widget) ?? fallback)
      : step(layout, item.id, direction);
    announce(next, item.id);
    if (next !== layout) onChange(next);
  };
  const announce = (next: LayoutItem[], id: string) => { const item = next.find((row) => row.id === id); if (item) setAnnouncement(t('dash.moved', { name: widgetName(t, item), column: item.x + 1, row: item.y + 1, w: item.w, h: item.h })); };

  const ghost = drag && preview ? preview.get(drag.id) : null;
  const area = (item: LayoutItem) => ({ gridColumn: `${item.x + 1} / span ${item.w}`, gridRow: `${item.y + 1} / span ${item.h}` });

  return <div ref={host} className="db-host">
    <p className="sr-only" role="status" aria-live="polite">{announcement}</p>
    <div ref={grid} className={`db-grid db-grid--${cols}${intro ? ' mo-stagger is-intro' : ''}${editing ? ' is-editing' : ''}${drag ? ' is-dragging' : ''}`} style={{ gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))` }}>
      {ghost && cols === 12 ? <div className="db-ghost" aria-hidden="true" style={area(ghost)} /> : null}
      {steady.map((item, index) => {
        const lifted = drag?.id === item.id && drag.mode === 'move';
        // The widget being moved stays where it was and follows the pointer; the others show where they would go.
        const place = lifted ? item : preview?.get(item.id) ?? item;
        const stored = layout.find((row) => row.id === item.id)!;
        return <Card key={item.id} item={stored} def={defs.get(item.widget) ?? fallback} shownH={place.h} shownW={cols === 12 ? place.w : cols === 6 ? place.w : 12} editing={editing} canEdit={canEdit} cols={cols}
          style={{ ...area(place), ...(lifted ? { transform: `translate(${drag.dx}px, ${drag.dy}px)` } : {}) }} lifted={Boolean(lifted)} target={drag?.over === item.id}
          handle={editing && cols > 1 ? { onPointerDown: (event) => start(event, item.id, 'move'), onPointerMove: follow, onPointerUp: drop, onPointerCancel: () => setDrag(null), onKeyDown: (event) => keys(event, stored) } : null}
          resizer={editing && cols === 12 && !stored.collapsed ? (mode) => ({ onPointerDown: (event) => start(event, item.id, mode), onPointerMove: follow, onPointerUp: drop, onPointerCancel: () => setDrag(null) }) : null}
          first={index === 0} last={index === steady.length - 1}
          onAction={(action) => {
            let next = layout;
            if (action === 'remove') next = remove(layout, item.id);
            else if (action === 'hide') next = hide(layout, item.id);
            else if (action === 'pin') next = pin(layout, item.id, !stored.pinned);
            else if (action === 'collapse') next = layout.map((row) => (row.id === item.id ? { ...row, collapsed: !row.collapsed } : row));
            else if (action === 'left' || action === 'right' || action === 'up' || action === 'down') next = step(layout, item.id, action);
            else if (action === 'earlier' || action === 'later') { const list = ordered(layout.filter((row) => !row.hidden)); const other = list[list.findIndex((row) => row.id === item.id) + (action === 'earlier' ? -1 : 1)]; if (other) next = swap(layout, item.id, other.id); }
            else if (action === 'S' || action === 'M' || action === 'L') { const limits = defs.get(item.widget) ?? fallback; const size = sizeFor(action, limits); next = resize(layout, item.id, size.w, size.h, limits); }
            else if (action === 'settings') { onSettings(item.id); return; }
            else if (action === 'duplicate') { onDuplicate(item.id); return; }
            announce(next, item.id);
            onChange(next);
          }}
          onConfig={(config) => onChange(layout.map((row) => (row.id === item.id ? { ...row, config } : row)), false)} />;
      })}
    </div>
  </div>;
}

type Action = 'remove' | 'hide' | 'pin' | 'collapse' | 'left' | 'right' | 'up' | 'down' | 'earlier' | 'later' | 'S' | 'M' | 'L' | 'settings' | 'duplicate';
type Pointers = { onPointerDown: (event: ReactPointerEvent<HTMLElement>) => void; onPointerMove: (event: ReactPointerEvent<HTMLElement>) => void; onPointerUp: () => void; onPointerCancel: () => void };
type CardProps = {
  item: LayoutItem; def: Def; shownW: number; shownH: number; cols: 12 | 6 | 1; editing: boolean; canEdit: boolean; first: boolean; last: boolean; lifted: boolean; target: boolean; style: React.CSSProperties;
  handle: (Pointers & { onKeyDown: (event: KeyboardEvent) => void }) | null; resizer: ((mode: 'e' | 's' | 'se') => Pointers) | null;
  onAction: (action: Action) => void; onConfig: (config: Record<string, unknown>) => void;
};

const icon = (path: string) => <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={path} /></svg>;
const grip = icon('M6 4h.01M10 4h.01M6 8h.01M10 8h.01M6 12h.01M10 12h.01');
const dots = icon('M3.5 8h.01M8 8h.01M12.5 8h.01');
const again = icon('M13 8a5 5 0 1 1-1.6-3.7M13 2.5v2.8h-2.8');
const arrow = icon('M3 8h10M9.5 4.5 13 8l-3.5 3.5');

function Card({ item, def, shownW, shownH, cols, editing, canEdit, first, last, lifted, target, style, handle, resizer, onAction, onConfig }: CardProps) {
  const t = useT();
  const node = useRef<HTMLElement>(null);
  // A widget with data to fetch draws once it is near the screen; one with none (a note, links) draws at once.
  const [seen, setSeen] = useState(() => typeof IntersectionObserver === 'undefined');
  useEffect(() => {
    if (seen || !node.current) return;
    const observer = new IntersectionObserver(([entry]) => { if (entry.isIntersecting) setSeen(true); }, { rootMargin: '300px' });
    observer.observe(node.current);
    return () => observer.disconnect();
  }, [seen]);
  const name = widgetName(t, item);
  const { at, refresh } = useData(seen && !item.collapsed ? pathOf(item) : null);
  const more = moreHref(item);
  // Skeleton to content, once per card. Script, not CSS: a CSS animation would replay whenever the card moves in the page.
  const loaded = at !== null;
  useEffect(() => { if (loaded) node.current?.querySelector('.db-body')?.animate?.([{ opacity: 0 }, { opacity: 1 }], { duration: motionMs('--mo-dur-tab', 220) }); }, [loaded]);
  const titled = editing || item.config.showTitle !== false;
  const current = sizeName(item, def);
  const [expanded, setExpanded] = useState(false); // fade the body in when a person opens it
  const act = (action: Action) => { if (action === 'collapse') setExpanded(item.collapsed); onAction(action); };
  const run = (action: Action) => (event: React.MouseEvent) => { (event.currentTarget.closest('details') as HTMLDetailsElement).open = false; act(action); };

  return <section ref={node} data-widget-id={item.id} data-flip-key={lifted ? undefined : item.id} data-widget={item.widget} aria-label={name} style={style}
    className={['db-widget', item.config.emphasis ? 'is-emphasis' : '', item.config.compact ? 'is-compact' : '', item.pinned ? 'is-pinned' : '', lifted ? 'is-lifted' : '', target ? 'is-target' : ''].join(' ')}>
    <header>
      {handle ? <button type="button" className="db-handle" aria-label={t(cols === 12 ? 'dash.handle' : 'dash.handleSwap', { name })} {...handle}>{grip}</button> : null}
      <h2 className={titled ? undefined : 'sr-only'}><span>{name}</span></h2>
      {editing ? <details className="db-menu" onKeyDown={(event) => { if (event.key === 'Escape') { (event.currentTarget as HTMLDetailsElement).open = false; event.currentTarget.querySelector('summary')?.focus(); } }}>
        <summary aria-label={t('dash.options', { name })}>{dots}</summary>
        <div>
          <div role="group" aria-label={t('dash.size')} className="db-sizes">{sizesFor(def).map((size) => <button key={size} type="button" aria-pressed={current === size} onClick={run(size)}>{t(`dash.size.${size}` as Key)}</button>)}</div>
          {cols === 12
            ? <div role="group" aria-label={t('dash.move')} className="db-sizes">{(['left', 'up', 'down', 'right'] as const).map((direction) => <button key={direction} type="button" aria-label={t(`dash.move.${direction}` as Key)} onClick={run(direction)}>{{ left: '←', up: '↑', down: '↓', right: '→' }[direction]}</button>)}</div>
            : <><button type="button" disabled={first} onClick={run('earlier')}>{t('dash.earlier')}</button><button type="button" disabled={last} onClick={run('later')}>{t('dash.later')}</button></>}
          <button type="button" onClick={run('settings')}>{t('dash.settings')}</button>
          {def.multi ? <button type="button" onClick={run('duplicate')}>{t('dash.duplicate')}</button> : null}
          <button type="button" onClick={run('pin')}>{item.pinned ? t('dash.unpin') : t('dash.pin')}</button>
          <button type="button" onClick={run('collapse')}>{item.collapsed ? t('dash.expand') : t('dash.collapse')}</button>
          <button type="button" onClick={run('hide')}>{t('dash.hide')}</button>
          <button type="button" className="is-danger" onClick={run('remove')}>{t('dash.remove')}</button>
        </div>
      </details> : <div className="db-tools">
        {at && !item.collapsed ? <><small>{new Date(at).toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' })}</small><button type="button" aria-label={t('dash.refresh', { name })} onClick={refresh}>{again}</button></> : null}
        {item.collapsed && canEdit ? <button type="button" aria-label={t('dash.expandNamed', { name })} onClick={() => act('collapse')}>▾</button> : null}
        {more ? <Link href={more} aria-label={t('dash.openNamed', { name })}>{t('sy.open')}{arrow}</Link> : null}
      </div>}
    </header>
    {item.config.showDescription ? <p className="db-description">{t(`dash.d.${item.widget}` as Key)}</p> : null}
    {item.collapsed ? null : <div className={`db-body${expanded ? ' mo-enter' : ''}`} inert={lifted}>{!def.available ? <p className="db-muted">{t('sy.widget.noAccess')}</p> : seen || !pathOf(item) ? <WidgetBody item={{ ...item, w: shownW, h: shownH }} canEdit={canEdit} onConfig={onConfig} /> : null}</div>}
    {resizer ? <>
      <span className="db-resize db-resize--e" aria-hidden="true" {...resizer('e')} />
      <span className="db-resize db-resize--s" aria-hidden="true" {...resizer('s')} />
      <span className="db-resize db-resize--se" aria-hidden="true" {...resizer('se')} />
    </> : null}
  </section>;
}
