import assert from 'node:assert/strict';
import { after, before, describe, test } from 'node:test';
import { boot, skip } from './harness.mjs';

// Document Intelligence, Learning, Memory and Pulse: what an outsider of a team-only project can reach, and that none of them acts without a person.
// (Pulse's own query filtering is covered by Agent 2; here Pulse is only checked for side effects.)
const doc = (blocks) => JSON.stringify({ format: 'aven-doc-v1', blocks });
const usage = { type: 'usage', inputTokens: 300, outputTokens: 60 };

describe('Document Intelligence, Learning, Memory and Pulse', { skip, timeout: 120_000 }, () => {
  let t; let W; let ws; let secretProject; let secretDoc; let openDoc; let intel;
  before(async () => {
    t = await boot({ AI_PROVIDER: 'anthropic' });
    for (const name of ['lead', 'mgr']) await t.user(name);
    W = await t.workspace('lead'); ws = `/workspaces/${W.id}`; await t.plan(W.id, 'PRO'); await t.member(W.id, 'mgr', 'MANAGER');
    secretProject = (await t.call('lead', 'POST', `${ws}/projects`, { name: 'Secret roadmap', visibility: 'TEAM' })).body;
    const text = 'Churn: the share of customers who leave in a month. MRR: monthly recurring revenue. TODO: send the the plan to Zed.';
    secretDoc = (await t.call('lead', 'POST', `${ws}/documents`, { title: 'Secret notes', projectId: secretProject.id, content: doc([{ id: 'p1', type: 'PARAGRAPH', text }]) })).body;
    openDoc = (await t.call('lead', 'POST', `${ws}/documents`, { title: 'Open notes', content: doc([{ id: 'p1', type: 'PARAGRAPH', text }, { id: 'p2', type: 'PARAGRAPH', text: 'We should make the onboarding flow much clearer for new people joining the team.' }, { id: 'd1', type: 'PARAGRAPH', text: 'MRR: monthly recurring revenue' }, { id: 'd2', type: 'PARAGRAPH', text: 'ARR: annual recurring revenue' }, { id: 'd3', type: 'PARAGRAPH', text: 'Churn: the share of customers who leave in a month' }, { id: 'd4', type: 'PARAGRAPH', text: 'CAC: the cost of winning one new customer' }]) })).body;
    const { DocumentsIntelService } = await import('../../dist/documents-intel/documents-intel.service.js');
    intel = t.get(DocumentsIntelService);
  });
  after(async () => { if (t) intel.provider = null; await t?.close(); });

  test('Document Intelligence: an outsider reaches nothing of a team-only project’s document, on any route', async () => {
    const base = `${ws}/documents/${secretDoc.id}/intelligence`;
    assert.equal((await t.call('mgr', 'GET', base)).status, 404);
    assert.equal((await t.call('mgr', 'POST', `${base}/suggestions`, {})).status, 404);
    assert.equal((await t.call('mgr', 'GET', `${base}/diff`)).status, 404);
    assert.equal((await t.call('mgr', 'POST', `${base}/convert`, { tasks: ['x'] })).status, 404);
    assert.equal((await t.call('lead', 'GET', base)).status, 200);
  });

  test('AI suggestions are proposals: stored open, the document is unchanged until a person applies one, credits are charged', async () => {
    intel.provider = { name: 's', model: 'm', async *stream() {
      yield { type: 'text', text: 'Here you go: [{"blockId":"p2","replacement":"Make the onboarding flow clearer for new joiners.","reason":"shorter"},{"blockId":"nope","replacement":"ignored"}]' }; yield usage;
    } };
    const before = await t.prisma.document.findUniqueOrThrow({ where: { id: openDoc.id } });
    const res = await t.call('lead', 'POST', `${ws}/documents/${openDoc.id}/intelligence/suggestions`, { ai: true });
    assert.equal(res.status, 201, JSON.stringify(res.body)); assert.ok(res.body.creditsUsed >= 1);
    const suggestions = (await t.call('lead', 'GET', `${ws}/documents/${openDoc.id}/intelligence`)).body.suggestions;
    assert.ok(suggestions.some((s) => /^AI suggestion/.test(s.reason) && s.status === 'OPEN' && s.blockId === 'p2'));
    assert.ok(!suggestions.some((s) => s.blockId === 'nope'), 'a block that does not exist is dropped');
    const after = await t.prisma.document.findUniqueOrThrow({ where: { id: openDoc.id } });
    assert.deepEqual([after.content, after.updatedAt.getTime()], [before.content, before.updatedAt.getTime()], 'the model changed nothing');
    assert.equal((await t.call('lead', 'PUT', `${ws}/ai-policy`, { allowRead: false })).status, 200);
    try { assert.equal((await t.call('lead', 'POST', `${ws}/documents/${openDoc.id}/intelligence/suggestions`, { ai: true })).status, 409, 'the workspace policy stops AI reading'); }
    finally { await t.call('lead', 'PUT', `${ws}/ai-policy`, { allowRead: true }); }
    intel.provider = { name: 's', model: 'm', async *stream() { yield { type: 'text', text: 'not json at all' }; yield usage; } };
    assert.equal((await t.call('lead', 'POST', `${ws}/documents/${openDoc.id}/intelligence/suggestions`, { ai: true })).status, 201, 'unreadable model output adds nothing and is not an error');
  });

  test('Learning: an outsider cannot study from a hidden source, and a pack with a hidden source is not listed for them', async () => {
    assert.equal((await t.call('mgr', 'POST', `${ws}/learning/packs`, { sources: [{ type: 'DOCUMENT', id: secretDoc.id }] })).status, 404);
    const mine = await t.call('lead', 'POST', `${ws}/learning/packs`, { sources: [{ type: 'DOCUMENT', id: secretDoc.id }], visibility: 'WORKSPACE' });
    assert.equal(mine.status, 201, JSON.stringify(mine.body));
    const seen = JSON.stringify((await t.call('mgr', 'GET', `${ws}/learning/packs`)).body);
    assert.ok(!seen.includes('Secret notes'), 'a shared pack built from a team-only source is not shown to outsiders');
    assert.equal((await t.call('mgr', 'GET', `${ws}/learning/packs/${mine.body.id}`)).status, 404);
  });

  test('Learning: spaced repetition moves the due date out on a right answer and back soon on a wrong one; scheduling only proposes', async () => {
    const pack = (await t.call('mgr', 'POST', `${ws}/learning/packs`, { sources: [{ type: 'DOCUMENT', id: openDoc.id }] })).body;
    assert.ok(pack.items.length >= 1);
    const card = pack.items.find((item) => item.kind === 'FLASHCARD') ?? pack.items[0];
    await t.call('mgr', 'POST', `${ws}/learning/answers`, { itemId: card.id, answer: card.answer });
    const right = (await t.call('mgr', 'POST', `${ws}/learning/answers`, { itemId: card.id, answer: card.answer })).body;
    const wrong = (await t.call('mgr', 'POST', `${ws}/learning/answers`, { itemId: card.id, answer: 'definitely not it' })).body;
    assert.equal(right.correct, true); assert.equal(wrong.correct, false);
    assert.ok(new Date(wrong.nextDue).getTime() < new Date(right.nextDue).getTime(), 'a wrong answer comes back sooner');
    const events = await t.prisma.calendarEvent.count({ where: { workspaceId: W.id } });
    await t.call('mgr', 'PUT', `${ws}/planner/preferences`, { timeZone: 'UTC', dayStart: '00:00', dayEnd: '23:59', workDays: [0, 1, 2, 3, 4, 5, 6] });
    const proposal = await t.call('mgr', 'POST', `${ws}/learning/schedule`, { days: 2 });
    assert.equal(proposal.status, 201);
    assert.equal(await t.prisma.calendarEvent.count({ where: { workspaceId: W.id } }), events, 'nothing is put on the calendar until approved');
    assert.equal((await t.call('lead', 'POST', `${ws}/learning/answers`, { itemId: card.id, answer: card.answer })).status, 404, 'another person cannot answer a private pack’s card');
  });

  test('Memory: project memory of a hidden project is invisible and cannot be read, edited or approved by an outsider; scanning only proposes', async () => {
    const made = await t.call('lead', 'POST', `${ws}/memory`, { content: 'The Secret roadmap launches in March', scope: 'PROJECT', projectId: secretProject.id });
    assert.equal(made.status, 201, JSON.stringify(made.body));
    const listed = JSON.stringify((await t.call('mgr', 'GET', `${ws}/memory`)).body);
    assert.ok(!listed.includes('Secret roadmap'), 'not listed');
    assert.equal((await t.call('mgr', 'GET', `${ws}/memory/${made.body.id}`)).status, 404);
    assert.equal((await t.call('mgr', 'PATCH', `${ws}/memory/${made.body.id}`, { content: 'overwritten' })).status, 404);
    assert.equal((await t.call('mgr', 'POST', `${ws}/memory/${made.body.id}/review`, { decision: 'approve' })).status, 404);
    assert.equal((await t.call('mgr', 'DELETE', `${ws}/memory/${made.body.id}`)).status, 404);
    const forgedProject = await t.call('mgr', 'POST', `${ws}/memory`, { content: 'sneaky', scope: 'PROJECT', projectId: secretProject.id });
    assert.ok([403, 404].includes(forgedProject.status), `an outsider cannot attach memory to a project they cannot see: ${forgedProject.status}`);
    const before = await t.prisma.memoryItem.count({ where: { workspaceId: W.id, status: 'ACTIVE' } });
    await t.call('lead', 'POST', `${ws}/memory/scan`);
    assert.equal(await t.prisma.memoryItem.count({ where: { workspaceId: W.id, status: 'ACTIVE' } }), before, 'a scan creates only candidates');
  });

  test('Pulse: producing a briefing changes nothing but its own record', async () => {
    const counts = async () => [await t.prisma.task.count({ where: { workspaceId: W.id } }), await t.prisma.document.count({ where: { workspaceId: W.id } }), await t.prisma.memoryItem.count({ where: { workspaceId: W.id } }), await t.prisma.calendarEvent.count({ where: { workspaceId: W.id } }), await t.prisma.actionRecord.count({ where: { workspaceId: W.id } })];
    const before = await counts();
    for (const scope of ['PERSONAL', 'TEAM', 'WORKSPACE']) assert.equal((await t.call('lead', 'GET', `${ws}/pulse?scope=${scope}&period=DAILY`)).status, 200, scope);
    assert.deepEqual(await counts(), before);
  });
  test('Pulse: a stored digest does not keep showing the titles of work the reader can no longer see', async () => {
    const user = await t.prisma.user.findFirstOrThrow({ where: { memberships: { some: { workspaceId: W.id, role: 'MANAGER' } } } });
    const day = new Date('2026-01-05T00:00:00.000Z');
    await t.prisma.pulseDigest.create({ data: { workspaceId: W.id, userId: user.id, scope: 'PERSONAL', scopeId: '', period: 'DAILY', day, total: 3, high: 0, insights: [
      { key: 'task:a', category: 'DEADLINES', priority: 50, title: 'Ship Secret roadmap launch', refs: [secretProject.id] },
      { key: 'task:b', category: 'DEADLINES', priority: 40, title: 'Open item', refs: [] },
      { key: 'task:c', category: 'DEADLINES', priority: 30, title: 'Older digest without references' }] } });
    const read = await t.call('mgr', 'GET', `${ws}/pulse/history?scope=PERSONAL`);
    assert.equal(read.status, 200);
    const text = JSON.stringify(read.body);
    assert.ok(!text.includes('Secret roadmap launch'), 'the hidden title is gone');
    assert.ok(text.includes('Open item'), 'visible items stay');
    assert.ok(!text.includes('Older digest'), 'an older digest without ids is not returned to a non-administrator');
    const lead = await t.prisma.user.findFirstOrThrow({ where: { memberships: { some: { workspaceId: W.id, role: 'OWNER' } } } });
    await t.prisma.pulseDigest.create({ data: { workspaceId: W.id, userId: lead.id, scope: 'PERSONAL', scopeId: '', period: 'DAILY', day, total: 1, high: 0, insights: [{ key: 'task:c', category: 'DEADLINES', priority: 30, title: 'Older digest without references' }] } });
    assert.ok(JSON.stringify((await t.call('lead', 'GET', `${ws}/pulse/history?scope=PERSONAL`)).body).includes('Older digest'), 'an administrator still gets it');
    assert.ok(!text.includes('refs'), 'internal references are not sent');
  });
});
