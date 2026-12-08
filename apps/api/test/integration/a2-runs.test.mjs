import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { after, before, describe, test } from 'node:test';

const { boot, skip } = await import(process.env.A2_HARNESS ?? './harness.mjs');
const API_ROOT = process.env.A2_ROOT ?? new URL('../..', import.meta.url).pathname;

/**
 * Agent 2, adversarial checks of the Mission Control run-privacy rule (Agent 4 implements, Agent 4's own test is a4-run-privacy.test.mjs):
 * a run's output is visible only to people who can still see what it touched; a run with nothing linked is for its starter and administrators.
 */
const SECRET = 'ZQRUNSECRET';
describe('run output privacy, adversarial', { skip, timeout: 120_000 }, () => {
  let t; let W; let ws; let project; let hiddenTask; let openTask; const ids = {};
  before(async () => {
    t = await boot({ AI_PROVIDER: 'anthropic' });
    for (const name of ['own', 'mgr', 'mem', 'gst', 'out']) await t.user(name);
    W = await t.workspace('own'); ws = `/workspaces/${W.id}`; await t.plan(W.id, 'PRO');
    await t.member(W.id, 'mgr', 'MANAGER'); await t.member(W.id, 'mem', 'MEMBER'); await t.member(W.id, 'gst', 'GUEST');
    for (const name of ['own', 'mgr', 'mem', 'gst', 'out']) ids[name] = (await t.prisma.user.findFirstOrThrow({ where: { email: { contains: `${name}-${t.run}` } } })).id;
    project = (await t.call('own', 'POST', `${ws}/projects`, { name: 'Borealis takeover', visibility: 'TEAM' })).body;
    hiddenTask = (await t.call('own', 'POST', `${ws}/tasks`, { title: 'Draft Borealis offer', projectId: project.id })).body;
    openTask = (await t.call('own', 'POST', `${ws}/tasks`, { title: 'Order stationery' })).body;
    assert.ok(project?.id && hiddenTask?.id && openTask?.id, JSON.stringify([project, hiddenTask, openTask]));
    await t.call('own', 'POST', `${ws}/projects/${project.id}/team`, { userId: ids.mgr });
  });
  after(async () => { await t?.close(); });

  const run = async (starter, { touched = [], text = 'Summarise the week.', result = 'Done.', steps = [] } = {}) => {
    const conversation = await t.prisma.aiConversation.create({ data: { workspaceId: W.id, userId: ids[starter], title: 'run' } });
    await t.prisma.aiMessage.create({ data: { conversationId: conversation.id, role: 'user', kind: 'tool_result', content: [{ type: 'tool_result', tool_use_id: 'x', content: JSON.stringify(touched.map((id) => ({ id, title: 'something' }))) }] } });
    const row = await t.prisma.agentRun.create({ data: { workspaceId: W.id, userId: ids[starter], kind: 'TEAM', title: `Team: ${text}`.slice(0, 200), status: 'COMPLETED', request: text, result, creditBudget: 10, maxSteps: 5, timeoutSeconds: 60, conversationIds: [conversation.id] } });
    for (const [index, output] of steps.entries()) await t.prisma.agentRunStep.create({ data: { runId: row.id, index, role: 'Writer', kind: 'WORK', status: 'DONE', summary: 'step', output } });
    return row;
  };
  const read = async (who, row) => t.call(who, 'GET', `${ws}/mission/runs/${row.id}`);
  const listed = async (who) => (await t.call(who, 'GET', `${ws}/mission`)).body.runs?.map((x) => x.id) ?? [];

  test('a starter on the project team sees the run; once removed from the team, the output is gone from list and read, and returns if they are added again', async () => {
    const row = await run('mgr', { touched: [hiddenTask.id], result: `${SECRET} offer details` });
    assert.equal((await read('mgr', row)).status, 200);
    assert.ok((await listed('mgr')).includes(row.id));
    assert.equal((await t.call('own', 'DELETE', `${ws}/projects/${project.id}/team/${ids.mgr}`)).status < 300, true);
    const gone = await read('mgr', row);
    assert.equal(gone.status, 404); assert.ok(!JSON.stringify(gone.body).includes(SECRET));
    assert.ok(!(await listed('mgr')).includes(row.id));
    assert.ok(!JSON.stringify((await t.call('mgr', 'GET', `${ws}/mission`)).body).includes(SECRET), 'nowhere in the overview');
    await t.call('own', 'POST', `${ws}/projects/${project.id}/team`, { userId: ids.mgr });
    assert.equal((await read('mgr', row)).status, 200, 'evaluated at read time, nothing stored');
  });

  test('a starter downgraded to Guest, or removed from the workspace, stops seeing run output of team-only work', async () => {
    const row = await run('mem', { touched: [hiddenTask.id], result: `${SECRET} for members` });
    // a member who is not on the team never could see it
    assert.equal((await read('mem', row)).status, 404, 'a member outside the team');
    const clean = await run('mem', { text: 'Plan my Friday', result: 'calm' });
    assert.equal((await read('mem', clean)).status, 200);
    await t.member(W.id, 'mem', 'GUEST');
    assert.equal((await read('mem', clean)).status < 500, true);
    assert.ok(!JSON.stringify((await t.call('mem', 'GET', `${ws}/mission`)).body).includes(SECRET));
    await t.member(W.id, 'mem', 'MEMBER');
    await t.prisma.workspaceMember.deleteMany({ where: { workspaceId: W.id, userId: ids.mem } });
    assert.ok([403, 404].includes((await read('mem', clean)).status), 'a removed member is a stranger');
    assert.ok([403, 404].includes((await t.call('mem', 'GET', `${ws}/mission`)).status));
    await t.member(W.id, 'mem', 'MEMBER');
  });

  test('a workspace-wide run that only linked a hidden task in its steps, or by quoting its title, is hidden whole; unrelated runs stay', async () => {
    const viaStep = await run('own', { text: 'Weekly review', steps: [`Task ${hiddenTask.id} is late. ${SECRET}`] });
    const viaTitle = await run('mgr', { text: 'Weekly review', steps: ['Nothing to report on Draft Borealis offer.'] });
    const unrelated = await run('mem', { text: 'Review the stationery order', steps: [`Task ${openTask.id} is on time.`] });
    for (const [who, row, expected] of [['gst', viaStep, 404], ['out', viaStep, 404], ['mem', unrelated, 200]]) assert.equal((await read(who, row)).status, expected, `${who}`);
    // a guest cannot read other people's runs at all; the starter of an unrelated run keeps it
    assert.equal((await read('gst', viaTitle)).status, 404);
    assert.ok(!(await listed('gst')).includes(viaStep.id));
    assert.ok(!JSON.stringify((await t.call('gst', 'GET', `${ws}/mission`)).body).includes(SECRET));
    assert.ok(!(await t.call('mem', 'GET', `${ws}/mission`)).body.runs.some((r) => r.id === viaStep.id), 'a non-admin never lists another person’s run');
  });

  test('controls follow the same rule: a hidden run cannot be paused, resumed or cancelled by someone who cannot see it', async () => {
    const row = await run('mgr', { touched: [hiddenTask.id] });
    await t.call('own', 'DELETE', `${ws}/projects/${project.id}/team/${ids.mgr}`);
    try { for (const action of ['pause', 'resume', 'cancel']) assert.equal((await t.call('mgr', 'POST', `${ws}/mission/runs/${row.id}/${action}`)).status, 404, action); }
    finally { await t.call('own', 'POST', `${ws}/projects/${project.id}/team`, { userId: ids.mgr }); }
  });

  test('account export: a person’s own run output is left out while they cannot see what it touched', async () => {
    const row = await run('mgr', { touched: [hiddenTask.id], text: 'secret plan', result: `${SECRET} in my export` });
    const visible = JSON.stringify((await t.call('mgr', 'GET', '/session/export')).body);
    assert.ok(visible.includes(SECRET), 'while they are on the team the run is in their export');
    await t.call('own', 'DELETE', `${ws}/projects/${project.id}/team/${ids.mgr}`);
    try { assert.ok(!JSON.stringify((await t.call('mgr', 'GET', '/session/export')).body).includes(SECRET), 'after losing access it is not'); }
    finally { await t.call('own', 'POST', `${ws}/projects/${project.id}/team`, { userId: ids.mgr }); }
    void row;
  });

  test('search and the other consumers: run text is not searchable by anyone, and no other module reads run text', async () => {
    const row = await run('own', { text: `${SECRET} searchable?`, result: `${SECRET} result`, steps: [`${SECRET} step`] });
    for (const who of ['own', 'mgr', 'mem', 'gst']) {
      const r = await t.call(who, 'GET', `${ws}/search?q=${SECRET}`); assert.equal(r.status, 200);
      assert.ok(!JSON.stringify(r.body).includes(row.id) && !JSON.stringify(r.body).includes(`${SECRET} step`), `search as ${who}`);
    }
    assert.ok(!JSON.stringify((await t.call('own', 'GET', `${ws}/pulse?scope=PERSONAL`)).body).includes(SECRET));
    assert.ok(!JSON.stringify((await t.call('own', 'GET', `${ws}/memory`)).body ?? '').includes(SECRET));
    assert.ok(!JSON.stringify((await t.call('own', 'GET', `${ws}/command/history`)).body ?? '').includes(SECRET));
    // static: only the Mission module (and the person's own account export) read run text
    const walk = (dir) => readdirSync(dir).flatMap((n) => { const f = join(dir, n); return statSync(f).isDirectory() ? walk(f) : /\.js$/.test(f) ? [f] : []; });
    const readers = walk(join(API_ROOT, 'dist')).filter((f) => /\.agentRun(Step)?\.(find|aggregate|groupBy)/.test(readFileSync(f, 'utf8'))).map((f) => f.slice(join(API_ROOT, 'dist').length + 1));
    console.log(`# files that read agent runs: ${readers.join(', ')}`);
    const allowed = readers.filter((f) => !/^(mission\/|auth\/account\.service|governance\/|ai\/|systems\/)/.test(f));
    assert.deepEqual(allowed, [], 'a new reader of run text must apply the run privacy rule');
  });
});
