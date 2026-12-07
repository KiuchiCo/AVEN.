import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useCallback, useState } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { CommandBar } from '../app/workspace/intelligence/command-bar';
import { accessibilityProblems } from './axe';

// The workspace API is replaced by one recording stub, so the test sees exactly which calls the screen makes and when.
const api = vi.hoisted(() => ({ call: vi.fn() }));
vi.mock('../app/workspace/intelligence/hub', () => ({
  useLoad: () => ({ data: null }),
  useAction: () => {
    const [busy, setBusy] = useState(false); const [error, setError] = useState('');
    const run = useCallback(async (work: (call: typeof api.call) => Promise<unknown>, after?: (result: never) => void) => {
      setBusy(true); setError('');
      try { const result = await work(api.call); after?.(result as never); return result; } catch (reason) { setError(reason instanceof Error ? reason.message : String(reason)); return undefined; } finally { setBusy(false); }
    }, []);
    return { run, busy, error, notice: '', setNotice: () => undefined, setError, readOnly: false, call: api.call };
  },
}));

const plan = {
  id: 'run-1', intent: 'multi', needsConfirmation: true, credits: 2,
  commands: [{ text: 'create task Prep slides', accepted: true }, { text: 'delete every task', accepted: false, reason: 'Not one of the commands AVEN understands.' }, { text: 'remember that Friday is demo day', accepted: true }],
  steps: [
    { id: 's1', kind: 'write', action: 'create_task', label: 'create task Prep slides: Create a task', preview: '“Prep slides”, assigned to you' },
    { id: 's2', kind: 'write', action: 'remember', label: 'remember that Friday is demo day: Remember this for you', preview: '“Friday is demo day”' },
  ],
};
const urls = () => api.call.mock.calls.map((args) => args[0]);

describe('Universal Command: several steps', () => {
  beforeEach(() => { api.call.mockReset(); });

  it('shows one preview with what is reversible, runs nothing before Confirm, and runs only the included steps after it', async () => {
    const user = userEvent.setup();
    api.call.mockImplementation(async (url: string) => url === '/command/plan' ? plan : { status: 'EXECUTED', log: [{ stepId: 's1', status: 'DONE', message: 'Created.' }, { stepId: 's2', status: 'SKIPPED', message: 'Skipped.' }] });
    const { container } = render(<CommandBar query="reorganise my week" />);
    await user.click(screen.getByRole('button', { name: 'Plan several steps with AI' }));
    expect(urls()).toEqual(['/command/plan']);
    const list = await screen.findByRole('list', { name: 'Steps to run' });
    expect(list.textContent).toContain('Can be undone in Approvals');
    expect(list.textContent).toContain('Not undone automatically');
    expect(screen.getByText('Refused')).toBeTruthy();
    expect(screen.getByText(/Not one of the commands/)).toBeTruthy();
    expect(urls().some((url: string) => url.includes('execute'))).toBe(false);
    expect(await accessibilityProblems(container)).toEqual([]);
    await user.click(screen.getAllByRole('checkbox')[1]); // leave the second step out
    await user.click(screen.getByRole('button', { name: 'Confirm and run' }));
    expect(api.call).toHaveBeenLastCalledWith('/command/run-1/execute', { method: 'POST', body: { skip: ['s2'] } });
    expect((await screen.findByRole('status')).textContent).toContain('All steps ran.');
  });

  it('Cancel discards the plan and nothing is executed', async () => {
    const user = userEvent.setup();
    api.call.mockImplementation(async (url: string) => url === '/command/plan' ? plan : {});
    render(<CommandBar query="reorganise my week" />);
    await user.click(screen.getByRole('button', { name: 'Plan several steps with AI' }));
    await user.click(await screen.findByRole('button', { name: 'Cancel' }));
    await waitFor(() => expect(screen.queryByRole('list', { name: 'Steps to run' })).toBeNull());
    expect(urls()).toEqual(['/command/plan', '/command/run-1/cancel']);
  });

  it('says plainly when a step failed and the rest did not run', async () => {
    const user = userEvent.setup();
    api.call.mockImplementation(async (url: string) => url === '/command/plan' ? plan : { status: 'PARTIAL', log: [{ stepId: 's1', status: 'DONE', message: 'Created.' }, { stepId: 's2', status: 'FAILED', message: 'No memory allowed.' }] });
    render(<CommandBar query="reorganise my week" />);
    await user.click(screen.getByRole('button', { name: 'Plan several steps with AI' }));
    await user.click(await screen.findByRole('button', { name: 'Confirm and run' }));
    expect((await screen.findByRole('alert')).textContent).toContain('Some steps did not run');
    expect(screen.getByText('No memory allowed.')).toBeTruthy();
  });

  it('a refusal from the server (no provider, no credits) is shown as an error and nothing is previewed', async () => {
    const user = userEvent.setup();
    api.call.mockRejectedValue(new Error('This workspace has used the AI credits included in the Free plan for this billing month.'));
    render(<CommandBar query="reorganise my week" />);
    await user.click(screen.getByRole('button', { name: 'Plan several steps with AI' }));
    expect((await screen.findByRole('alert')).textContent).toContain('Free plan');
    expect(screen.queryByRole('button', { name: 'Confirm and run' })).toBeNull();
  });

  it('when the model suggested nothing runnable there is nothing to confirm', async () => {
    const user = userEvent.setup();
    api.call.mockResolvedValue({ id: 'r2', intent: 'multi', needsConfirmation: false, steps: [], commands: [{ text: 'email everyone', accepted: false, reason: 'Not one of the commands AVEN understands.' }] });
    render(<CommandBar query="reorganise my week" />);
    await user.click(screen.getByRole('button', { name: 'Plan several steps with AI' }));
    expect((await screen.findByText(/did not suggest any step you can run/)).textContent).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Confirm and run' })).toBeNull();
  });
});
