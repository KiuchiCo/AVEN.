import assert from 'node:assert/strict';
import { test } from 'node:test';
import { apiErrorText } from '../app/workspace/api-error.ts';
import { en } from '../app/i18n/en.ts';
import { a3En } from '../app/i18n/a3-en.ts';
import { loadLanguage } from '../app/i18n/core.ts';
// Other languages load on demand in the app; load them here as the browser would.
await Promise.all(['de', 'es', 'fr'].map(loadLanguage));

const limit = { message: 'The Free plan allows up to 5 projects. Upgrade to add more.', code: 'plan_limit', params: { plan: 'Free', limit: 5, resource: 'projects' } };

test('a known code is shown in the person’s language; English matches the server message', () => {
  assert.equal(apiErrorText('en', limit, 402), limit.message);
  assert.equal(apiErrorText('de', limit, 402), 'Der Tarif Free erlaubt bis zu 5 Projekte. Wechsle zu einem höheren Tarif, um mehr hinzuzufügen.');
  assert.match(apiErrorText('es', limit, 402), /^El plan Free permite hasta 5 proyectos/);
  assert.match(apiErrorText('fr', limit, 402), /^L’offre Free autorise jusqu’à 5 projets/);
});

test('singular, zero and guest wording for plan limits', () => {
  const one = { code: 'plan_limit', params: { plan: 'Pro', limit: 1, resource: 'customAgents' } };
  assert.equal(apiErrorText('en', one, 402), 'The Pro plan allows up to 1 custom agent. Upgrade to add more.');
  const zero = { code: 'plan_limit', params: { plan: 'Free', limit: 0, resource: 'customAgents' } };
  assert.equal(apiErrorText('en', zero, 402), 'The Free plan doesn’t include custom agents. Upgrade to add custom agents.');
  const members = { code: 'plan_limit', params: { plan: 'Free', limit: 3, resource: 'members', guestsFree: true } };
  assert.equal(apiErrorText('de', members, 402), 'Der Tarif Free erlaubt bis zu 3 Mitglieder. Wechsle zu einem höheren Tarif, um mehr hinzuzufügen. Gäste zählen nicht mit.');
});

test('feature, storage, not found and validation codes fill in their values, translating field and thing names', () => {
  assert.equal(apiErrorText('en', { code: 'plan_feature', params: { plan: 'Free', feature: 'analytics', upgrade: 'Plus and Pro' } }), 'The Free plan doesn’t include analytics. It’s available on Plus and Pro.');
  assert.equal(apiErrorText('de', { code: 'plan_feature', params: { plan: 'Free', feature: 'analytics', upgrade: 'Plus and Pro' } }), 'Der Tarif Free enthält Analysen nicht. Verfügbar in: Plus und Pro.');
  assert.match(apiErrorText('fr', { code: 'storage_full', params: { plan: 'Plus', size: '5 GB' } }), /5 GB/);
  assert.equal(apiErrorText('de', { code: 'not_found_thing', params: { thing: 'knowledge item' } }), 'Nicht gefunden: Wissenseintrag.');
  assert.equal(apiErrorText('es', { code: 'required', params: { label: 'Title' } }), 'El título es obligatorio.');
  assert.equal(apiErrorText('de', { code: 'length_between', params: { label: 'Unlisted field', max: 80 } }), 'Unlisted field muss zwischen 1 und 80 Zeichen lang sein.');
  assert.equal(apiErrorText('fr', { code: 'forbidden' }), 'Vous n’avez pas l’autorisation de faire cela.');
  assert.match(apiErrorText('de', { code: 'ai_credits_workspace', params: { date: '1 February' } }), /1 February/);
});

test('with no code, an unknown code, or no body, the English message (or status) is shown, never blank', () => {
  assert.equal(apiErrorText('de', { message: 'Folders can be nested up to 5 levels deep.' }, 400), 'Folders can be nested up to 5 levels deep.');
  assert.equal(apiErrorText('de', { message: 'Something odd.', code: 'brand_new_code' }, 400), 'Something odd.');
  assert.equal(apiErrorText('de', null, 502), 'HTTP 502');
  assert.equal(apiErrorText('xx', limit, 402), limit.message, 'an unsupported language is English');
});

test('every code the server can send has English text, and every resource, feature, thing and field has a word', () => {
  const codes = ['plan_limit', 'plan_limit_zero', 'plan_feature', 'plan_feature_only', 'storage_full', 'ai_credits_workspace', 'ai_credits_member', 'ai_credits_run', 'forbidden', 'not_found', 'not_found_thing', 'rate_limited', 'json_object', 'length_between', 'required', 'invalid', 'start_after_due'];
  for (const code of codes) assert.ok(`err.${code}` in en, code);
  for (const r of ['projects', 'databases', 'workflows', 'customAgents', 'members', 'storageBytes', 'aiCredits']) assert.ok(`err.res.${r}` in a3En && `err.res1.${r}` in a3En, r);
  for (const f of ['advancedAutomation', 'aiAgents', 'analytics', 'auditLog', 'rolePermissions']) assert.ok(`err.feature.${f}` in a3En, f);
});
