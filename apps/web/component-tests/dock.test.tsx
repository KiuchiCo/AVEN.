import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';

let pathname = '/workspace';
vi.mock('next/navigation', () => ({ usePathname: () => pathname, useRouter: () => ({ push: vi.fn() }) }));
vi.mock('@clerk/nextjs', () => ({ useAuth: () => ({ isLoaded: true, getToken: async () => 'test-token' }) }));
vi.mock('../app/workspace/favourites', () => ({ useFavourites: () => ({ items: [{ id: 'f1', href: '/workspace/documents/d1', title: 'Launch plan' }] }) }));
const { DockProvider, WorkspaceDock, useDock, useDockState } = await import('../app/workspace/dock');
const { DockCard } = await import('../app/workspace/settings/dock-card');
const { dockOrder } = await import('../app/workspace/workspace-navigation');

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

describe('the dock', () => {
  it('links to every destination once, then pinned pages, with no Apps menu', () => {
    render(<Harness><WorkspaceDock unread={3} /></Harness>);
    const nav = screen.getByRole('navigation', { name: 'Workspace navigation' });
    const hrefs = within(nav).getAllByRole('link').map((link) => link.getAttribute('href'));
    expect(hrefs).toEqual([...dockOrder, '/workspace/documents/d1']);
    expect(within(nav).queryByRole('button', { name: /apps/i })).toBeNull();
    expect(within(nav).getByRole('link', { name: /Inbox/ }).contains(within(nav).getByLabelText('3 unread'))).toBe(true);
    expect((within(nav).getByRole('button', { name: 'Show earlier destinations' }) as HTMLButtonElement).disabled).toBe(true);
  });

  it('highlights the destination a nested page belongs to, and only that one', () => {
    pathname = '/workspace/knowledge/review';
    render(<Harness><WorkspaceDock unread={0} /></Harness>);
    const current = screen.getAllByRole('link').filter((link) => link.getAttribute('aria-current') === 'page');
    expect(current.map((link) => link.textContent)).toEqual(['Knowledge']);
  });

  it('moves focus along the dock with the arrow keys, Home and End', () => {
    render(<Harness><WorkspaceDock unread={0} /></Harness>);
    const home = screen.getByRole('link', { name: 'Home' }); home.focus();
    fireEvent.keyDown(home, { key: 'ArrowRight' }); expect(document.activeElement).toBe(screen.getByRole('link', { name: /Inbox/ }));
    fireEvent.keyDown(document.activeElement!, { key: 'ArrowLeft' }); expect(document.activeElement).toBe(home);
    fireEvent.keyDown(home, { key: 'End' }); expect(document.activeElement).toBe(screen.getByRole('link', { name: /Launch plan/ }));
    fireEvent.keyDown(document.activeElement!, { key: 'Home' }); expect(document.activeElement).toBe(home);
  });
});
