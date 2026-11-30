import assert from 'node:assert/strict';
import { after, before, describe, test } from 'node:test';
import { boot, skip } from './harness.mjs';

const doc = (blocks) => JSON.stringify({ format: 'aven-doc-v1', blocks });

describe('document intelligence, scenario simulator and learning', { skip }, () => {
  let t; let W; let ws; let project; let a; let b; let lead;
  before(async () => {
    t = await boot();
    for (const name of ['lead', 'member', 'guest']) await t.user(name);
    W = await t.workspace('lead'); ws = `/workspaces/${W.id}`;
    await t.member(W.id, 'member', 'MEMBER'); await t.member(W.id, 'guest', 'GUEST');
    lead = (await t.prisma.user.findFirst({ where: { identitySubject: `lead-${t.run}` } })).id;
    project = (await t.call('lead', 'POST', `${ws}/projects`, { name: 'Launch' })).body;
    a = (await t.call('lead', 'POST', `${ws}/tasks`, { title: 'Sign venue contract', projectId: project.id, dueAt: '2026-12-10T17:00:00.000Z' })).body;
    b = (await t.call('lead', 'POST', `${ws}/tasks`, { title: 'Send invitations', projectId: project.id, dueAt: '2026-12-11T17:00:00.000Z' })).body;
    await t.call('lead', 'POST', `${ws}/tasks`, { title: 'Write FAQ', projectId: project.id });
    await t.call('lead', 'PUT', `${ws}/tasks/${b.id}/dependencies`, { dependsOnTaskIds: [a.id] });
  });
  after(async () => { await t?.close(); });

  test('documents: analysis and extraction cite blocks; suggestions apply only on request, after a version, and go stale safely', async () => {
    const created = (await t.call('lead', 'POST', `${ws}/documents`, { title: 'Launch notes', projectId: project.id, content: doc([{ id: 'p1', type: 'PARAGRAPH', text: 'Send the the e-mail to guests.' }, { id: 'p2', type: 'PARAGRAPH', text: 'Our email list is ready.' }, { id: 't1', type: 'TODO', text: 'Book catering by 2026-12-05', checked: false }, { id: 'p3', type: 'PARAGRAPH', text: 'Decision: riverside venue' }]) })).body;
    const overview = (await t.call('member', 'GET', `${ws}/documents/${created.id}/intelligence`)).body;
    assert.ok(overview.analysis.issues.length && overview.extracted.some((item) => item.kind === 'TASK' && item.citation.blockId === 't1'));
    assert.equal((await t.call('guest', 'POST', `${ws}/documents/${created.id}/intelligence/suggestions`, {})).status, 403);
    assert.equal((await t.call('lead', 'POST', `${ws}/documents/${created.id}/intelligence/suggestions`, { ai: true })).status, 503, 'AI suggestions say plainly they need a provider');
    assert.ok((await t.call('lead', 'POST', `${ws}/documents/${created.id}/intelligence/suggestions`, {})).body.added >= 1);
    const [suggestion] = (await t.call('lead', 'GET', `${ws}/documents/${created.id}/intelligence`)).body.suggestions;
    const before = await t.prisma.document.findUnique({ where: { id: created.id } });
    assert.equal(before.content, created.content, 'suggesting changes nothing');
    assert.equal((await t.call('lead', 'POST', `${ws}/documents/${created.id}/intelligence/suggestions/${suggestion.id}`, { decision: 'apply' })).body.status, 'APPLIED');
    assert.ok((await t.prisma.document.findUnique({ where: { id: created.id } })).content.includes('Send the email'));
    assert.equal(await t.prisma.documentVersion.count({ where: { documentId: created.id, label: 'Before applying a suggestion' } }), 1);
    await t.call('lead', 'POST', `${ws}/documents/${created.id}/intelligence/suggestions`, {});
    const diff = (await t.call('lead', 'GET', `${ws}/documents/${created.id}/intelligence/diff?from=${(await t.prisma.documentVersion.findFirst({ where: { documentId: created.id } })).id}`)).body;
    assert.ok(diff.added >= 1 && diff.removed >= 1);
    const converted = (await t.call('lead', 'POST', `${ws}/documents/${created.id}/intelligence/convert`, { tasks: ['Book catering by 2026-12-05'], decisions: ['riverside venue'], knowledge: true })).body.created;
    assert.deepEqual(converted.map((item) => item.type), ['TASK', 'DECISION', 'KNOWLEDGE']);
    const task = await t.prisma.task.findUnique({ where: { id: converted[0].id } });
    assert.equal(task.sourceId, created.id); assert.equal(task.dueAt.toISOString().slice(0, 10), '2026-12-05');
    assert.equal((await t.prisma.decision.findUnique({ where: { id: converted[1].id } })).status, 'DRAFT');
    assert.equal((await t.call('lead', 'POST', `${ws}/documents/${created.id}/intelligence/convert`, { tasks: ['Delete everything'] })).status, 409);
  });

  test('scenarios: isolated, recalculated and diffed; applying needs confirmation, refuses stale baselines, and is undoable', async () => {
    const scenario = (await t.call('lead', 'POST', `${ws}/projects/${project.id}/scenarios`, { name: 'Slip venue', changes: [{ type: 'move_due', taskId: a.id, dueAt: '2026-12-20T17:00:00.000Z', cascade: true }, { type: 'reassign', taskId: b.id, assigneeId: lead }] })).body;
    const result = (await t.call('member', 'POST', `${ws}/scenarios/${scenario.id}/simulate`)).body;
    assert.ok(result.diff.some((row) => row.id === b.id && row.cascaded) && 'score' in result.current && 'score' in result.proposed);
    assert.equal((await t.prisma.task.findUnique({ where: { id: a.id } })).dueAt.toISOString().slice(0, 10), '2026-12-10', 'simulating changes nothing');
    assert.equal((await t.call('lead', 'POST', `${ws}/scenarios/${scenario.id}/apply`, {})).status, 409, 'needs confirmation');
    await t.call('lead', 'PATCH', `${ws}/tasks/${a.id}`, { priority: 'HIGH' });
    assert.equal((await t.call('lead', 'POST', `${ws}/scenarios/${scenario.id}/apply`, { confirm: true })).status, 409, 'stale baseline');
    await t.call('lead', 'POST', `${ws}/scenarios/${scenario.id}/simulate`);
    const applied = (await t.call('lead', 'POST', `${ws}/scenarios/${scenario.id}/apply`, { confirm: true })).body;
    assert.equal(applied.failed, null); assert.ok(applied.applied >= 3);
    assert.equal((await t.prisma.task.findUnique({ where: { id: b.id } })).dueAt.toISOString().slice(0, 10), '2026-12-21');
    const record = (await t.call('lead', 'GET', `${ws}/approvals`)).body.find((row) => row.source === 'SCENARIO' && row.targetId === b.id && row.tool === 'update_task' && 'dueAt' in row.after);
    assert.equal((await t.call('lead', 'POST', `${ws}/approvals/${record.id}/undo`)).body.undone, true);
    assert.equal((await t.call('lead', 'POST', `${ws}/scenarios/${scenario.id}/apply`, { confirm: true })).status, 409);
    const preview = (await t.call('lead', 'POST', `${ws}/command/preview`, { text: 'what if we move Write FAQ to 2026-12-30' })).body;
    assert.equal(preview.intent, 'simulate'); assert.equal(preview.steps[0].action, 'x:simulate:create');
    assert.equal((await t.call('lead', 'POST', `${ws}/command/${preview.id}/execute`, {})).body.status, 'EXECUTED');
  });

  test('learning: packs from readable sources, study answers, exams, mastery, and study sessions proposed for approval', async () => {
    const source = (await t.call('lead', 'POST', `${ws}/documents`, { title: 'Finance basics', content: doc([{ id: 'h', type: 'HEADING_2', text: 'Terms' }, ...['MRR: monthly recurring revenue', 'ARR: annual recurring revenue', 'Churn: the share of customers who leave', 'CAC: the cost of acquiring a customer'].map((text, i) => ({ id: `d${i}`, type: 'PARAGRAPH', text }))]) })).body;
    const pack = (await t.call('member', 'POST', `${ws}/learning/packs`, { sources: [{ type: 'DOCUMENT', id: source.id }] })).body;
    assert.ok(pack.items.length >= 8 && pack.objectives.length >= 1);
    assert.equal((await t.call('lead', 'GET', `${ws}/learning/packs/${pack.id}`)).status, 404, 'personal packs are private');
    const due = (await t.call('member', 'GET', `${ws}/learning/due`)).body;
    assert.ok(due.cards.length >= 1 && due.forecast.length === 7);
    const card = due.cards.find((item) => item.kind === 'FLASHCARD');
    const marked = (await t.call('member', 'POST', `${ws}/learning/answers`, { itemId: card.id, answer: card.answer })).body;
    assert.equal(marked.correct, true); assert.ok(new Date(marked.nextDue) > new Date());
    const exam = (await t.call('member', 'POST', `${ws}/learning/packs/${pack.id}/exam`, { count: 3 })).body;
    assert.ok(exam.questions.every((question) => !('answer' in question)));
    const scored = (await t.call('member', 'POST', `${ws}/learning/packs/${pack.id}/exam/submit`, { answers: exam.questions.map((question) => ({ itemId: question.id, answer: 'wrong' })) })).body;
    assert.equal(scored.score, 0);
    const detail = (await t.call('member', 'GET', `${ws}/learning/packs/${pack.id}`)).body;
    assert.ok(detail.mastery.overall !== null && detail.mastery.basis);
    await t.call('member', 'PUT', `${ws}/planner/preferences`, { timeZone: 'UTC', dayStart: '00:00', dayEnd: '23:59', workDays: [0, 1, 2, 3, 4, 5, 6] });
    const proposal = (await t.call('member', 'POST', `${ws}/learning/schedule`, { days: 3 })).body;
    assert.ok(proposal.proposed.length >= 1);
    const pending = (await t.call('member', 'GET', `${ws}/approvals?status=pending`)).body.filter((row) => row.source === 'LEARNING');
    assert.equal(pending.length, proposal.proposed.length);
    assert.equal(await t.prisma.calendarEvent.count({ where: { workspaceId: W.id, title: 'Study session' } }), 0, 'nothing on the calendar until approved');
  });
});
