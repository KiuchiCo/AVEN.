import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';

process.env.NEXT_PUBLIC_API_BASE_URL ??= 'http://api.test';
let pathname = '/workspace';
vi.mock('next/navigation', () => ({ usePathname: () => pathname, useRouter: () => ({ push: vi.fn() }) }));
vi.mock('@clerk/nextjs', () => ({ useAuth: () => ({ isLoaded: true, getToken: async () => 'test-token' }) }));
vi.mock('../app/workspace/favourites', () => ({ useFavourites: () => ({ items: [{ id: 'f1', href: '/workspace/documents/d1', title: 'Launch plan' }] }) }));
const { DockProvider, WorkspaceDock, useDock, useDockState } = await import('../app/workspace/dock');
const { DockCard } = await import('../app/workspace/settings/dock-card');
const { projectInitials } = await import('../app/workspace/more-apps');
const { dockCore, moreApps } = await import('../app/workspace/workspace-navigation');

function Harness({ saved, children }: { saved?: string | null; children: ReactNode }) {
  const dock = useDockState(saved);
  return <DockProvider value={dock}><Shown />{children}</DockProvider>;
}
function Shown() { return <output data-testid="position">{useDock().position}</output>; }
const respond = (ok: boolean) => vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response(JSON.stringify(ok ? {} : { message: 'nope' }), { status: ok ? 200 : 500, headers: { 'content-type': 'application/json' } }));

afterEach(() => { vi.restoreAllMocks(); pathname = '/workspace'; });

describe('dock position setting', () => {
  it('starts at the saved position (bottom when none), moves at once when another is chosen, and saves it on the account', async () => {
    const fetch = respond(true);
    render(<Harness><DockCard /></Harness>);
    expect(screen.getByTestId('position').textContent).toBe('bottom');
    expect((screen.getByRole('radio', { name: /Bottom/ }) as HTMLInputElement).checked).toBe(true);
    fireEvent.click(screen.getByRole('radio', { name: /Left/ }));
    expect(screen.getByTestId('position').textContent).toBe('left'); // before the save answers
    await screen.findByText('Dock position saved.');
    const [url, init] = fetch.mock.calls[0] as [string, RequestInit];
    expect(url).toMatch(/\/session\/me$/); expect(init.method).toBe('PATCH'); expect(JSON.parse(String(init.body))).toEqual({ dockPosition: 'left' });
    fireEvent.click(screen.getByRole('radio', { name: /Bottom/ }));
    await waitFor(() => expect(JSON.parse(String((fetch.mock.calls[1] as [string, RequestInit])[1].body))).toEqual({ dockPosition: null }));
  });

  it('puts the dock back and says so when the save fails', async () => {
    respond(false);
    render(<Harness saved="right"><DockCard /></Harness>);
    expect((screen.getByRole('radio', { name: /Right/ }) as HTMLInputElement).checked).toBe(true);
    fireEvent.click(screen.getByRole('radio', { name: /Bottom/ }));
    expect((await screen.findByRole('alert')).textContent).toContain('Could not save the dock position');
    expect(screen.getByTestId('position').textContent).toBe('right');
  });

  it('ignores a saved value it does not know', () => {
    render(<Harness saved="top"><DockCard /></Harness>);
    expect(screen.getByTestId('position').textContent).toBe('bottom');
  });
});

const Dock = ({ unread = 0 }: { unread?: number }) => <Harness><WorkspaceDock unread={unread} workspaceId="w1" canCreate /></Harness>;
const projects = [{ id: 'p1', name: 'Website Redesign', status: 'IN_PROGRESS' }, { id: 'p2', name: 'Old archive', status: 'ARCHIVED' }, { id: 'p3', name: 'Mobile App Launch', status: 'PLANNING' }];
// A new Response each time: the list is read again when the panel opens.
const serveProjects = () => vi.spyOn(globalThis, 'fetch').mockImplementation(async () => new Response(JSON.stringify(projects), { status: 200, headers: { 'content-type': 'application/json' } }));

describe('the dock', () => {
  it('lists every live project after More apps, with a short tile each, and marks the one open', async () => {
    pathname = '/workspace/projects/p3/tasks';
    serveProjects();
    render(<Dock />);
    const list = await screen.findByRole('list', { name: 'Projects' });
    expect(within(list).getAllByRole('link').map((link) => link.getAttribute('href'))).toEqual(['/workspace/projects/p1', '/workspace/projects/p3']);
    expect(within(list).getByRole('link', { name: 'Website Redesign' }).title).toBe('Website Redesign · In progress');
    expect(within(list).getByRole('link', { name: 'Mobile App Launch' }).getAttribute('aria-current')).toBe('page');
    expect(screen.getByRole('button', { name: 'More apps' }).compareDocumentPosition(list) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(globalThis.fetch).toHaveBeenCalledTimes(1);
    expect(['Website Redesign', 'Q4 Marketing Campaign', 'Empty', 'x'].map(projectInitials)).toEqual(['WR', 'Q4', 'EM', 'X']);
  });

  it('holds only the everyday destinations, then More apps; pinned pages are in the panel, not on the dock', () => {
    respond(false); // no projects to show
    render(<Dock unread={3} />);
    const nav = screen.getByRole('navigation', { name: 'Workspace navigation' });
    expect(within(nav).getAllByRole('link').map((link) => link.getAttribute('href'))).toEqual([...dockCore]);
    const more = within(nav).getByRole('button', { name: 'More apps' });
    expect(more.getAttribute('aria-expanded')).toBe('false');
    expect(within(nav).getByRole('link', { name: /Inbox/ }).contains(within(nav).getByLabelText('3 unread'))).toBe(true);
  });

  it('highlights the most specific destination: a page behind More apps lights up the button, not AI or anything else on the dock', () => {
    pathname = '/workspace/intelligence/pulse';
    render(<Dock />);
    expect(screen.getAllByRole('link').filter((link) => link.getAttribute('aria-current') === 'page')).toEqual([]);
    expect(screen.getByRole('button', { name: 'More apps' }).className).toContain('is-active');
    serveProjects(); fireEvent.click(screen.getByRole('button', { name: 'More apps' }));
    const current = within(screen.getByRole('dialog', { name: 'More apps' })).getAllByRole('link').filter((link) => link.getAttribute('aria-current') === 'page');
    expect(current.map((link) => link.textContent)).toEqual(['Pulse']);
  });

  it('a nested page of an everyday destination highlights that destination only', () => {
    pathname = '/workspace/projects/p1/tasks';
    render(<Dock />);
    expect(screen.getAllByRole('link').filter((link) => link.getAttribute('aria-current') === 'page').map((link) => link.textContent)).toEqual(['Projects']);
    expect(screen.getByRole('button', { name: 'More apps' }).className).not.toContain('is-active');
  });

  it('More apps lists every other app, pinned pages and the live projects (not archived ones), filters them, and closes with Escape', async () => {
    const fetch = serveProjects();
    render(<Dock />);
    const more = screen.getByRole('button', { name: 'More apps' });
    fireEvent.click(more);
    const panel = screen.getByRole('dialog', { name: 'More apps' });
    expect(more.getAttribute('aria-expanded')).toBe('true');
    const hrefs = () => within(panel).getAllByRole('link').map((link) => link.getAttribute('href'));
    for (const href of moreApps.flatMap((group) => group.items)) expect(hrefs()).toContain(href);
    for (const href of dockCore.filter((href) => href !== '/workspace/projects')) expect(hrefs()).not.toContain(href);
    expect(within(panel).getByRole('link', { name: /Launch plan/ }).getAttribute('href')).toBe('/workspace/documents/d1');
    await within(panel).findByRole('link', { name: /Website Redesign/ });
    expect(String(fetch.mock.calls[0][0])).toMatch(/\/workspaces\/w1\/projects$/);
    expect(within(panel).queryByText('Old archive')).toBeNull();
    expect(within(panel).getByRole('link', { name: '+ New project' }).getAttribute('href')).toBe('/workspace/projects?new=1');

    const find = within(panel).getByRole('searchbox');
    expect(document.activeElement).toBe(find);
    fireEvent.change(find, { target: { value: 'mobile' } });
    expect(hrefs()).toEqual(['/workspace/projects', '/workspace/projects/p3']);
    fireEvent.change(find, { target: { value: 'zzz' } });
    expect(within(panel).getByRole('status').textContent).toContain('Nothing matches');
    fireEvent.change(find, { target: { value: 'white' } });
    fireEvent.keyDown(find, { key: 'ArrowDown' });
    expect(document.activeElement?.getAttribute('href')).toBe('/workspace/whiteboards');
    fireEvent.keyDown(document.activeElement!, { key: 'Escape' });
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(document.activeElement).toBe(more);
  });

  it('closes on a click anywhere outside, even on something that stops the event, and on its own button; not on a click inside', () => {
    respond(false);
    render(<><Dock /><div data-testid="page" ref={(el) => el?.addEventListener('pointerdown', (event) => event.stopPropagation())}>page</div></>);
    const more = screen.getByRole('button', { name: 'More apps' });
    fireEvent.click(more);
    fireEvent.pointerDown(screen.getByRole('searchbox'));
    expect(screen.queryByRole('dialog')).not.toBeNull();
    fireEvent.pointerDown(screen.getByTestId('page'));
    expect(screen.queryByRole('dialog')).toBeNull();
    fireEvent.click(more); fireEvent.pointerDown(more); fireEvent.click(more);
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('moves focus along the dock with the arrow keys, Home and End, ending on More apps', () => {
    render(<Dock />);
    const home = screen.getByRole('link', { name: 'Home' }); home.focus();
    fireEvent.keyDown(home, { key: 'ArrowRight' }); expect(document.activeElement).toBe(screen.getByRole('link', { name: /Inbox/ }));
    fireEvent.keyDown(document.activeElement!, { key: 'ArrowLeft' }); expect(document.activeElement).toBe(home);
    fireEvent.keyDown(home, { key: 'End' }); expect(document.activeElement).toBe(screen.getByRole('button', { name: 'More apps' }));
    fireEvent.keyDown(document.activeElement!, { key: 'Home' }); expect(document.activeElement).toBe(home);
  });
});
