import assert from 'node:assert/strict';
import { after, before, describe, test } from 'node:test';
import { boot, skip } from './harness.mjs';

// Who can read what an agent run produced: only people who can still see the work it touched; project-less runs only to the starter and administrators.
describe('Mission Control: run output follows access to the work it touched', { skip, timeout: 90_000 }, () => {
  let t; let W; let ws; let project; let task; let doc; const ids = {};
  before(async () => {
    t = await boot({ AI_PROVIDER: 'anthropic' });
    for (const name of ['lead', 'mgr', 'mem', 'gst']) await t.user(name);
    W = await t.workspace('lead'); ws = `/workspaces/${W.id}`; await t.plan(W.id, 'PRO');
    await t.member(W.id, 'mgr', 'MANAGER'); await t.member(W.id, 'mem', 'MEMBER'); await t.member(W.id, 'gst', 'GUEST');
    for (const name of ['lead', 'mgr', 'mem', 'gst']) ids[name] = (await t.prisma.user.findFirstOrThrow({ where: { email: { contains: `${name}-${t.run}` } } })).id;
    project = (await t.call('lead', 'POST', `${ws}/projects`, { name: 'Atlas relaunch' })).body;
    task = (await t.call('lead', 'POST', `${ws}/tasks`, { title: 'Price the Atlas contract', projectId: project.id })).body;
    doc = (await t.call('lead', 'POST', `${ws}/documents`, { title: 'Atlas notes', projectId: project.id, content: JSON.stringify({ format: 'aven-doc-v1', blocks: [{ id: 'p', type: 'PARAGRAPH', text: 'notes' }] }) })).body;
  });
  after(async () => { await t?.close(); });
  /** A finished run by `starter` whose conversation touched `touched` (ids) and whose text is `text`. */
  const run = async (starter, { touched = [], text = 'Summarise the week.', steps = [] } = {}) => {
    const conversation = await t.prisma.aiConversation.create({ data: { workspaceId: W.id, userId: ids[starter], title: 'run' } });
    await t.prisma.aiMessage.create({ data: { conversationId: conversation.id, role: 'user', kind: 'tool_result', content: [{ type: 'tool_result', tool_use_id: 'x', content: JSON.stringify(touched.map((id) => ({ id, title: 'something' }))) }] } });
    const row = await t.prisma.agentRun.create({ data: { workspaceId: W.id, userId: ids[starter], kind: 'TEAM', title: `Team: ${text}`.slice(0, 200), status: 'COMPLETED', request: text, result: 'Done.', creditBudget: 10, maxSteps: 5, timeoutSeconds: 60, conversationIds: [conversation.id] } });
    for (const [index, output] of steps.entries()) await t.prisma.agentRunStep.create({ data: { runId: row.id, index, role: 'Writer', kind: 'WORK', status: 'DONE', summary: 'step', output } });
    return row;
  };
  const listed = async (who) => { const r = await t.call(who, 'GET', `${ws}/mission`); assert.equal(r.status, 200, JSON.stringify(r.body)); return r.body.runs.map((x) => x.id); };
  const readable = async (who, row) => (await t.call(who, 'GET', `${ws}/mission/runs/${row.id}`)).status === 200;
  const hideProject = (visibility) => t.call('lead', 'PATCH', `${ws}/projects/${project.id}`, { visibility });

  test('a starter who loses access to the project stops seeing the run, in the list, the read, the counts and the controls; administrators still do', async () => {
    const touching = await run('mgr', { touched: [task.id] });
    assert.ok((await listed('mgr')).includes(touching.id) && await readable('mgr', touching), 'visible while the project is open');
    assert.equal((await hideProject('TEAM')).status, 200);
    try {
      assert.ok(!(await listed('mgr')).includes(touching.id), 'gone from the list');
      assert.equal(await readable('mgr', touching), false, 'gone from the read');
      assert.equal((await t.call('mgr', 'POST', `${ws}/mission/runs/${touching.id}/cancel`)).status, 404, 'and cannot be controlled');
      const overview = (await t.call('mgr', 'GET', `${ws}/mission`)).body;
      assert.ok(!JSON.stringify(overview).includes('Atlas') && !JSON.stringify(overview).includes(touching.id));
      assert.ok((await listed('lead')).includes(touching.id) && await readable('lead', touching), 'an administrator sees every project, so still sees the run');
    } finally { await hideProject('WORKSPACE'); }
    assert.ok(await readable('mgr', touching), 'access restored, run visible again: nothing was stored on the run');
  });

  test('a run that touched a document, or only quotes a hidden title in its text or steps, is hidden whole', async () => {
    const viaDocument = await run('mgr', { touched: [doc.id] });
    const quoting = await run('mgr', { text: 'What is left on Atlas relaunch?' });
    const inStep = await run('mgr', { steps: ['The Price the Atlas contract task is overdue.'] });
    const clean = await run('mgr', { text: 'Plan my Friday.', steps: ['A calm day.'] });
    assert.equal((await hideProject('TEAM')).status, 200);
    try {
      for (const row of [viaDocument, quoting, inStep]) { assert.equal(await readable('mgr', row), false, row.title); assert.ok(!(await listed('mgr')).includes(row.id)); }
      assert.ok(await readable('mgr', clean) && (await listed('mgr')).includes(clean.id), 'an unrelated run is untouched');
    } finally { await hideProject('WORKSPACE'); }
  });

  test('a run that touched nothing is seen by its starter and administrators only; a guest never sees team-only output', async () => {
    const plain = await run('mem');
    assert.ok(await readable('mem', plain) && await readable('lead', plain));
    assert.equal(await readable('mgr', plain), false, 'another member cannot read it');
    assert.equal(await readable('gst', plain), false);
    const guestRun = await run('gst', { touched: [task.id] });
    assert.equal((await hideProject('TEAM')).status, 200);
    try { assert.equal(await readable('gst', guestRun), false); assert.ok(!(await listed('gst')).includes(guestRun.id)); } finally { await hideProject('WORKSPACE'); }
  });
});
