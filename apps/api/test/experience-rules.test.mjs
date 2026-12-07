import assert from 'node:assert/strict';
import { test } from 'node:test';
import { dockOrderCheck } from './fixtures/dock-order.mjs';
import { adapts, communicationSection, defaultRegistry, emptyProfile, features, mergeRegistry, parseEvent, parseProfileChange, parseVariant, propose, readProfile, resolve, selectContent } from '../dist/experience/experience-rules.js';
import { builtInContent } from '../dist/experience/experience-content.js';
import { widgets } from '../dist/dashboards/dashboard-rules.js';
import { isExperienceAdmin } from '../dist/experience/experience.service.js';

const profile = (changes) => ({ ...emptyProfile, ...changes });
const six = ['student', 'professional', 'entrepreneur', 'business_owner', 'construction', 'freelancer'];

test('every registry entry names real features and real dashboard widgets', () => {
  for (const kind of Object.values(defaultRegistry)) for (const entry of Object.values(kind)) {
    for (const feature of entry.features) assert.ok(features[feature], feature);
    for (const widget of entry.widgets ?? []) assert.ok(widgets[widget], widget);
  }
  assert.deepEqual(Object.entries(defaultRegistry.role).filter(([, entry]) => entry.core).map(([key]) => key), six);
});

test('shipped copy is valid, uniquely keyed and names real choices', () => {
  assert.equal(new Set(builtInContent.map((variant) => variant.key)).size, builtInContent.length);
  for (const variant of builtInContent) {
    parseVariant(variant);
    if (variant.selectors.role) assert.ok(defaultRegistry.role[variant.selectors.role], variant.key);
    if (variant.selectors.objective) assert.ok(defaultRegistry.objective[variant.selectors.objective], variant.key);
    assert.ok(!/\$\d/.test(JSON.stringify(variant.payload)), `no prices in copy: ${variant.key}`);
  }
});

test('changes are validated: unknown fields and choices are refused, partial changes keep the rest', () => {
  const saved = parseProfileChange({ primaryRole: 'student', secondaryRoles: ['entrepreneur', 'student'], industries: ['education', 'technology'], objectives: ['studies', 'manage_projects'] }, emptyProfile);
  assert.deepEqual(saved.secondaryRoles, ['entrepreneur']);
  assert.equal(parseProfileChange({ knowledgeLevel: 'expert' }, saved).primaryRole, 'student');
  for (const wrong of [{}, { plan: 'BUSINESS' }, { primaryRole: 'admin' }, { objectives: ['x'] }, { mode: 'off' }, { navOrder: ['/workspace/nope'] }, { complete: 'yes' }, { version: 3 }]) assert.throws(() => parseProfileChange(wrong, saved), JSON.stringify(wrong));
  assert.equal(parseProfileChange({ primaryRole: null }, saved).primaryRole, null);
  assert.deepEqual(readProfile({ primaryRole: 'gone', objectives: ['studies', 'gone'] }).objectives, ['studies']);
  assert.deepEqual(readProfile(null), emptyProfile);
});

test('ordering never drops a feature, and the dock keeps every destination with Home first', () => {
  for (const value of [emptyProfile, ...six.map((primaryRole) => profile({ primaryRole }))]) {
    const result = resolve(value);
    assert.deepEqual([...result.featurePriorities].sort(), Object.keys(features).sort());
    dockOrderCheck(result.navOrder);
  }
});

test('priority: objectives, then context, primary role, secondary roles, industry, interests, default', () => {
  const first = (changes, context) => resolve(profile(changes), defaultRegistry, context).featurePriorities[0];
  assert.equal(first({}), 'tasks');
  assert.equal(first({ primaryRole: 'business_owner', objectives: ['studies'] }), 'learning');
  assert.equal(first({ primaryRole: 'student' }, 'analytics'), 'analytics');
  assert.equal(first({ primaryRole: 'student', objectives: ['automate'] }, 'analytics'), 'automations');
  assert.equal(first({ primaryRole: 'business_owner', secondaryRoles: ['student'] }), 'projects');
  assert.equal(first({ secondaryRoles: ['researcher'], industries: ['finance'] }), 'knowledge');
  assert.equal(first({ industries: ['finance'], featureInterests: ['learning'] }), 'analytics');
  assert.equal(first({ featureInterests: ['learning'] }), 'learning');
});

test('standard mode and an empty profile change nothing', () => {
  for (const value of [emptyProfile, profile({ primaryRole: 'student', mode: 'standard' })]) {
    assert.equal(adapts(value), false);
    assert.deepEqual(resolve(value).featurePriorities, Object.keys(features));
    assert.deepEqual(selectContent(builtInContent, value, ['home.hero']), {});
    assert.deepEqual(resolve(value).dashboard, []);
  }
});

test('each of the six audiences gets its own headline, the same every time', () => {
  const headlines = six.map((primaryRole) => selectContent(builtInContent, profile({ primaryRole }), ['home.hero'])['home.hero'].headline);
  assert.equal(new Set(headlines).size, 6);
  assert.equal(headlines[0], 'Your semester. Organised.');
  assert.deepEqual(headlines, six.map((primaryRole) => selectContent([...builtInContent].reverse(), profile({ primaryRole }), ['home.hero'])['home.hero'].headline));
});

test('content fallback: objective with role, objective, role or industry, general, then the page itself', () => {
  const variant = (key, selectors) => ({ key, slot: 's', selectors, payload: { title: key } });
  const all = [variant('general', {}), variant('role', { role: 'student' }), variant('objective', { objective: 'studies' }), variant('exact', { objective: 'studies', role: 'student' }), variant('second', { role: 'freelancer' })];
  const pick = (changes, from = all) => selectContent(from, profile(changes), ['s']).s?.key;
  assert.equal(pick({ primaryRole: 'student', objectives: ['studies'] }), 'exact');
  assert.equal(pick({ primaryRole: 'freelancer', objectives: ['studies'] }), 'objective');
  assert.equal(pick({ primaryRole: 'student' }), 'role');
  assert.equal(pick({ primaryRole: 'freelancer', secondaryRoles: ['student'] }), 'second');
  assert.equal(pick({ primaryRole: 'employee' }), 'general');
  assert.equal(pick({ primaryRole: 'employee' }, all.slice(1)), undefined);
});

test('prices are the same for everyone: no audience copy exists for plans themselves', () => {
  assert.deepEqual([...new Set(builtInContent.filter((variant) => variant.slot.startsWith('pricing')).map((variant) => variant.slot))], ['pricing.intro']);
});

test('assistant context follows the profile and says the person’s own request wins', () => {
  assert.equal(communicationSection(null), '');
  const text = communicationSection({ knowledgeLevel: 'expert', primaryRole: 'developer', languageStyle: 'technical' });
  assert.match(text, /precise, technical/);
  assert.match(text, /always overrides these defaults/);
  assert.match(communicationSection({ knowledgeLevel: 'beginner' }), /define unfamiliar words/);
});

test('a plain description becomes a proposal, not a change', () => {
  const current = profile({});
  const changes = propose('I work in construction and manage three projects. I mainly need deadline tracking and team coordination.', current);
  assert.equal(changes.primaryRole, 'construction');
  assert.deepEqual(changes.industries, ['construction']);
  assert.deepEqual(changes.objectives.sort(), ['coordinate_teams', 'manage_projects', 'track_deadlines']);
  assert.deepEqual(current, emptyProfile);
  assert.deepEqual(propose('Hello there', current), {});
});

test('registry additions need no code; disabled entries stop being offered', () => {
  const merged = mergeRegistry([{ kind: 'role', key: 'pilot', enabled: true, data: { label: 'Pilot', features: ['calendar'] } }, { kind: 'role', key: 'other', enabled: false, data: {} }]);
  assert.equal(parseProfileChange({ primaryRole: 'pilot' }, emptyProfile, merged).primaryRole, 'pilot');
  assert.equal(resolve(profile({ primaryRole: 'pilot' }), merged).featurePriorities[0], 'calendar');
  assert.throws(() => parseProfileChange({ primaryRole: 'other' }, emptyProfile, merged));
});

test('events carry no free text, and copy links stay on this site', () => {
  assert.deepEqual(parseEvent({ name: 'page_viewed', audience: 'jane@example.com', page: '/x?email=jane' }), { name: 'page_viewed', audience: null, page: null });
  assert.throws(() => parseEvent({ name: 'anything' }));
  assert.throws(() => parseEvent({ name: 'page_viewed', userId: '1' }));
  for (const href of ['javascript:alert(1)', '//evil.example', 'https://evil.example']) assert.throws(() => parseVariant({ key: 'a.b', slot: 'a', payload: { href } }), href);
});

test('administrators are only the listed sign-in ids', () => {
  assert.equal(isExperienceAdmin({ subject: 'user_1' }, undefined), false);
  assert.equal(isExperienceAdmin({ subject: '' }, ''), false);
  assert.equal(isExperienceAdmin({ subject: 'user_1' }, 'user_2, user_1'), true);
});
