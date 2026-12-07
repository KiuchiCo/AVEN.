'use client';

import Link from 'next/link';
import { useEffect, useRef, useState, type KeyboardEvent as ReactKeyboardEvent, type RefObject } from 'react';
import { useT } from '../i18n';
import type { Key } from '../i18n/en';
import { apiFetch } from './connection-error';
import type { Favourite } from './favourites';
import { NavIcon, type IconName } from './nav-icon';
import { useAuth } from './use-token';
import type { DockGroup } from './workspace-navigation';

const apiBase = process.env.NEXT_PUBLIC_API_BASE_URL?.replace(/\/$/, '');
type Destination = { href: string; key: Key; icon: IconName };
export type Project = { id: string; name: string; status: string };
const projectStatus: Record<string, Key> = { PLANNING: 'pj.s.planning', IN_PROGRESS: 'pj.s.inProgress', ON_HOLD: 'pj.s.onHold', COMPLETED: 'pj.s.completed', ARCHIVED: 'pj.s.archived' };
/** Projects shown beside the apps; the rest are a click away on the Projects page. */
const projectLimit = 8;

/**
 * The workspace's projects (not archived), most recently changed first. Read again whenever `refresh` changes (null: not at all);
 * the list already shown stays while the next one loads, or if it fails to.
 */
export function useProjects(workspaceId: string, refresh: string | null) {
  const { getToken } = useAuth();
  const [state, setState] = useState<{ list: Project[] | null; failed: boolean }>({ list: null, failed: false });
  useEffect(() => {
    if (refresh === null) return;
    let live = true;
    void (async () => {
      try {
        const token = await getToken();
        if (!token || !apiBase) throw new Error('not connected');
        const response = await apiFetch(`${apiBase}/workspaces/${workspaceId}/projects`, { cache: 'no-store', headers: { Authorization: `Bearer ${token}` } });
        if (!response.ok) throw new Error(String(response.status));
        const list = (await response.json() as Project[]).filter((project) => project.status !== 'ARCHIVED');
        if (live) setState({ list, failed: false });
      } catch { if (live) setState((before) => ({ list: before.list, failed: !before.list })); }
    })();
    return () => { live = false; };
  }, [workspaceId, getToken, refresh]);
  return state;
}

/** Two letters for a project's tile: a short first word as it is ("Q4"), else the first letters of its first two words. */
export function projectInitials(name: string) {
  const [first = '', second] = name.trim().split(/\s+/);
  const letters = [...first].length === 2 ? first : second ? `${[...first][0]}${[...second][0]}` : [...first].slice(0, 2).join('');
  return letters.toLocaleUpperCase();
}

/**
 * Every project, on the dock itself: after More apps a straight line, "Projects:", then one tile per project. It scrolls when they do
 * not all fit. Nothing (not even the line) shows until there is a project to list. Phones keep projects in More apps.
 */
export function DockProjects({ list, pathname, show, onChange }: { list: Project[] | null; pathname: string; show: boolean; onChange: () => void }) {
  const t = useT();
  const strip = useRef<HTMLUListElement>(null);
  const shown = show && list?.length ? list : null;
  useEffect(() => {
    onChange();
    const el = strip.current; if (!el) return;
    const fade = () => { el.toggleAttribute('data-more', el.scrollLeft + el.clientWidth < el.scrollWidth - 2 || el.scrollTop + el.clientHeight < el.scrollHeight - 2); };
    // A mouse wheel scrolls vertically; over a row of projects it moves the row instead of the page.
    const wheel = (event: WheelEvent) => { if (el.scrollWidth <= el.clientWidth || Math.abs(event.deltaY) <= Math.abs(event.deltaX)) return; event.preventDefault(); el.scrollLeft += event.deltaY; };
    const resize = new ResizeObserver(fade); resize.observe(el); el.addEventListener('scroll', fade, { passive: true }); el.addEventListener('wheel', wheel, { passive: false });
    el.querySelector('[aria-current="page"]')?.scrollIntoView?.({ block: 'nearest', inline: 'nearest' });
    fade();
    return () => { resize.disconnect(); el.removeEventListener('scroll', fade); el.removeEventListener('wheel', wheel); };
  }, [shown, pathname, onChange]);
  if (!shown) return null;
  return <div className="dock__projects">
    <span className="dock__projects-label" aria-hidden="true">{t('dock.projectsLabel')}</span>
    <ul ref={strip} aria-label={t('nav.projects')}>{shown.map((project) => {
      const href = `/workspace/projects/${project.id}`; const here = pathname === href || pathname.startsWith(`${href}/`);
      const status = projectStatus[project.status] ? t(projectStatus[project.status]) : '';
      return <li key={project.id}><Link className={`dock__item${here ? ' is-active' : ''}`} href={href} aria-current={here ? 'page' : undefined} draggable={false} title={status ? `${project.name} · ${status}` : project.name}>
        <i className="dock__tile" data-status={project.status} aria-hidden="true">{projectInitials(project.name)}</i><span className="dock__label">{project.name}</span>
      </Link></li>;
    })}</ul>
  </div>;
}

/**
 * The dock's More apps panel: every app that is not on the dock, in groups, and beside them the workspace's projects and pinned pages.
 * Typing filters both; arrow keys move between entries, Enter follows the first match, Escape closes and returns to the button.
 * On phones the dock's later destinations (Projects onwards) live here too, at the top.
 */
export function MoreAppsPanel({ core, groups: arranged, id, destinations, pathname, pinned, projects, canCreate, phone, isActive, onClose, opener }: {
  core: readonly string[]; groups: readonly DockGroup[]; id: string; destinations: Map<string, Destination>; pathname: string; pinned: Favourite[]; projects: ReturnType<typeof useProjects>; canCreate: boolean; phone: boolean;
  isActive: (href: string) => boolean; onClose: (refocus: boolean) => void; opener: RefObject<HTMLButtonElement | null>;
}) {
  const t = useT();
  const panel = useRef<HTMLDivElement>(null);
  const [query, setQuery] = useState('');
  const q = query.trim().toLocaleLowerCase();
  const matches = (text: string) => !q || text.toLocaleLowerCase().includes(q);

  useEffect(() => { panel.current?.querySelector<HTMLInputElement>('input')?.focus(); }, []);
  // A click anywhere else closes the panel (the button toggles it itself). Heard in the capture phase, so a page that stops the event cannot keep it open.
  useEffect(() => {
    const away = (event: PointerEvent) => { const target = event.target as Node; if (!panel.current?.contains(target) && !opener.current?.contains(target)) onClose(false); };
    document.addEventListener('pointerdown', away, true);
    return () => document.removeEventListener('pointerdown', away, true);
  }, [onClose, opener]);

  // On phones the dock shows four, so the rest of it joins the panel's first group.
  const rest = phone ? core.slice(4) : [];
  const listed = rest.length ? [{ key: 'dock.g.everyday' as Key, items: [...rest, ...(arranged.find((group) => group.key === 'dock.g.everyday')?.items ?? [])] }, ...arranged.filter((group) => group.key !== 'dock.g.everyday')] : arranged;
  const groups = [
    ...listed,
  ].map((group) => ({ ...group, items: group.items.map((href) => destinations.get(href)!).filter((item) => item && matches(t(item.key))) }))
    .filter((group) => group.items.length > 0);
  const shownPinned = pinned.filter((item) => matches(item.title));
  const shownProjects = (projects.list ?? []).filter((project) => matches(project.name)).slice(0, projectLimit);
  const nothing = q && groups.length === 0 && shownPinned.length === 0 && shownProjects.length === 0;

  function keys(event: ReactKeyboardEvent<HTMLDivElement>) {
    if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); onClose(true); return; }
    const links = [...(panel.current?.querySelectorAll<HTMLAnchorElement>('a[href]') ?? [])];
    const input = event.target instanceof HTMLInputElement;
    if (event.key === 'Enter' && input) { event.preventDefault(); links[0]?.click(); return; }
    if (!['ArrowDown', 'ArrowUp', 'ArrowRight', 'ArrowLeft'].includes(event.key) || (input && ['ArrowLeft', 'ArrowRight'].includes(event.key))) return;
    event.preventDefault(); event.stopPropagation();
    const at = links.indexOf(document.activeElement as HTMLAnchorElement);
    const step = event.key === 'ArrowDown' || event.key === 'ArrowRight' ? 1 : -1;
    if (at < 0) { links[step > 0 ? 0 : links.length - 1]?.focus(); return; }
    const next = at + step;
    if (next < 0) panel.current?.querySelector<HTMLInputElement>('input')?.focus(); else links[Math.min(next, links.length - 1)]?.focus();
  }

  const close = () => onClose(false);
  return <div ref={panel} id={id} className="more-apps" role="dialog" aria-label={t('dock.more')} onKeyDown={keys}>
    <div className="more-apps__apps">
      <label className="more-apps__find">
        <NavIcon name="search" />
        <span className="sr-only">{t('dock.find')}</span>
        <input type="search" value={query} placeholder={t('dock.find')} autoComplete="off" onChange={(event) => setQuery(event.target.value)} />
      </label>
      {groups.map((group) => <section key={group.key} className="more-apps__group" aria-label={t(group.key)}>
        <h3>{t(group.key)}</h3>
        <ul>{group.items.map((item) => <li key={item.href}>
          <Link className={`more-apps__app${isActive(item.href) ? ' is-active' : ''}`} href={item.href} aria-current={isActive(item.href) ? 'page' : undefined} onClick={close}>
            <span className="more-apps__icon"><NavIcon name={item.icon} /></span><span>{t(item.key)}</span>
          </Link>
        </li>)}</ul>
      </section>)}
      {nothing && <p className="more-apps__empty" role="status">{t('dock.noMatch', { q: query.trim() })}</p>}
    </div>
    <div className="more-apps__side">
      {shownPinned.length > 0 && <section className="more-apps__group" aria-label={t('group.favourites')}>
        <h3>{t('group.favourites')}</h3>
        <ul>{shownPinned.map((item) => <li key={item.id}><Link className={`more-apps__project${pathname === item.href ? ' is-active' : ''}`} href={item.href} aria-current={pathname === item.href ? 'page' : undefined} onClick={close}>
          <NavIcon name="folder" /><b>{item.title}</b>
        </Link></li>)}</ul>
      </section>}
      <section className="more-apps__group" aria-label={t('nav.projects')}>
        <header><h3>{t('nav.projects')}</h3><Link href="/workspace/projects" onClick={close}>{t('dock.allProjects')}</Link></header>
        {projects.failed ? <p className="more-apps__empty">{t('dock.projectsFailed')}</p>
          : !projects.list ? <p className="more-apps__empty" aria-busy="true">…</p>
          : shownProjects.length === 0 ? (!q && <p className="more-apps__empty">{t('dock.noProjects')}</p>)
          : <ul>{shownProjects.map((project) => {
            const href = `/workspace/projects/${project.id}`; const here = pathname === href || pathname.startsWith(`${href}/`);
            return <li key={project.id}><Link className={`more-apps__project${here ? ' is-active' : ''}`} href={href} aria-current={here ? 'page' : undefined} onClick={close}>
              <i data-status={project.status} aria-hidden="true" /><b>{project.name}</b>{projectStatus[project.status] && <small>{t(projectStatus[project.status])}</small>}
            </Link></li>;
          })}</ul>}
        {canCreate && !q && <Link className="more-apps__new" href="/workspace/projects?new=1" onClick={close}>{t('dock.newProject')}</Link>}
      </section>
    </div>
  </div>;
}
