'use client';

import { UserButton } from '@clerk/nextjs';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { Fragment, createContext, useContext, useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from 'react';
import type { WorkspaceSession } from './layout';
import { timeZoneCookie, timeZoneCookieValue } from '../time-zone-script';
import type { Key } from '../i18n/en';
import { LanguageProvider, translate } from '../i18n';
import { FavouritesProvider } from './favourites';
import { workspaceNavigation } from './workspace-navigation';
import { OfflineBanner } from './offline-banner';
import { CaptureSync } from './capture-sync';
import { TaskSyncBanner, TaskSyncProvider } from './task-sync';
import { WorkspaceSwitcher } from './workspace-switcher';
import { NativeEvents } from '../mobile/native-events';
import { apiFetch } from './connection-error';
import { useAuth } from './use-token';
import { TooltipLayer } from './tooltips';
import { NavIcon } from './nav-icon';
import { DockProvider, WorkspaceDock, useDockState } from './dock';
import { ExperienceProvider } from './experience-context';
import { ExperienceNotes } from './experience-notes';
import { usePresence } from './motion/use-presence';
import { MotionProvider, useIntro, useMotionState } from './motion/use-motion';

const WorkspaceContext = createContext<WorkspaceSession | null>(null);
const apiBase = process.env.NEXT_PUBLIC_API_BASE_URL?.replace(/\/$/, '');

export function useWorkspaceSession() {
  const session = useContext(WorkspaceContext);
  if (!session) throw new Error('useWorkspaceSession must be used inside WorkspaceShell.');
  return session;
}

const noSubscription = () => () => undefined;

export function WorkspaceShell({ session, children }: Readonly<{ session: WorkspaceSession; children: ReactNode }>) {
  // Pages show dates and times in this person's own locale and time zone, which the server can't know. Rendering page
  // content only once the browser has taken over means the server's guess is never compared with the real thing.
  const ready = useSyncExternalStore(noSubscription, () => true, () => false);
  const pathname = usePathname();
  const router = useRouter();
  const dock = useDockState(session.user.dockPosition);
  const motion = useMotionState(session.user.motionLevel);
  const intro = useIntro();
  const [createOpen, setCreateOpen] = useState(false);
  const createRef = useRef<HTMLDivElement>(null);
  const createMenu = usePresence(createOpen);
  const { getToken } = useAuth();
  const [unread, setUnread] = useState(0);
  const [planName, setPlanName] = useState('');
  const [viewOnly, setViewOnly] = useState(false);
  const t = (key: Key, values?: Record<string, string | number>) => translate(session.user.language, key, values);
  // Detail pages (a task, a project's board) take their section's name, so the bar never falls back to a generic title.
  const activeItem = workspaceNavigation.filter((item) => pathname === item.href || (item.href !== '/workspace' && pathname.startsWith(`${item.href}/`))).sort((a, b) => b.href.length - a.href.length)[0];
  const pageTitle = pathname === '/workspace/search' ? t('shell.pageSearch') : pathname.startsWith('/workspace/settings') ? t('shell.settings') : activeItem ? t(activeItem.key) : t('shell.pageWorkspace');

  // A time zone chosen on another device is applied here too: remember it in the cookie the page reads on load, then reload once.
  useEffect(() => {
    const wanted = session.user.timeZone ?? null;
    const current = document.cookie.match(new RegExp(`(?:^|; )${timeZoneCookie}=([^;]+)`));
    const have = current ? decodeURIComponent(current[1]) : null;
    if (wanted === have) return;
    try { if (sessionStorage.getItem('aven-tz-synced')) return; sessionStorage.setItem('aven-tz-synced', '1'); } catch { return; }
    document.cookie = timeZoneCookieValue(wanted);
    window.location.reload();
  }, [session.user.timeZone]);

  // The top bar and dock show real numbers: unread notifications and the workspace's plan. The plan changes rarely, so it is read again at most once a minute, not on every page change.
  const planRead = useRef({ workspace: '', at: 0 });
  useEffect(() => {
    let live = true;
    void (async () => {
      const token = await getToken(); if (!token || !apiBase) return;
      const headers = { Authorization: `Bearer ${token}` };
      const planStale = planRead.current.workspace !== session.workspace.id || Date.now() - planRead.current.at > 60_000;
      if (planStale) planRead.current = { workspace: session.workspace.id, at: Date.now() };
      const [dashboard, billing] = await Promise.all([apiFetch(`${apiBase}/workspaces/${session.workspace.id}/dashboard`, { headers, cache: 'no-store' }), planStale ? apiFetch(`${apiBase}/workspaces/${session.workspace.id}/billing`, { headers, cache: 'no-store' }) : null]);
      if (!live) return;
      if (dashboard.ok) setUnread(Number((await dashboard.json() as { unreadInbox?: number }).unreadInbox ?? 0));
      if (billing?.ok) { const plan = await billing.json() as { plan?: { name?: string }; readOnly?: boolean }; setPlanName(String(plan.plan?.name ?? '')); setViewOnly(plan.readOnly === true); }
    })().catch(() => undefined);
    return () => { live = false; };
  }, [getToken, pathname, session.workspace.id]);


  // Escape or a click outside closes the create menu.
  useEffect(() => {
    if (!createOpen) return;
    function onKey(event: KeyboardEvent) { if (event.key === 'Escape') setCreateOpen(false); }
    function onPointer(event: PointerEvent) { if (createRef.current && !createRef.current.contains(event.target as Node)) setCreateOpen(false); }
    window.addEventListener('keydown', onKey);
    window.addEventListener('pointerdown', onPointer);
    return () => { window.removeEventListener('keydown', onKey); window.removeEventListener('pointerdown', onPointer); };
  }, [createOpen]);

  useEffect(() => {
    function handleShortcut(event: KeyboardEvent) {
      if (event.defaultPrevented) return; // the document editor uses Cmd/Ctrl + K for links when text is selected
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        router.push('/workspace/search');
      }
    }
    window.addEventListener('keydown', handleShortcut);
    return () => window.removeEventListener('keydown', handleShortcut);
  }, [router]);

  return (
    <WorkspaceContext.Provider value={session}>
      <LanguageProvider language={session.user.language}>
      <FavouritesProvider workspaceId={session.workspace.id}>
      <TaskSyncProvider>
      <NativeEvents />
      <TooltipLayer />
      <MotionProvider value={motion}>
      <DockProvider value={dock}>
      <ExperienceProvider language={session.user.language}>
      <div className="workspace-app" data-dock={dock.position} data-motion={motion.saved} data-entrance={intro ? 'intro' : undefined}>
        <a className="workspace-skip" href="#workspace-content">{t('shell.skip')}</a>
        <div className="workspace-main">
          <header className="workspace-topbar">
            <div className="workspace-topbar__leading">
              <Link className="workspace-topbar__brand" href="/workspace" aria-label={t('ws.home')}>AVEN<span>.</span></Link>
              <WorkspaceSwitcher session={session} />
              <div className="workspace-history" role="group" aria-label={t('shell.history')}>
                <button type="button" onClick={() => router.back()} aria-label={t('shell.back')}><NavIcon name="back" /></button>
                <button type="button" onClick={() => window.history.forward()} aria-label={t('shell.forward')}><NavIcon name="forward" /></button>
              </div>
              {pathname !== '/workspace' && <p className="workspace-breadcrumb"><strong>{pageTitle}</strong></p>}
            </div>
            <div className="workspace-topbar__actions">
              {/* The visible words are the link's name (WCAG 2.5.3); on narrow screens they are hidden visually, not removed. */}
              <Link className="workspace-topbar__search" href="/workspace/search">
                <NavIcon name="search" />
                <span>{t('shell.searchPlaceholder')}</span><kbd aria-hidden="true">⌘K</kbd>
              </Link>
              <Link className="workspace-bell" href="/workspace/inbox" aria-label={unread > 0 ? `${t('nav.inbox')}, ${t('shell.unread', { n: unread })}` : t('nav.inbox')}><NavIcon name="bell" />{unread > 0 && <i aria-hidden="true" />}</Link>
              {session.workspace.role !== 'GUEST' && <div className="workspace-create" ref={createRef}>
              <button
                className="workspace-create-button"
                onClick={() => setCreateOpen((open) => !open)}
                aria-expanded={createOpen}
                aria-controls="workspace-create-menu"
              >
                {t('shell.create')} <svg className="workspace-create-button__chevron" aria-hidden="true" viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="m6 9 6 6 6-6" /></svg>
              </button>
              {createMenu.present && (
                <div id="workspace-create-menu" className="workspace-create-menu mo-dropdown" {...createMenu.props}>
                  <p>{t('shell.createHint')}</p>
                  <Link href="/workspace/projects" onClick={() => setCreateOpen(false)}><NavIcon name="projects" /> {t('nav.projects')}</Link>
                  <Link href="/workspace/tasks" onClick={() => setCreateOpen(false)}><NavIcon name="tasks" /> {t('shell.createTasks')}</Link>
                  <Link href="/workspace/documents" onClick={() => setCreateOpen(false)}><NavIcon name="documents" /> {t('nav.documents')}</Link>
                  <Link href="/workspace/databases" onClick={() => setCreateOpen(false)}><NavIcon name="databases" /> {t('nav.databases')}</Link>
                </div>
              )}
              </div>}
              <Link className="workspace-topbar__settings" href="/workspace/settings" aria-label={t('shell.settings')} title={t('shell.settings')}><NavIcon name="settings" /></Link>
              <div className="workspace-topbar__account" title={planName ? `${session.user.displayName} · ${t('shell.plan', { name: planName })}` : session.user.displayName}><UserButton /></div>
            </div>
          </header>

          <main id="workspace-content" className="workspace-content" tabIndex={-1}>
            <OfflineBanner />
            {viewOnly ? <p className="workspace-readonly-banner" role="status">{t('shell.viewOnly')} <Link href="/workspace/settings">{t('shell.viewOnlyAction')}</Link></p> : null}
            <TaskSyncBanner />
            <CaptureSync />
            {session.workspace.role === 'GUEST' && <p className="workspace-readonly-banner" role="status">{t('shell.guest')}</p>}
            {ready && <ExperienceNotes />}
            {ready ? <Fragment key={session.workspace.id}>{children}</Fragment> : <div className="ds-skeleton" aria-busy="true" aria-label={t('shell.loading')}><i /><i /><i /></div>}
          </main>
        </div>
        <WorkspaceDock unread={unread} workspaceId={session.workspace.id} canCreate={session.workspace.role !== 'GUEST'} />
      </div>
      </ExperienceProvider>
      </DockProvider>
      </MotionProvider>
      </TaskSyncProvider>
      </FavouritesProvider>
      </LanguageProvider>
    </WorkspaceContext.Provider>
  );
}
