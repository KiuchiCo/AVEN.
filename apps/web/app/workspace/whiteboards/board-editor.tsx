'use client';

import { useAuth } from '../use-token';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useRef, useState, type PointerEvent as ReactPointerEvent, type WheelEvent } from 'react';
import { useWorkspaceSession } from '../workspace-shell';
import { useT } from '../../i18n';
import type { Key } from '../../i18n/en';
import { FavouriteStar } from '../favourites';
import { attachArrows, clampSize, normalizeBox, toWorld, zoomAt, type View } from './board-geometry';
import { colorNames, defaults, palette, uid, type BoardDetail, type BoardElement, type Color, type EntityType, type Tool } from './board-types';
import { connectionError, apiFetch } from '../connection-error';
import { useLiveRevision } from '../use-live-revision';
import { apiMessage } from '../api-error';

const apiBase = process.env.NEXT_PUBLIC_API_BASE_URL?.replace(/\/$/, '');
const tools: Tool[] = ['select', 'sticky', 'rect', 'ellipse', 'text', 'arrow', 'pen', 'card'];
const entityPaths: Record<EntityType, { path: string; href: string }> = { TASK: { path: 'tasks', href: '/workspace/tasks' }, DOCUMENT: { path: 'documents', href: '/workspace/documents' }, PROJECT: { path: 'projects', href: '/workspace/projects' } };
/** Enter edits the selected element only from the canvas or its own entry in the contents list; on any other control it presses that control. */
const enterEdits = (event: KeyboardEvent, id: string) => { const control = event.target instanceof Element ? event.target.closest('button, a') : null; return !control || (control as HTMLElement).dataset.id === id; };
/** Keyboard nudge for the selected element, in board units; Shift moves it further. */
const nudge = (event: KeyboardEvent) => (event.shiftKey ? 50 : 10);
type Pick = { type: EntityType; items: { id: string; title: string }[]; filter: string; loading: boolean };
type Gesture = { kind: 'pan'; sx: number; sy: number; view: View } | { kind: 'move'; id: string; px: number; py: number; orig: BoardElement } | { kind: 'resize'; id: string; px: number; py: number; orig: BoardElement } | { kind: 'draw'; id: string; px: number; py: number };
type Conflict = BoardDetail | null;

export function BoardEditor({ boardId }: { boardId: string }) {
  const { workspace } = useWorkspaceSession();
  const { getToken } = useAuth();
  const t = useT();
  const readOnly = workspace.role === 'GUEST';
  const [name, setName] = useState('');
  const [elements, setElements] = useState<BoardElement[]>([]);
  const [updatedAt, setUpdatedAt] = useState('');
  const [loaded, setLoaded] = useState(false);
  const [tool, setTool] = useState<Tool>('select');
  const [color, setColor] = useState<Color>('amber');
  const [selected, setSelected] = useState<string | null>(null);
  const [editing, setEditing] = useState<string | null>(null);
  const [view, setView] = useState<View>({ x: 40, y: 40, k: 1 });
  const [status, setStatus] = useState('');
  const [conflict, setConflict] = useState<Conflict>(null);
  const [dirty, setDirty] = useState(false);
  const [pick, setPick] = useState<Pick | null>(null);
  const router = useRouter();
  const history = useRef<BoardElement[][]>([]);
  /** Undone states, newest last; any new change clears it, as in every editor. */
  const future = useRef<BoardElement[][]>([]);
  const gesture = useRef<Gesture | null>(null);
  const latest = useRef({ elements, updatedAt, dirty: false });
  useEffect(() => { latest.current = { elements, updatedAt, dirty }; });
  /** True while this tab's own save is on its way, so its own change is never mistaken for someone else's. */
  const saving = useRef(false);
  const known = useRef<string | null>(null);
  useEffect(() => { known.current = updatedAt || null; }, [updatedAt]);
  const svg = useRef<SVGSVGElement>(null);
  /** Set when the keyboard opened the text editor, so closing it puts focus back on that item's list entry. */
  const returnFocus = useRef<string | null>(null);

  const call = useCallback(async (path: string, method = 'GET', body?: unknown) => {
    const token = await getToken();
    if (!token || !apiBase) throw connectionError(token);
    const response = await apiFetch(`${apiBase}/workspaces/${workspace.id}/whiteboards/${boardId}${path}`, { method, cache: 'no-store', headers: { Authorization: `Bearer ${token}`, ...(body ? { 'Content-Type': 'application/json' } : {}) }, body: body ? JSON.stringify(body) : undefined });
    const json = await response.json().catch(() => null);
    return { response, json };
  }, [getToken, workspace.id, boardId]);

  useEffect(() => {
    let live = true;
    void call('').then(({ response, json }) => {
      if (!live) return;
      if (!response.ok) { setStatus(apiMessage(json, t('wbe.loadFailed'))); return; }
      const board = json as BoardDetail; setName(board.name); setElements(attachArrows(board.content.elements)); setUpdatedAt(board.updatedAt); setLoaded(true);
    }).catch(() => live && setStatus(t('wbe.loadFailed')));
    return () => { live = false; };
  }, [call, t]);

  // Save a moment after the last change. A save never overwrites someone else's: a conflict asks first.
  useEffect(() => {
    if (!dirty || readOnly || conflict) return;
    const timer = setTimeout(async () => {
      const sent = latest.current;
      setStatus(t('wbe.saving'));
      saving.current = true;
      try {
        const { response, json } = await call('', 'PATCH', { elements: sent.elements, baseUpdatedAt: sent.updatedAt });
        if (response.status === 409) { setConflict(json.current as BoardDetail); setStatus(''); return; }
        if (!response.ok) { setStatus(apiMessage(json, t('wbe.saveFailed'))); return; }
        setUpdatedAt((json as BoardDetail).updatedAt);
        if (latest.current.elements === sent.elements) setDirty(false);
        setStatus(t('wbe.saved'));
      } catch { setStatus(t('wbe.saveFailed')); }
      finally { saving.current = false; }
    }, 1200);
    return () => clearTimeout(timer);
  }, [dirty, elements, updatedAt, readOnly, conflict, call, t]);

  // Near-live: every few seconds an open board checks whether someone else saved. With no unsaved changes here their version is shown at
  // once; with unsaved changes the usual choice (load theirs or keep mine) appears straight away instead of at the next save.
  useLiveRevision(known, async () => {
    if (saving.current) return known.current ?? '';
    const { response, json } = await call('/revision');
    return response.ok && typeof json?.revision === 'string' ? json.revision : known.current ?? '';
  }, async () => {
    if (saving.current || !loaded) return;
    const { response, json } = await call('');
    if (!response.ok || saving.current) return;
    const board = json as BoardDetail;
    if (board.updatedAt === latest.current.updatedAt) return;
    if (latest.current.dirty) { setConflict(board); return; }
    setElements(attachArrows(board.content.elements)); setUpdatedAt(board.updatedAt); history.current = []; future.current = [];
    setStatus(t('wbe.updatedElsewhere'));
  }, { intervalMs: 4_000, minGapMs: 2_000 });

  const commit = useCallback((next: BoardElement[], remember = true) => {
    if (remember) { history.current = [...history.current.slice(-49), latest.current.elements]; future.current = []; }
    setElements(attachArrows(next)); setDirty(true);
  }, []);
  const patch = (id: string, change: Partial<BoardElement>) => setElements((list) => attachArrows(list.map((item) => (item.id === id ? { ...item, ...change } : item))));
  const undo = useCallback(() => { const previous = history.current.pop(); if (previous) { future.current = [...future.current.slice(-49), latest.current.elements]; setElements(previous); setDirty(true); setSelected(null); } }, []);
  const redo = useCallback(() => { const next = future.current.pop(); if (next) { history.current = [...history.current.slice(-49), latest.current.elements]; setElements(next); setDirty(true); setSelected(null); } }, []);
  const remove = useCallback(() => { if (selected) { commit(latest.current.elements.filter((item) => item.id !== selected)); setSelected(null); } }, [selected, commit]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && pick) { setPick(null); document.querySelector<HTMLElement>('.board-tools [data-tool="card"]')?.focus(); return; }
      if (editing || readOnly || (event.target instanceof HTMLElement && ['INPUT', 'TEXTAREA', 'SELECT'].includes(event.target.tagName))) return;
      if (event.key === 'Delete' || event.key === 'Backspace') { event.preventDefault(); remove(); }
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'z') { event.preventDefault(); if (event.shiftKey) redo(); else undo(); }
      if (event.ctrlKey && !event.metaKey && event.key.toLowerCase() === 'y') { event.preventDefault(); redo(); }
      if (event.key === 'Escape') { setTool('select'); setSelected(null); }
      // Keyboard alternative to dragging: arrows move the selected element, Enter edits its text.
      const target = selected ? latest.current.elements.find((item) => item.id === selected) : undefined;
      if (!target || event.metaKey || event.ctrlKey || event.altKey) return;
      const step = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[event.key];
      if (step) {
        event.preventDefault();
        const dx = step[0] * nudge(event), dy = step[1] * nudge(event);
        commit(latest.current.elements.map((item) => (item.id !== target.id ? item : { ...item, x: item.x + dx, y: item.y + dy, ...(item.points ? { points: item.points.map(([x, y]) => [x + dx, y + dy] as [number, number]) } : {}), ...(item.type === 'arrow' ? { from: undefined, to: undefined } : {}) })));
      } else if (event.key === 'Enter' && enterEdits(event, target.id) && target.type !== 'arrow' && target.type !== 'pen' && target.type !== 'card') { event.preventDefault(); returnFocus.current = target.id; setEditing(target.id); }
    };
    window.addEventListener('keydown', onKey); return () => window.removeEventListener('keydown', onKey);
  }, [editing, readOnly, remove, undo, redo, pick, selected, commit]);

  const point = (event: { clientX: number; clientY: number }): [number, number] => {
    const rect = svg.current!.getBoundingClientRect(); return toWorld(view, event.clientX - rect.left, event.clientY - rect.top);
  };

  function down(event: ReactPointerEvent<SVGSVGElement>) {
    if (event.button !== 0) return;
    (event.currentTarget as Element).setPointerCapture(event.pointerId);
    const [px, py] = point(event);
    const target = (event.target as Element).closest<SVGElement>('[data-id]');
    const handle = (event.target as Element).closest('[data-handle]');
    if (!readOnly && tool === 'select' && target?.dataset.id) {
      const orig = latest.current.elements.find((item) => item.id === target.dataset.id)!;
      setSelected(orig.id); setColor(orig.color);
      gesture.current = handle ? { kind: 'resize', id: orig.id, px, py, orig } : { kind: 'move', id: orig.id, px, py, orig };
    } else if (readOnly || tool === 'select') {
      // The open text editor is left alone: it saves itself when it loses focus, which this click causes.
      setSelected(null);
      gesture.current = { kind: 'pan', sx: event.clientX, sy: event.clientY, view };
    } else if (tool === 'arrow' || tool === 'pen') {
      const id = uid();
      const startShape = latest.current.elements.find((item) => item.id === target?.dataset.id && item.type !== 'arrow' && item.type !== 'pen');
      const element: BoardElement = tool === 'pen' ? { id, type: 'pen', x: px, y: py, w: 0, h: 0, color, points: [[px, py]] } : { id, type: 'arrow', x: px, y: py, w: 0, h: 0, color, ...(startShape ? { from: startShape.id } : {}) };
      history.current = [...history.current.slice(-49), latest.current.elements]; future.current = [];
      setElements((list) => [...list, element]); gesture.current = { kind: 'draw', id, px, py };
    } else {
      const size = defaults[tool]; const id = uid();
      commit([...latest.current.elements, { id, type: tool, x: px - size.w / 2, y: py - size.h / 2, ...size, color, text: '' }]);
      // Opened a moment later: the browser moves focus on mouse-down, which would otherwise close the editor at once.
      setSelected(id); setTool('select'); window.setTimeout(() => setEditing(id), 60);
    }
  }

  function move(event: ReactPointerEvent<SVGSVGElement>) {
    const g = gesture.current; if (!g) return;
    if (g.kind === 'pan') { setView({ ...g.view, x: g.view.x + event.clientX - g.sx, y: g.view.y + event.clientY - g.sy }); return; }
    const [px, py] = point(event); const dx = px - g.px; const dy = py - g.py;
    if (g.kind === 'move') {
      const { orig } = g;
      patch(g.id, { x: orig.x + dx, y: orig.y + dy, ...(orig.points ? { points: orig.points.map(([x, y]) => [x + dx, y + dy] as [number, number]) } : {}), ...(orig.type === 'arrow' ? { from: undefined, to: undefined } : {}) });
    } else if (g.kind === 'resize') {
      patch(g.id, g.orig.type === 'arrow' ? { w: g.orig.w + dx, h: g.orig.h + dy, to: undefined } : { w: clampSize(g.orig.w + dx), h: clampSize(g.orig.h + dy) });
    } else {
      setElements((list) => list.map((item) => (item.id !== g.id ? item : item.type === 'pen' ? { ...item, points: [...(item.points ?? []), [px, py] as [number, number]].slice(-2000) } : { ...item, w: px - g.px, h: py - g.py })));
    }
  }

  function up(event: ReactPointerEvent<SVGSVGElement>) {
    const g = gesture.current; gesture.current = null; if (!g || g.kind === 'pan') return;
    if (g.kind === 'draw') {
      const drawn = latest.current.elements.find((item) => item.id === g.id);
      if (drawn && drawn.type === 'arrow' && Math.hypot(drawn.w, drawn.h) < 8) { setElements((list) => list.filter((item) => item.id !== g.id)); return; }
      if (drawn?.type === 'arrow') {
        const endId = document.elementFromPoint(event.clientX, event.clientY)?.closest<SVGElement>('[data-id]')?.dataset.id;
        const endShape = latest.current.elements.find((item) => item.id === endId && item.id !== drawn.from && item.type !== 'arrow' && item.type !== 'pen');
        if (endShape) patch(g.id, { to: endShape.id });
      }
      if (drawn?.type === 'pen') { const xs = drawn.points!.map((p) => p[0]); const ys = drawn.points!.map((p) => p[1]); patch(g.id, { x: Math.min(...xs), y: Math.min(...ys), w: Math.max(...xs) - Math.min(...xs), h: Math.max(...ys) - Math.min(...ys) }); }
      setSelected(g.id);
    } else { history.current = [...history.current.slice(-49), latest.current.elements.map((item) => (item.id === g.id ? g.orig : item))]; future.current = []; }
    setDirty(true);
  }

  function wheel(event: WheelEvent<SVGSVGElement>) {
    const rect = svg.current!.getBoundingClientRect(); const sx = event.clientX - rect.left; const sy = event.clientY - rect.top;
    if (event.ctrlKey || event.metaKey) setView((current) => zoomAt(current, sx, sy, event.deltaY < 0 ? 1.1 : 1 / 1.1));
    else setView((current) => ({ ...current, x: current.x - event.deltaX, y: current.y - event.deltaY }));
  }

  const select = elements.find((item) => item.id === selected);
  const editingElement = elements.find((item) => item.id === editing);
  const stroke = (item: BoardElement) => palette[item.color].line;
  const describe = (item: BoardElement) => { const kind = item.type === 'card' && item.entity ? t(`wbe.ent.${item.entity.type}` as Key) : t(`wbe.tool.${item.type}` as Key); const text = item.text?.trim(); return text ? `${kind}: ${text.slice(0, 80)}` : kind; };
  const body = (item: BoardElement) => item.type === 'arrow' || item.type === 'pen' ? null : item.type === 'card' ? <foreignObject x={item.x} y={item.y} width={item.w} height={item.h} pointerEvents="none"><div className="board-card"><small>{item.entity ? t(`wbe.ent.${item.entity.type}` as Key) : t('wbe.tool.card')}</small><strong>{item.text}</strong></div></foreignObject> : <foreignObject x={item.x} y={item.y} width={item.w} height={item.h} pointerEvents="none"><div className={`board-text board-text--${item.type}`}>{item.text}</div></foreignObject>;

  async function openPicker(type: EntityType) {
    setPick({ type, items: [], filter: '', loading: true });
    try {
      const token = await getToken();
      const response = await apiFetch(`${apiBase}/workspaces/${workspace.id}/${entityPaths[type].path}`, { headers: { Authorization: `Bearer ${token}` }, cache: 'no-store' });
      const rows = response.ok ? await response.json() as { id: string; title?: string; name?: string }[] : [];
      setPick((current) => (current && current.type === type ? { ...current, loading: false, items: rows.map((row) => ({ id: row.id, title: row.title ?? row.name ?? t('wbe.untitled') })).slice(0, 200) } : current));
    } catch { setPick((current) => (current ? { ...current, loading: false } : current)); }
  }
  function placeCard(entry: { id: string; title: string }) {
    if (!pick || !svg.current) return;
    const rect = svg.current.getBoundingClientRect(); const [cx, cy] = toWorld(view, rect.width / 2, rect.height / 2);
    const id = uid();
    commit([...latest.current.elements, { id, type: 'card', x: cx - 110, y: cy - 40, w: 220, h: 80, color: 'ivory', text: entry.title.slice(0, 200), entity: { type: pick.type, id: entry.id } }]);
    setSelected(id); setPick(null);
  }

  function renameBoard() {
    const next = window.prompt(t('wbe.renamePrompt'), name)?.trim(); if (!next || next === name) return;
    void call('', 'PATCH', { name: next }).then(({ response, json }) => { if (response.ok) setName(next); else setStatus(apiMessage(json, t('wbe.renameFailed'))); });
  }

  if (!loaded) return <section className="workspace-settings-page"><p role="status">{status || t('wbe.loading')}</p><Link href="/workspace/whiteboards">{t('wbe.back')}</Link></section>;
  return <section className="board">
    <header className="board-bar">
      <Link href="/workspace/whiteboards" aria-label={t('wbe.back')}>← {t('wbe.backShort')}</Link>
      <h1>{name}</h1>
      {!readOnly && <button type="button" onClick={renameBoard}>{t('wbe.rename')}</button>}
      <FavouriteStar kind="WHITEBOARD" entityId={boardId} />
      <span className="board-status" role="status">{readOnly ? t('wbe.viewOnly') : status}</span>
    </header>
    {!readOnly && <div className="board-tools" role="toolbar" aria-label={t('wbe.tools')}>
      {tools.map((id) => <button type="button" key={id} data-tool={id} aria-pressed={id === 'card' ? pick !== null : tool === id} onClick={() => (id === 'card' ? void openPicker('TASK') : setTool(id))}>{t(`wbe.tool.${id}` as Key)}</button>)}
      <span className="board-sep" />
      {colorNames.map((name) => <button key={name} className="board-swatch" type="button" aria-label={t('wbe.colour', { name: t(`wbe.c.${name}` as Key) })} aria-pressed={color === name} style={{ background: palette[name].fill, borderColor: palette[name].line }} onClick={() => { setColor(name); if (selected) { commit(latest.current.elements.map((item) => (item.id === selected ? { ...item, color: name } : item))); } }} />)}
      <span className="board-sep" />
      <button type="button" onClick={undo} title={t('wbe.undoKeys')}>{t('wbe.undo')}</button>
      <button type="button" onClick={redo} title={t('wbe.redoKeys')}>{t('wbe.redo')}</button>
      <button type="button" onClick={remove} disabled={!selected}>{t('wbe.delete')}</button>
      {select?.type === 'card' && select.entity && <Link className="board-open" href={`${entityPaths[select.entity.type].href}/${select.entity.id}`}>{t(`wbe.open.${select.entity.type}` as Key)} ↗</Link>}
      <span className="board-sep" />
      <button type="button" onClick={() => setView((current) => zoomAt(current, 400, 250, 1 / 1.2))} aria-label={t('wbe.zoomOut')}>−</button>
      <span aria-label={t('wbe.zoom', { n: Math.round(view.k * 100) })}>{Math.round(view.k * 100)}%</span>
      <button type="button" onClick={() => setView((current) => zoomAt(current, 400, 250, 1.2))} aria-label={t('wbe.zoomIn')}>+</button>
    </div>}
    {conflict && <div className="board-conflict" role="alert"><span>{t('wbe.conflict')}</span>
      <button type="button" onClick={() => { setElements(conflict.content.elements); setUpdatedAt(conflict.updatedAt); setConflict(null); setDirty(false); history.current = []; future.current = []; }}>{t('wbe.loadTheirs')}</button>
      <button type="button" onClick={() => { setUpdatedAt(conflict.updatedAt); setConflict(null); }}>{t('wbe.keepMine')}</button></div>}
    {pick && <div className="board-picker" role="dialog" aria-label={t('wbe.pickTitle')}>
      <div role="group" aria-label={t('wbe.pickWhat')}>{(Object.keys(entityPaths) as EntityType[]).map((type) => <button type="button" key={type} aria-pressed={pick.type === type} onClick={() => void openPicker(type)}>{t(`wbe.ents.${type}` as Key)}</button>)}</div>
      <input value={pick.filter} placeholder={t(`wbe.find.${pick.type}` as Key)} aria-label={t(`wbe.find.${pick.type}` as Key)} onChange={(event) => setPick({ ...pick, filter: event.target.value })} autoFocus />
      <ul>{pick.loading ? <li role="status">{t('wbe.loading')}</li> : pick.items.filter((entry) => entry.title.toLowerCase().includes(pick.filter.toLowerCase())).slice(0, 8).map((entry) => <li key={entry.id}><button type="button" onClick={() => placeCard(entry)}>{entry.title}</button></li>)}</ul>
      <button type="button" onClick={() => setPick(null)}>{t('wbe.cancel')}</button>
    </div>}
    <div className="board-canvas">
      {/* The canvas is drawn for pointers. This list is its keyboard and screen-reader way in: it shows while it has focus. */}
      {elements.length > 0 && <nav className="board-outline" aria-label={t('wbe.contents')}>
        <ul>{elements.map((item) => <li key={item.id}><button type="button" data-id={item.id} aria-pressed={selected === item.id} onClick={() => { setSelected(item.id); setColor(item.color); setTool('select'); }}>{describe(item)}</button></li>)}</ul>
        {!readOnly && <p>{t('wbe.keysHint')}</p>}
      </nav>}
      <p className="visually-hidden" role="status">{select ? t('wbe.selected', { item: describe(select) }) : ''}</p>
      <svg ref={svg} role="img" aria-label={t('wbe.canvas', { n: elements.length })} onPointerDown={down} onPointerMove={move} onPointerUp={up} onWheel={wheel} onDoubleClick={(event) => { const id = (event.target as Element).closest<SVGElement>('[data-id]')?.dataset.id; const item = elements.find((entry) => entry.id === id); if (item?.type === 'card' && item.entity) { router.push(`${entityPaths[item.entity.type].href}/${item.entity.id}`); return; } if (!readOnly && item && item.type !== 'arrow' && item.type !== 'pen') setEditing(item.id); }} style={{ cursor: tool === 'select' ? 'default' : 'crosshair' }}>
        <defs>{colorNames.map((name) => <marker key={name} id={`arrow-${name}`} viewBox="0 0 10 10" refX="8" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0 0 10 5 0 10z" fill={palette[name].line} /></marker>)}</defs>
        <g transform={`translate(${view.x} ${view.y}) scale(${view.k})`}>
          {elements.map((item) => <g key={item.id} data-id={item.id}>
            {item.type === 'card' && <rect x={item.x} y={item.y} width={item.w} height={item.h} rx={10} fill={palette[item.color].fill} stroke={stroke(item)} strokeWidth={1.5} />}
            {item.type === 'sticky' && <rect x={item.x} y={item.y} width={item.w} height={item.h} rx={4} fill={palette[item.color].fill} stroke={stroke(item)} strokeWidth={1} />}
            {item.type === 'rect' && <rect x={item.x} y={item.y} width={item.w} height={item.h} rx={8} fill="none" stroke={stroke(item)} strokeWidth={2} />}
            {item.type === 'ellipse' && <ellipse cx={item.x + item.w / 2} cy={item.y + item.h / 2} rx={item.w / 2} ry={item.h / 2} fill="none" stroke={stroke(item)} strokeWidth={2} />}
            {item.type === 'text' && <rect x={item.x} y={item.y} width={item.w} height={item.h} fill="transparent" />}
            {item.type === 'arrow' && <><line x1={item.x} y1={item.y} x2={item.x + item.w} y2={item.y + item.h} stroke="transparent" strokeWidth={14} /><line x1={item.x} y1={item.y} x2={item.x + item.w} y2={item.y + item.h} stroke={stroke(item)} strokeWidth={2.5} markerEnd={`url(#arrow-${item.color})`} /></>}
            {item.type === 'pen' && <polyline points={item.points!.map((p) => p.join(',')).join(' ')} fill="none" stroke={stroke(item)} strokeWidth={3} strokeLinecap="round" strokeLinejoin="round" />}
            {body(item)}
          </g>)}
          {select && !readOnly && (() => { const box = select.type === 'arrow' ? normalizeBox(select) : select; const hx = select.type === 'arrow' ? select.x + select.w : box.x + box.w; const hy = select.type === 'arrow' ? select.y + select.h : box.y + box.h; return <g pointerEvents="none"><rect x={box.x - 4} y={box.y - 4} width={box.w + 8} height={box.h + 8} fill="none" stroke="var(--aven-bronze)" strokeDasharray="5 4" />{select.type !== 'pen' && <rect data-id={select.id} data-handle="1" pointerEvents="all" x={hx - 6} y={hy - 6} width={12} height={12} rx={3} fill="var(--aven-bronze)" style={{ cursor: 'nwse-resize' }} />}</g>; })()}
        </g>
      </svg>
      {editingElement && <textarea className="board-editing" autoFocus aria-label={t('wbe.editText')} defaultValue={editingElement.text ?? ''} maxLength={2000} style={{ left: view.x + editingElement.x * view.k, top: view.y + editingElement.y * view.k, width: editingElement.w * view.k, height: editingElement.h * view.k, fontSize: 15 * view.k }}
        onBlur={(event) => { const text = event.target.value; commit(latest.current.elements.map((item) => (item.id === editingElement.id ? { ...item, text } : item))); setEditing(null);
          const back = returnFocus.current; returnFocus.current = null; if (back) window.requestAnimationFrame(() => document.querySelector<HTMLElement>(`.board-outline button[data-id="${back}"]`)?.focus()); }}
        onKeyDown={(event) => { if (event.key === 'Escape') (event.target as HTMLTextAreaElement).blur(); }} />}
    </div>
  </section>;
}
