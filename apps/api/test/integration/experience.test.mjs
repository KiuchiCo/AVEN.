import assert from 'node:assert/strict';
import { after, before, describe, test } from 'node:test';
import { boot, skip } from './harness.mjs';

describe('adaptive experience', { skip }, () => {
  let t; let W;
  const mine = (who, body) => t.call(who, 'PUT', '/experience/profile', body);
  before(async () => {
    t = await boot({ EXPERIENCE_ADMIN_IDS: '' });
    for (const name of ['sam', 'bo', 'ada']) await t.user(name);
    W = await t.workspace('sam');
    await t.member(W.id, 'bo', 'MEMBER');
    await t.prisma.experienceContent.deleteMany({}); await t.prisma.experienceContentVersion.deleteMany({}); await t.prisma.experienceRegistryEntry.deleteMany({});
  });
  after(async () => { await t?.close(); });

  test('visitors resolve choices without an account and nothing is stored', async () => {
    const before = await t.prisma.experienceProfile.count();
    const { status, body } = await t.call(null, 'POST', '/public/experience/resolve', { profile: { primaryRole: 'student' }, slots: ['home.hero'] });
    assert.equal(status, 200);
    assert.equal(body.content['home.hero'].headline, 'Your semester. Organised.');
    assert.equal(await t.prisma.experienceProfile.count(), before);
    assert.deepEqual((await t.call(null, 'POST', '/public/experience/resolve', { slots: ['home.hero'] })).body.content, {});
  });

  test('a profile is created, changed, kept private, versioned and reset', async () => {
    assert.equal((await t.call('sam', 'GET', '/experience/profile')).body.profile, null);
    const saved = await mine('sam', { primaryRole: 'student', secondaryRoles: ['entrepreneur'], objectives: ['studies'], industries: ['education'] });
    assert.equal(saved.status, 200);
    assert.equal(saved.body.version, 1);
    assert.equal(saved.body.config.featurePriorities[0], 'learning');
    // Another device reads the same profile; a teammate has their own.
    assert.deepEqual((await t.call('sam', 'GET', '/experience/profile')).body.profile.secondaryRoles, ['entrepreneur']);
    assert.equal((await t.call('bo', 'GET', '/experience/profile')).body.profile, null);
    assert.equal((await mine('sam', { primaryRole: 'owner' })).status, 400);
    assert.equal((await mine('sam', { userId: 'x', primaryRole: 'student' })).status, 400);
    const changed = await mine('sam', { primaryRole: 'business_owner', objectives: ['business_operations'], version: 1 });
    assert.equal(changed.body.version, 2);
    assert.equal(changed.body.config.featurePriorities[0], 'projects');
    assert.equal((await mine('sam', { knowledgeLevel: 'expert', version: 1 })).status, 409);
    assert.equal((await t.call('sam', 'DELETE', '/experience/profile')).body.profile, null);
  });

  test('dashboard recommendations follow the profile, respect roles and never change a layout', async () => {
    await mine('sam', { primaryRole: 'business_owner', objectives: ['business_operations'] });
    await mine('bo', { primaryRole: 'business_owner', objectives: ['business_operations'] });
    const path = `/workspaces/${W.id}/experience/recommendations`;
    const made = await t.call('sam', 'POST', `/workspaces/${W.id}/dashboards`, { name: 'Mine', layout: [{ widget: 'workspaceStats', x: 0, y: 0, w: 12, h: 3 }] });
    assert.equal(made.status, 201);
    const snapshot = () => t.prisma.dashboard.findUnique({ where: { id: made.body.id }, select: { layout: true, version: true } });
    const before = await snapshot();
    const first = (await t.call('sam', 'GET', path)).body.recommendations;
    assert.ok(first.length && first.every((row) => row.reason));
    assert.ok(!first.some((row) => row.widget === 'workspaceStats'), 'already on the dashboard');
    await mine('sam', { primaryRole: 'student', objectives: ['studies'] });
    const second = (await t.call('sam', 'GET', path)).body.recommendations;
    assert.ok(second.some((row) => row.widget === 'learning'));
    await mine('sam', { dismissed: ['widget.learning'] });
    assert.ok(!(await t.call('sam', 'GET', path)).body.recommendations.some((row) => row.widget === 'learning'));
    assert.deepEqual(await snapshot(), before);
    assert.equal((await t.call('ada', 'GET', path)).status, 404);
  });

  test('a profile grants nothing: the same member is refused the same things', async () => {
    await mine('bo', { primaryRole: 'executive' });
    assert.equal((await t.call('bo', 'GET', '/experience/admin/content')).status, 403);
    assert.equal((await t.call('sam', 'PUT', '/experience/admin/content', { key: 'home.hero.student', slot: 'home.hero', selectors: { role: 'student' }, payload: { headline: 'x' } })).status, 403, 'a workspace owner is not an administrator');
  });

  test('copy is drafted, approved, published, rolled back and switched off; drafts are never shown', async () => {
    process.env.EXPERIENCE_ADMIN_IDS = `ada-${t.run}`;
    const headline = async () => (await t.call(null, 'POST', '/public/experience/resolve', { profile: { primaryRole: 'student' }, slots: ['home.hero'] })).body.content['home.hero']?.headline;
    const key = 'home.hero.student';
    const draft = (text) => t.call('ada', 'PUT', '/experience/admin/content', { key, slot: 'home.hero', selectors: { role: 'student' }, payload: { headline: text } });
    const act = (action, extra) => t.call('ada', 'POST', `/experience/admin/content/${key}`, { action, ...extra });
    assert.equal((await draft('First edit')).status, 200);
    assert.equal(await headline(), 'Your semester. Organised.');
    assert.equal((await act('publish')).status, 409, 'approval comes first');
    const preview = await t.call('ada', 'POST', '/experience/admin/preview', { profile: { primaryRole: 'student' }, slots: ['home.hero'], draftKey: key });
    assert.equal(preview.body.content['home.hero'].headline, 'First edit');
    await act('approve'); assert.equal((await act('publish')).body.version, 1);
    assert.equal(await headline(), 'First edit');
    await draft('Second edit'); await act('approve'); await draft('Third edit');
    assert.equal((await act('publish')).status, 409, 'a new draft withdraws the approval');
    await act('approve'); await act('publish');
    assert.equal(await headline(), 'Third edit');
    assert.equal((await act('rollback', { version: 1 })).body.version, 3);
    assert.equal(await headline(), 'First edit');
    await act('disable'); assert.equal(await headline(), undefined);
    await act('enable'); assert.equal(await headline(), 'First edit');
    assert.equal((await t.call('ada', 'GET', '/experience/admin/content')).body.find((row) => row.key === key).versions.length, 3);
  });

  test('an administrator adds a role that people can then choose', async () => {
    assert.equal((await t.call('ada', 'PUT', '/experience/admin/registry', { kind: 'role', key: 'pilot', label: 'Pilot', features: ['calendar'] })).status, 200);
    assert.equal((await mine('bo', { primaryRole: 'pilot', objectives: [] })).body.config.featurePriorities[0], 'calendar');
  });

  test('events are counted without any person, and proposals change nothing', async () => {
    assert.equal((await t.call(null, 'POST', '/public/experience/events', { name: 'page_viewed', audience: 'student', page: '/pricing' })).status, 204);
    assert.ok((await t.call('ada', 'GET', '/experience/admin/events')).body.some((row) => row.name === 'page_viewed' && row.audience === 'student'));
    const before = (await t.call('bo', 'GET', '/experience/profile')).body.version;
    const proposal = await t.call('bo', 'POST', '/experience/propose', { text: 'I work in construction and need deadline tracking' });
    assert.ok(proposal.body.changes.objectives.includes('track_deadlines'));
    assert.equal((await t.call('bo', 'GET', '/experience/profile')).body.version, before);
  });

  test('the data download includes the profile and account deletion removes it', async () => {
    const exported = await t.call('bo', 'GET', '/session/export');
    assert.equal(exported.body.experience.data.primaryRole, 'pilot');
    const row = await t.prisma.user.findFirstOrThrow({ where: { displayName: 'bo', email: { contains: t.run } } });
    assert.equal((await t.call('bo', 'POST', '/session/delete-account', { confirmEmail: row.email })).status, 200);
    assert.equal(await t.prisma.experienceProfile.count({ where: { userId: row.id } }), 0);
  });
});
