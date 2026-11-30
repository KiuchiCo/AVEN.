import assert from 'node:assert/strict';
import { after, before, describe, test } from 'node:test';
import { boot, skip } from './harness.mjs';

describe('context graph and memory', { skip }, () => {
  let t; let W; let ws; let project; let secret; let a; let b; let doc;
  before(async () => {
    t = await boot();
    for (const name of ['lead', 'member', 'guest', 'outsider']) await t.user(name);
    W = await t.workspace('lead'); ws = `/workspaces/${W.id}`;
    await t.member(W.id, 'member', 'MEMBER'); await t.member(W.id, 'guest', 'GUEST'); await t.workspace('outsider', 'Other');
    project = (await t.call('lead', 'POST', `${ws}/projects`, { name: 'Launch' })).body;
    secret = (await t.call('lead', 'POST', `${ws}/projects`, { name: 'Secret', visibility: 'TEAM' })).body;
    a = (await t.call('lead', 'POST', `${ws}/tasks`, { title: 'Sign venue contract', projectId: project.id })).body;
    b = (await t.call('lead', 'POST', `${ws}/tasks`, { title: 'Send invitations', projectId: project.id, description: `After /workspace/tasks/${a.id}` })).body;
    await t.prisma.task.update({ where: { id: b.id }, data: { dependsOn: { connect: { id: a.id } } } });
    doc = (await t.call('lead', 'POST', `${ws}/documents`, { title: 'Venue contract notes', projectId: project.id, content: 'Order catering after signing.' })).body;
  });
  after(async () => { await t?.close(); });

  test('neighbours come from stored records with their basis; text links become MENTIONS; hidden projects never appear', async () => {
    const graph = (await t.call('member', 'GET', `${ws}/graph/nodes/TASK/${b.id}`)).body;
    const relations = graph.edges.map((edge) => `${edge.relation}:${edge.basis}`);
    assert.ok(relations.includes('BELONGS_TO:tasks.projectId'), JSON.stringify(relations));
    assert.ok(relations.includes('DEPENDS_ON:_TaskDependencies'));
    assert.ok(graph.edges.some((edge) => edge.relation === 'MENTIONS' && edge.origin === 'TEXT'));
    assert.equal((await t.call('member', 'GET', `${ws}/graph/nodes/PROJECT/${secret.id}`)).status, 404);
    assert.equal((await t.call('outsider', 'GET', `${ws}/graph/nodes/TASK/${b.id}`)).status, 404);
  });

  test('manual links are added, shown, removed with history kept; guests cannot add them', async () => {
    assert.equal((await t.call('guest', 'POST', `${ws}/graph/links`, { from: `TASK:${a.id}`, to: `DOCUMENT:${doc.id}` })).status, 403);
    assert.equal((await t.call('member', 'POST', `${ws}/graph/links`, { from: `TASK:${a.id}`, to: `PROJECT:${secret.id}` })).status, 404);
    const link = (await t.call('member', 'POST', `${ws}/graph/links`, { from: `TASK:${a.id}`, to: `DOCUMENT:${doc.id}`, relation: 'REFERENCES' })).body;
    assert.equal((await t.call('member', 'POST', `${ws}/graph/links`, { from: `TASK:${a.id}`, to: `DOCUMENT:${doc.id}`, relation: 'REFERENCES' })).status, 409);
    assert.ok((await t.call('member', 'GET', `${ws}/graph/nodes/DOCUMENT/${doc.id}`)).body.edges.some((edge) => edge.linkId === link.id));
    assert.equal((await t.call('member', 'DELETE', `${ws}/graph/links/${link.id}`)).status, 200);
    const history = (await t.call('member', 'GET', `${ws}/graph/nodes/TASK/${a.id}/history`)).body.entries.map((entry) => entry.kind);
    assert.ok(history.includes('link_added') && history.includes('link_removed'));
  });

  test('impact, trail, suggestions and duplicates are explained and change nothing', async () => {
    const impact = (await t.call('member', 'GET', `${ws}/graph/nodes/TASK/${a.id}/impact`)).body;
    assert.ok(impact.impacted.some((hit) => hit.node.id === b.id && /depends on/.test(hit.reason)));
    const trail = (await t.call('member', 'GET', `${ws}/graph/trail?from=TASK:${b.id}&to=DOCUMENT:${doc.id}`)).body;
    assert.equal(trail.found, true);
    const suggestions = (await t.call('member', 'GET', `${ws}/graph/nodes/TASK/${a.id}/suggestions`)).body.suggestions;
    assert.ok(suggestions.some((item) => item.node.id === doc.id && item.reason));
    await t.call('lead', 'POST', `${ws}/tasks`, { title: 'Sign the venue contract', projectId: project.id });
    const dupes = (await t.call('member', 'GET', `${ws}/graph/duplicates?type=TASK`)).body.pairs;
    assert.ok(dupes.some((pair) => [pair.a.id, pair.b.id].includes(a.id)));
  });

  test('memory: personal is private, shared needs review, sensitive needs consent, duplicates refused, versions kept', async () => {
    const mine = (await t.call('member', 'POST', `${ws}/memory`, { content: 'I prefer short summaries' })).body;
    assert.equal(mine.status, 'ACTIVE'); assert.equal(mine.scope, 'PERSONAL');
    assert.ok(!(await t.call('lead', 'GET', `${ws}/memory`)).body.items.some((item) => item.id === mine.id), 'personal memory is private');
    assert.equal((await t.call('member', 'POST', `${ws}/memory`, { content: 'I prefer short summaries' })).status, 409);
    assert.equal((await t.call('member', 'POST', `${ws}/memory`, { content: 'My password is hunter22' })).status, 400);
    assert.equal((await t.call('member', 'POST', `${ws}/memory`, { content: 'My password is hunter22', consent: true })).body.sensitive, true);
    const shared = (await t.call('member', 'POST', `${ws}/memory`, { scope: 'WORKSPACE', subject: 'release day', content: 'We release on Fridays' })).body;
    assert.equal(shared.status, 'CANDIDATE');
    assert.equal((await t.call('member', 'POST', `${ws}/memory/${shared.id}/review`, { decision: 'approve' })).status, 403);
    assert.equal((await t.call('lead', 'POST', `${ws}/memory/${shared.id}/review`, { decision: 'approve' })).body.status, 'ACTIVE');
    const other = (await t.call('lead', 'POST', `${ws}/memory`, { scope: 'WORKSPACE', subject: 'release day', content: 'We release on Tuesdays' })).body;
    const listed = (await t.call('lead', 'GET', `${ws}/memory`)).body;
    assert.ok(listed.items.find((item) => item.id === other.id).conflicts.length === 1); assert.ok(listed.counts.conflicts >= 2);
    await t.call('lead', 'PATCH', `${ws}/memory/${other.id}`, { content: 'We release on Thursdays' });
    const detail = (await t.call('lead', 'GET', `${ws}/memory/${other.id}`)).body;
    assert.equal(detail.versions.length, 2);
    await t.call('lead', 'POST', `${ws}/memory/${other.id}/versions/1/revert`);
    assert.equal((await t.call('lead', 'GET', `${ws}/memory/${other.id}`)).body.content, 'We release on Tuesdays');
    assert.equal((await t.call('guest', 'POST', `${ws}/memory`, { content: 'x y z' })).status, 403);
  });

  test('scanning proposes candidates only, from data the person may see, and respects the AI policy switch', async () => {
    await t.call('lead', 'POST', `${ws}/decisions`, { title: 'Use the riverside venue', rationale: 'Closest to the team' });
    const scanned = (await t.call('lead', 'POST', `${ws}/memory/scan`)).body;
    assert.ok(scanned.created >= 1);
    const candidates = (await t.call('lead', 'GET', `${ws}/memory?status=CANDIDATE`)).body.items;
    assert.ok(candidates.some((item) => item.sourceType === 'DECISION' && item.reason));
    await t.call('lead', 'PUT', `${ws}/ai-policy`, { allowMemory: false });
    assert.equal((await t.call('lead', 'POST', `${ws}/memory`, { scope: 'WORKSPACE', content: 'Shared thing to keep' })).status, 403);
    assert.equal((await t.call('lead', 'POST', `${ws}/memory/scan`)).body.sharedDetection, false);
    await t.call('lead', 'PUT', `${ws}/ai-policy`, { allowMemory: true, memberMonthlyCredits: 5, maxCreditsPerRun: 20 });
    const policy = (await t.call('lead', 'GET', `${ws}/ai-policy`)).body;
    assert.equal(policy.memberMonthlyCredits, 5); assert.equal(policy.maxCreditsPerRun, 20);
    assert.equal((await t.call('lead', 'PUT', `${ws}/ai-policy`, { maxCreditsPerRun: 0 })).status, 400);
  });
});
