'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { createContext, useCallback, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore, type KeyboardEvent as ReactKeyboardEvent, type MouseEvent as ReactMouseEvent, type PointerEvent as ReactPointerEvent } from 'react';
import { useT } from '../i18n';
import type { Key } from '../i18n/en';
import { haptic } from '../mobile/native';
import { apiFetch } from './connection-error';
import { useFavourites } from './favourites';
import { DockProjects, MoreAppsPanel, useProjects } from './more-apps';
import { NavIcon, type IconName } from './nav-icon';
import { useAuth } from './use-token';
import { arrangeDock, dockCore, moreApps, workspaceNavigation } from './workspace-navigation';
import { useDockOrder } from './experience-context';
import { useMotionLevel } from './motion/use-motion';
import { apiMessage } from './api-error';

/** Where the navigation dock floats. Saved on the account (PATCH /session/me), so it follows the person to every device. */
export type DockPosition = 'bottom' | 'left' | 'right';
export const dockPositions: readonly DockPosition[] = ['bottom', 'left', 'right'];
export const isDockPosition = (value: unknown): value is DockPosition => value === 'bottom' || value === 'left' || value === 'right';

type DockState = { position: DockPosition; setPosition: (next: DockPosition) => Promise<void> };
const DockContext = createContext<DockState | null>(null);
export const DockProvider = DockContext.Provider;
export function useDock(): DockState {
  const state = useContext(DockContext);
  if (!state) throw new Error('useDock must be used inside WorkspaceShell.');
  return state;
}

const apiBase = process.env.NEXT_PUBLIC_API_BASE_URL?.replace(/\/$/, '');

/** The dock position and how to change it: the workspace moves at once, then the choice is saved; a failed save puts it back. */
export function useDockState(saved: string | null | undefined): DockState {
  const [position, setLocal] = useState<DockPosition>(isDockPosition(saved) ? saved : 'bottom');
  const { getToken } = useAuth();
  const setPosition = useCallback(async (next: DockPosition) => {
    const before = position; if (next === before) return;
    setLocal(next);
    try {
      const token = await getToken();
      const response = await apiFetch(`${apiBase}/session/me`, { method: 'PATCH', headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ dockPosition: next === 'bottom' ? null : next }) });
      if (!response.ok) throw new Error(apiMessage((await response.json().catch(() => ({}))) as { message?: string }, 'save failed'));
    } catch (error) { setLocal(before); throw error; }
  }, [getToken, position]);
  return useMemo(() => ({ position, setPosition }), [position, setPosition]);
}

type Destination = { href: string; key: Key; icon: IconName };
/** Shorter names where the dock's width matters; everywhere else the module keeps its full name. */
const dockLabels: Partial<Record<string, Key>> = { '/workspace/tasks': 'dock.tasks', '/workspace/intelligence': 'dock.ai' };
const extra: Record<string, Destination> = { '/workspace/search': { href: '/workspace/search', key: 'shell.pageSearch', icon: 'search' }, '/workspace/settings': { href: '/workspace/settings', key: 'shell.settings', icon: 'settings' } };
const destination = (href: string, short: boolean): Destination => {
  const item = workspaceNavigation.find((entry) => entry.href === href);
  return item ? { href, key: (short && dockLabels[href]) || item.key, icon: item.icon } : extra[href];
};
/** The everyday destinations on the dock itself, in order. */
export const dockDestinations: Destination[] = dockCore.map((href) => destination(href, true));
/** Every destination, the dock's and the More apps panel's, by href (full names: the panel has room for them). */
const allDestinations = new Map<string, Destination>([...dockCore, ...moreApps.flatMap((group) => group.items)].map((href) => [href, destination(href, false)]));
/** On phones the dock keeps this many everyday destinations; the rest move to the top of the More apps panel. */
const phoneCore = 4;
/** The destination the current page belongs to: the most specific match, so /workspace/intelligence/pulse is Pulse, not AI. */
const currentOf = (pathname: string) => [...allDestinations.keys()].filter((href) => isCurrent(pathname, href)).sort((a, b) => b.length - a.length)[0];

/** At most this many whole destinations show along a bottom dock; when they do not all fit, the next one peeks in, faded, at the edge. */
const maxVisible = 8;
/** The width held for the projects after More apps before the apps give up places: the label and about two projects. */
const projectsRoom = 260;
/** The distance from one destination to the next along the dock. */
const stride = (list: HTMLElement) => { const [first, second] = list.querySelectorAll<HTMLElement>(':scope > li'); return second && first ? second.offsetLeft - first.offsetLeft : first?.offsetWidth ?? 90; };

const isCurrent = (pathname: string, href: string) => (href === '/workspace' ? pathname === href : pathname === href || pathname.startsWith(`${href}/`));

/** Tells whether a phone's on-screen keyboard is open, so the dock can get out of the way of typing. */
function useKeyboardOpen() {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    const viewport = window.visualViewport; if (!viewport) return;
    const check = () => setOpen(window.innerHeight - viewport.height > 120);
    viewport.addEventListener('resize', check); check();
    return () => viewport.removeEventListener('resize', check);
  }, []);
  return open;
}

/** Phones always get the bottom bar (the same breakpoint as dock.css), so the dock scrolls across there whatever the setting. */
const phoneQuery = '(max-width: 720px)';
const subscribePhone = (listener: () => void) => { const query = window.matchMedia(phoneQuery); query.addEventListener('change', listener); return () => query.removeEventListener('change', listener); };
const isPhone = () => window.matchMedia(phoneQuery).matches;

/**
 * AVEN's navigation: one floating dock with the everyday destinations, and a More apps button at its end that opens every other app,
 * grouped, beside the workspace's projects and pinned pages. In a window too narrow for the dock it scrolls: swipe, use a trackpad or mouse
 * wheel, drag it with the mouse, or use the arrows at its ends; More apps always stays in view. After it, a line and then every project
 * (DockProjects), except on phones. The current page is highlighted (on More apps
 * when it is one of the apps in there). It runs along the bottom (default), or down the left or right side (from Settings); on phones it is
 * always a compact bar along the bottom with four destinations and More apps. Arrow keys move between destinations.
 */
export function WorkspaceDock({ unread, workspaceId, canCreate }: { unread: number; workspaceId: string; canCreate: boolean }) {
  const t = useT();
  const pathname = usePathname();
  const { position } = useDock();
  const favourites = useFavourites();
  const keyboard = useKeyboardOpen();
  const phone = useSyncExternalStore(subscribePhone, isPhone, () => false);
  const still = useMotionLevel() === 'minimal';
  const vertical = position !== 'bottom' && !phone;
  const list = useRef<HTMLUListElement>(null);
  const nav = useRef<HTMLElement>(null);
  const drag = useRef<{ start: number; scroll: number; moved: boolean } | null>(null);
  const [edges, setEdges] = useState({ prev: false, next: false });
  const pinned = favourites?.items ?? [];
  const [openOn, setOpenOn] = useState<string | null>(null); // the page the panel was opened on: following a link closes it
  const open = openOn === pathname;
  // One read for the dock and the panel: on load, on opening the panel, and on moving to or from the Projects list or a project (where
  // they are made, renamed and archived; a project's own tabs do not count). Phones have no strip, so they read only for the panel.
  const [opened, setOpened] = useState(0);
  const area = pathname.startsWith('/workspace/projects') ? pathname.split('/').slice(0, 4).join('/') : '';
  const projects = useProjects(workspaceId, phone && !opened ? null : `${area}:${opened}`);
  const moreButton = useRef<HTMLButtonElement>(null);
  const closeMore = useCallback((refocus: boolean) => { setOpenOn(null); if (refocus) moreButton.current?.focus(); }, []);
  const current = currentOf(pathname);
  const { core, groups } = arrangeDock(...useDockOrder());
  const coreKey = core.join();
  const onDock = phone ? core.slice(0, phoneCore) : core;
  const moreCurrent = (current !== undefined && !(onDock as readonly string[]).includes(current)) || pinned.some((item) => pathname === item.href);

  // The current page's destination is brought fully into view if it is not already. Along the bottom it lands on a page boundary
  // (a whole set of destinations, then the preview), so it is never left in the faded preview.
  const reveal = useCallback((behavior: ScrollBehavior) => {
    const el = list.current; const active = el?.querySelector<HTMLElement>('.dock__item.is-active'); if (!el || !active) return;
    if (vertical) { const top = active.offsetTop; if (top < el.scrollTop || top + active.offsetHeight > el.scrollTop + el.clientHeight) el.scrollTo({ top: top - (el.clientHeight - active.offsetHeight) / 2, behavior }); return; }
    const left = active.offsetLeft; const span = stride(el); const visible = Number(el.style.getPropertyValue('--dock-visible')) || maxVisible;
    if (left >= el.scrollLeft - 1 && left + active.offsetWidth <= el.scrollLeft + visible * span + 1) return; // already fully in view
    el.scrollTo({ left: Math.floor(Math.round(left / span) / visible) * visible * span, behavior });
  }, [vertical]);

  // Where the sliding highlight sits: under the current destination, or nowhere when the page is not on the dock.
  const indicate = useCallback(() => {
    const el = list.current; if (!el) return;
    const active = el.querySelector<HTMLElement>('.dock__item.is-active');
    if (!active?.offsetWidth) { delete el.dataset.indicator; return; }
    for (const [name, value] of [['--ind-x', active.offsetLeft], ['--ind-y', active.offsetTop], ['--ind-w', active.offsetWidth], ['--ind-h', active.offsetHeight]] as const) el.style.setProperty(name, `${value}px`);
    el.dataset.indicator = '';
  }, []);

  // How many whole destinations fit (7 at most), so the dock shows that many plus a slice of the next one; which ends can still
  // scroll; and which names are cut short (those get their full name as a tooltip).
  const measure = useCallback(() => {
    const el = list.current; if (!el) return;
    if (!vertical) {
      const style = getComputedStyle(el); const item = parseFloat(style.getPropertyValue('--dock-item-w')) || 88; const gap = parseFloat(style.columnGap) || 0;
      const peek = parseFloat(style.getPropertyValue('--dock-peek')) || 0;
      const edge = parseFloat(getComputedStyle(el.parentElement as HTMLElement).getPropertyValue('--dock-gap')) || 14;
      const room = window.innerWidth - 2 * edge - (phone ? 0 : 24); // the widest the dock may be: a phone's whole width, else a margin either side
      // Padding, border, arrows and More apps; of the projects after them only a minimum is held back, as they scroll in what is left.
      const strip = (el.parentElement as HTMLElement).querySelector<HTMLElement>(':scope > .dock__projects');
      const row = strip?.querySelector('ul'); // its own content width: the strip itself may already be squeezed
      const wanted = strip && row && strip.offsetWidth ? strip.offsetWidth - row.clientWidth + row.scrollWidth : 0;
      const chrome = (el.parentElement as HTMLElement).offsetWidth - el.offsetWidth - (strip ? strip.offsetWidth - Math.min(wanted, projectsRoom) : 0);
      const fit = Math.max(3, Math.min(maxVisible, Math.floor((room - chrome - peek + gap) / (item + gap))));
      if (el.style.getPropertyValue('--dock-visible') !== String(fit)) { el.style.setProperty('--dock-visible', String(fit)); reveal('auto'); } // a new width: keep the current page whole
    }
    indicate();
    const at = vertical ? el.scrollTop : el.scrollLeft; const room = vertical ? el.scrollHeight - el.clientHeight : el.scrollWidth - el.clientWidth;
    const next = { prev: at > 2, next: at < room - 2 };
    setEdges((before) => (before.prev === next.prev && before.next === next.next ? before : next));
    el.querySelectorAll<HTMLElement>('.dock__item').forEach((item) => {
      const label = item.querySelector<HTMLElement>('.dock__label'); if (!label) return;
      const cut = label.scrollWidth > label.clientWidth + 1;
      if (cut) item.dataset.tip = label.textContent ?? ''; else delete item.dataset.tip;
    });
  }, [vertical, phone, reveal, indicate]);

  useLayoutEffect(indicate, [indicate, current, vertical, phone, coreKey]);

  useEffect(() => {
    const el = list.current; if (!el) return;
    let frame = 0; const onScroll = () => { cancelAnimationFrame(frame); frame = requestAnimationFrame(measure); };
    const resize = new ResizeObserver(onScroll); resize.observe(el); window.addEventListener('resize', onScroll);
    el.addEventListener('scroll', onScroll, { passive: true }); measure();
    // A mouse wheel scrolls vertically; over a horizontal dock it moves the dock instead of the page.
    const onWheel = (event: WheelEvent) => {
      if (vertical || Math.abs(event.deltaY) <= Math.abs(event.deltaX) || el.scrollWidth <= el.clientWidth) return;
      event.preventDefault(); el.scrollLeft += event.deltaY;
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => { cancelAnimationFrame(frame); resize.disconnect(); window.removeEventListener('resize', onScroll); el.removeEventListener('scroll', onScroll); el.removeEventListener('wheel', onWheel); };
  }, [measure, vertical, phone, coreKey]);

  // On a new page: at once on the first load, smoothly after that.
  const settled = useRef(false);
  useLayoutEffect(() => {
    const smooth = settled.current && !still; settled.current = true;
    reveal(smooth ? 'smooth' : 'auto');
  }, [pathname, reveal, still]);

  // An arrow moves by one whole set of destinations: the one that was peeking comes fully into view and the next starts to peek.
  function page(direction: 1 | -1) {
    const el = list.current; if (!el) return;
    const behavior = still ? 'auto' : 'smooth';
    if (vertical) { el.scrollBy({ top: Math.max(120, el.clientHeight * 0.75) * direction, behavior }); return; }
    const span = stride(el); const visible = Number(el.style.getPropertyValue('--dock-visible')) || maxVisible;
    const from = Math.round(el.scrollLeft / span) * span; // snapped, so a half-scrolled dock still pages to a clean boundary
    el.scrollTo({ left: from + visible * span * direction, behavior });
  }

  // Dragging with a mouse scrolls the dock; a drag never counts as a click on the destination it started on.
  function pointerDown(event: ReactPointerEvent<HTMLUListElement>) {
    if (event.pointerType !== 'mouse' || event.button !== 0 || vertical) return;
    drag.current = { start: event.clientX, scroll: event.currentTarget.scrollLeft, moved: false };
  }
  function pointerMove(event: ReactPointerEvent<HTMLUListElement>) {
    const state = drag.current; if (!state) return;
    const dx = event.clientX - state.start;
    if (!state.moved && Math.abs(dx) < 6) return;
    if (!state.moved) { state.moved = true; nav.current?.classList.add('is-dragging'); }
    event.currentTarget.scrollLeft = state.scroll - dx;
  }
  function pointerUp() { if (drag.current && !drag.current.moved) drag.current = null; nav.current?.classList.remove('is-dragging'); }
  function clickCapture(event: ReactMouseEvent) { if (drag.current?.moved) { event.preventDefault(); event.stopPropagation(); } drag.current = null; }

  // Arrow keys move between destinations (along the dock's direction), Home and End to its ends.
  function rove(event: ReactKeyboardEvent<HTMLElement>) {
    const keys = vertical ? ['ArrowUp', 'ArrowDown'] : ['ArrowLeft', 'ArrowRight'];
    if (![...keys, 'Home', 'End'].includes(event.key)) return;
    const items = [...event.currentTarget.querySelectorAll<HTMLElement>('.dock__item')].filter((item) => item.offsetParent !== null || item === document.activeElement); // phones hide some
    const at = items.indexOf(document.activeElement as HTMLElement); if (at < 0) return;
    event.preventDefault();
    const next = event.key === 'Home' ? 0 : event.key === 'End' ? items.length - 1 : (at + (event.key === keys[1] ? 1 : -1) + items.length) % items.length;
    items[next].focus();
  }

  const side = position === 'left' && !phone ? 'right' : position === 'right' && !phone ? 'left' : undefined; // where a side dock's tooltips go
  const arrow = (direction: 1 | -1) => {
    const enabled = direction < 0 ? edges.prev : edges.next;
    return <button type="button" className={`dock__arrow dock__arrow--${direction < 0 ? 'prev' : 'next'}`} aria-label={t(direction < 0 ? 'dock.prev' : 'dock.next')} data-tip={enabled ? t(direction < 0 ? 'dock.prev' : 'dock.next') : undefined} data-tip-side={side} disabled={!enabled} tabIndex={-1} onClick={() => page(direction)}>
      <svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d={direction < 0 ? 'm14.5 6-6 6 6 6' : 'm9.5 6 6 6-6 6'} /></svg>
    </button>;
  };

  return <nav ref={nav} className={`dock${keyboard ? ' is-hidden' : ''}`} data-position={position} data-prev={edges.prev || undefined} data-next={edges.next || undefined} aria-label={t('shell.navAria')} onKeyDown={rove}>
    {arrow(-1)}
    <ul ref={list} className="dock__items" onPointerDown={pointerDown} onPointerMove={pointerMove} onPointerUp={pointerUp} onPointerLeave={pointerUp} onClickCapture={clickCapture}>
      {core.map((href) => destination(href, true)).map((item) => {
        const active = item.href === current;
        return <li key={item.href}><Link className={`dock__item${active ? ' is-active' : ''}`} href={item.href} aria-current={active ? 'page' : undefined} data-tip-side={side} draggable={false} onClick={() => haptic('selection')}>
          <NavIcon name={item.icon} /><span className="dock__label">{t(item.key)}</span>
          {item.href === '/workspace/inbox' && unread > 0 && <b className="dock__badge" aria-label={t('shell.unread', { n: unread })}>{unread > 99 ? '99+' : unread}</b>}
        </Link></li>;
      })}
    </ul>
    {arrow(1)}
    <button ref={moreButton} type="button" className={`dock__item dock__more${moreCurrent || open ? ' is-active' : ''}`} aria-expanded={open} aria-controls="dock-more-apps" aria-haspopup="dialog" data-tip-side={side} onClick={() => { haptic('selection'); setOpenOn(open ? null : pathname); if (!open) setOpened((count) => count + 1); }}>
      <NavIcon name="apps" /><span className="dock__label">{t('dock.more')}</span>
    </button>
    <DockProjects list={projects.list} pathname={pathname} show={!phone} onChange={measure} />
    {open && <MoreAppsPanel core={core} groups={groups} id="dock-more-apps" destinations={allDestinations} pathname={pathname} pinned={pinned} projects={projects} canCreate={canCreate} phone={phone} isActive={(href) => href === current} onClose={closeMore} opener={moreButton} />}
  </nav>;
}
