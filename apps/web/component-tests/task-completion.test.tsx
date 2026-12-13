import { cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { MyTasksWorkspace } from '../app/workspace/workspace-productivity';

const api = vi.hoisted(() => ({ ok: true, calls: 0 }));
vi.hoisted(() => { process.env.NEXT_PUBLIC_API_BASE_URL = 'http://api.test'; });
vi.mock('../app/workspace/use-token', () => { const getToken = async () => 'token'; return { useAuth: () => ({ getToken }) }; });
vi.mock('../app/workspace/workspace-shell', () => { const session = { workspace: { id: 'w' }, user: { id: 'u' } }; return { useWorkspaceSession: () => session }; });
vi.mock('../app/workspace/experience-context', () => ({ useExperienceContent: () => null }));
vi.mock('../app/workspace/connection-error', () => ({
  connectionError: () => new Error('offline'),
  apiFetch: async (url: string, options?: { method?: string }) => {
    if (options?.method === 'PATCH') return { ok: api.ok, json: async () => ({}) };
    api.calls += 1;
    const task = { id: 'a', title: 'Write brief', status: 'TODO', priority: 'LOW', labels: [], dueAt: null, project: null, events: [] };
    return { ok: true, json: async () => (url.includes('/overview') ? { stats: { open: 1, today: 0, week: 0, high: 0 }, labels: [], focus: null, groups: [{ key: '5', count: 1, items: [task] }] } : []) };
  },
}));

afterEach(() => { cleanup(); api.calls = 0; });

describe('completing a task', () => {
  it.each([[true, 1], [false, 0]])('celebrates only when the server accepts it (accepted: %s)', async (ok, bursts) => {
    api.ok = ok;
    render(<MyTasksWorkspace />);
    const box = await screen.findByRole('checkbox');
    const before = api.calls;
    await userEvent.click(box);
    await waitFor(() => expect(api.calls).toBeGreaterThan(before)); // the reload after the save
    await waitFor(() => expect(document.querySelectorAll('.mo-celebrate')).toHaveLength(bursts));
    // The reload clears page errors, so a refused change has to be said again after it.
    if (!ok) expect((await screen.findByRole('alert')).textContent).toBeTruthy();
    else expect(screen.queryByRole('alert')).toBeNull();
  });
});
