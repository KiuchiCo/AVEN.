import { describe, expect, it } from 'vitest';
import { moveTask } from '../app/workspace/workspace-productivity';

const row = (id: string, status: string) => ({ id, title: id, status, priority: 'MEDIUM', labels: [], dueAt: null, project: null, events: [] });
const overview = (groups: { key: string; ids: [string, string][] }[]) => ({ stats: { open: 0, today: 0, week: 0, high: 0 }, labels: [], focus: null, groups: groups.map((group) => ({ key: group.key, count: group.ids.length + 10, items: group.ids.map(([id, status]) => row(id, status)) })) });

describe('My Tasks right after a status change (before the server answers)', () => {
  it('completing in the open list removes the row and lowers its group count', () => {
    const next = moveTask(overview([{ key: '2', ids: [['a', 'TODO'], ['b', 'TODO']] }]), 'a', 'COMPLETED', { board: false, openOnly: true, completedOnly: false });
    expect(next.groups[0].items.map((item) => item.id)).toEqual(['b']);
    expect(next.groups[0].count).toBe(11);
  });
  it('in the full list the row stays and shows its new status', () => {
    const next = moveTask(overview([{ key: '2', ids: [['a', 'TODO']] }]), 'a', 'COMPLETED', { board: false, openOnly: false, completedOnly: false });
    expect(next.groups[0].items[0].status).toBe('COMPLETED');
    expect(next.groups[0].count).toBe(11);
  });
  it('reopening in the completed list removes the row', () => {
    const next = moveTask(overview([{ key: '2', ids: [['a', 'COMPLETED']] }]), 'a', 'TODO', { board: false, openOnly: false, completedOnly: true });
    expect(next.groups[0].items).toEqual([]);
  });
  it('on the board the card moves to the top of its new column and both counts follow', () => {
    const next = moveTask(overview([{ key: 'TODO', ids: [['a', 'TODO']] }, { key: 'IN_REVIEW', ids: [['b', 'IN_REVIEW']] }]), 'a', 'IN_REVIEW', { board: true, openOnly: false, completedOnly: false });
    expect(next.groups.map((group) => [group.key, group.count, group.items.map((item) => item.id)])).toEqual([['TODO', 10, []], ['IN_REVIEW', 12, ['a', 'b']]]);
  });
});
