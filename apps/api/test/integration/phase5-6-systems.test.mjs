import assert from 'node:assert/strict';
import { after, before, describe, test } from 'node:test';
import { boot, skip } from './harness.mjs';

describe('dashboards, governance, integration hub and marketplace', { skip }, () => {
  let t; let W; let ws;
  before(async () => {
    t = await boot({ MARKETPLACE_MODERATOR_EMAILS: '' });
    for (const name of ['lead', 'manager', 'member', 'guest', 'outsider']) await t.user(name);
    W = await t.workspace('lead'); ws = `/workspaces/${W.id}`;
    await t.member(W.id, 'manager', 'MANAGER'); await t.member(W.id, 'member', 'MEMBER'); await t.member(W.id, 'guest', 'GUEST'); await t.workspace('outsider', 'Other');
  });
  after(async () => { await t?.close(); });

  test('dashboards: presets, validated layouts, shared ones edited by leads only, duplicate, reset and Home', async () => {
    const mine = (await t.call('member', 'POST', `${ws}/dashboards`, { preset: 'student' })).body;
    assert.ok(mine.layout.some((item) => item.widget === 'learning'));
    assert.equal((await t.call('member', 'PATCH', `${ws}/dashboards/${mine.id}`, { version: 1, layout: [{ widget: 'shell' }] })).status, 400);
    const moved = (await t.call('member', 'PATCH', `${ws}/dashboards/${mine.id}`, { version: 1, layout: [{ id: 'a', widget: 'tasks', x: 6, y: 0, w: 6, h: 3, pinned: true }, { id: 'b', widget: 'focus', x: 0, y: 0, w: 4, hidden: true }] })).body;
    assert.equal(moved.layout.length, 2);
    assert.equal((await t.call('member', 'POST', `${ws}/dashboards`, { scope: 'WORKSPACE', preset: 'executive' })).status, 403);
    const shared = (await t.call('manager', 'POST', `${ws}/dashboards`, { scope: 'WORKSPACE', preset: 'executive' })).body;
    assert.equal((await t.call('member', 'PATCH', `${ws}/dashboards/${shared.id}`, { name: 'Mine now' })).status, 403);
    const copy = (await t.call('member', 'POST', `${ws}/dashboards/${shared.id}/duplicate`)).body;
    assert.equal(copy.scope, 'PERSONAL');
    assert.equal((await t.call('member', 'POST', `${ws}/dashboards/${mine.id}/reset`)).body.layout.length, mine.layout.length);
    await t.call('member', 'PUT', `${ws}/dashboards/home`, { dashboardId: mine.id });
    const listed = (await t.call('member', 'GET', `${ws}/dashboards`)).body;
    assert.equal(listed.homeId, mine.id); assert.ok(listed.presets.length === 10 && listed.widgets.find((w) => w.key === 'governance').available === false);
    assert.ok(!(await t.call('lead', 'GET', `${ws}/dashboards`)).body.dashboards.some((row) => row.id === mine.id), 'personal dashboards are private');
  });

  test('governance: admins only; reviews, alerts and health from stored data; retention and export work', async () => {
    assert.equal((await t.call('manager', 'GET', `${ws}/governance`)).status, 403);
    assert.equal((await t.call('outsider', 'GET', `${ws}/governance`)).status, 404);
    const report = (await t.call('lead', 'GET', `${ws}/governance`)).body;
    assert.equal(report.permissions.byRole.GUEST, 1);
    assert.ok(report.alerts.some((alert) => alert.key === 'single-admin'));
    assert.ok(report.health.usage && report.sessions.managedBy === 'Clerk' && report.documentHistory.note);
    assert.equal(report.documentHistory.available, false, 'document history needs the audit-log plan');
    assert.equal((await t.call('lead', 'PUT', `${ws}/governance/retention`, { systemEventsDays: 3 })).status, 400);
    assert.equal((await t.call('lead', 'PUT', `${ws}/governance/retention`, { systemEventsDays: 30 })).body.systemEventsDays, 30);
    const old = await t.prisma.systemEvent.create({ data: { workspaceId: W.id, type: 'test.old', entityType: 'TASK', entityId: W.id, createdAt: new Date(Date.now() - 40 * 86_400_000) } });
    const { GovernanceService } = await import('../../dist/governance/governance.service.js');
    await t.get(GovernanceService).sweep();
    assert.equal(await t.prisma.systemEvent.findUnique({ where: { id: old.id } }), null);
    const exported = (await t.call('lead', 'GET', `${ws}/governance/export`)).body;
    assert.equal(exported.format, 'aven-workspace-export-v1'); assert.ok(Array.isArray(exported.tasks));
  });

  test('integration hub: registry statuses are honest; only real connections show as connected', async () => {
    const hub = (await t.call('member', 'GET', `${ws}/integrations`)).body;
    const byKey = Object.fromEntries(hub.providers.map((provider) => [provider.key, provider.status]));
    assert.equal(byKey.WEBHOOK_IN, 'AVAILABLE'); assert.equal(byKey.GITHUB, 'NOT_BUILT'); assert.equal(byKey.SLACK, 'NOT_BUILT');
    assert.ok(['AVAILABLE', 'NEEDS_CONFIGURATION'].includes(byKey.GOOGLE_CALENDAR));
    assert.equal(hub.connections.length, 0);
  });

  test('marketplace: browse and preview built-ins, plan checks before install, recipes install switched off, publish and moderate', async () => {
    const browse = (await t.call('member', 'GET', `${ws}/marketplace?kind=RECIPE`)).body;
    assert.ok(browse.listings.length >= 5 && browse.paid === false);
    const team = (await t.call('member', 'GET', `${ws}/marketplace/listings/aven:team:research-brief`)).body;
    assert.equal(team.compatible, false); assert.deepEqual(team.missing, ['aiAgents']);
    assert.equal((await t.call('member', 'POST', `${ws}/marketplace/listings/aven:team:research-brief/install`)).status, 402);
    const pack = (await t.call('member', 'POST', `${ws}/marketplace/listings/aven:pack:freelancer/install`)).body;
    assert.deepEqual(pack.created.map((item) => item.type), ['PROJECT_TEMPLATE', 'DASHBOARD', 'WORKFLOW']);
    assert.equal((await t.prisma.workflow.findUnique({ where: { id: pack.created[2].id } })).enabled, false);
    assert.equal((await t.call('guest', 'POST', `${ws}/marketplace/listings/aven:dashboard:student/install`)).status, 403);
    const wf = (await t.call('lead', 'POST', `${ws}/workflows`, { name: 'Shareable', trigger: { type: 'task_created' }, steps: [{ id: 'a', type: 'update_task', priority: 'HIGH' }] })).body;
    assert.equal((await t.call('member', 'POST', `${ws}/marketplace/listings`, { kind: 'RECIPE', sourceId: wf.id, summary: 'x', visibility: 'PUBLIC' })).status, 403);
    const listing = (await t.call('lead', 'POST', `${ws}/marketplace/listings`, { kind: 'RECIPE', sourceId: wf.id, summary: 'Raise priority on new tasks', visibility: 'PUBLIC' })).body;
    assert.equal(listing.status, 'SUBMITTED');
    assert.equal((await t.call('lead', 'POST', `${ws}/marketplace/listings/${listing.id}/install`)).status, 409);
    assert.equal((await t.call('lead', 'GET', '/marketplace/moderation')).status, 403, 'no moderators configured');
    await t.prisma.marketplaceListing.update({ where: { id: listing.id }, data: { status: 'PUBLISHED' } });
    assert.ok((await t.call('outsider', 'GET', `/workspaces/${(await t.prisma.workspaceMember.findFirst({ where: { user: { identitySubject: `outsider-${t.run}` } } })).workspaceId}/marketplace?q=priority`)).body.listings.some((row) => row.key === listing.id));
    assert.equal((await t.call('lead', 'POST', `${ws}/marketplace/listings/${listing.id}/versions`, { sourceId: wf.id, changelog: 'Same again' })).body.version, 2);
  });
});
