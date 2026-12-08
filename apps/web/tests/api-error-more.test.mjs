import assert from 'node:assert/strict';
import { test } from 'node:test';
import { apiErrorText } from '../app/workspace/api-error.ts';
import { a3En } from '../app/i18n/a3-en.ts';
import { loadLanguage } from '../app/i18n/core.ts';
// Other languages load on demand in the app; load them here as the browser would.
await Promise.all(['de', 'es', 'fr'].map(loadLanguage));

const codes = ['version_missing', 'file_contents_missing', 'proposal_handled', 'plan_decided', 'folder_exists', 'assignee_not_member', 'api_key_invalid', 'own_messages_only', 'invitation_invalid', 'invitation_used', 'task_gone', 'records_gone', 'tasks_unavailable', 'items_not_found', 'risk_gone', 'no_workspace', 'team_admin_only', 'proposal_recipient_only', 'settings_changed', 'email_linked', 'not_undoable', 'unknown_status', 'bad_device_token', 'task_ids_required', 'subtasks_repeat', 'task_label_invalid', 'server_error', 'already_exists', 'item_gone', 'service_unavailable', 'search_length', 'name_exists', 'template_invalid', 'unknown_field'];

test('every new code has text in all four languages and never falls back to the English message', () => {
  for (const code of codes) {
    assert.ok(`err.${code}` in a3En, code);
    const params = { max: 80, thing: 'agent', part: 'task', field: 'colour' };
    const english = apiErrorText('en', { message: 'SERVER ENGLISH', code, params });
    assert.notEqual(english, 'SERVER ENGLISH', code);
    for (const language of ['de', 'es', 'fr']) {
      const text = apiErrorText(language, { message: 'SERVER ENGLISH', code, params });
      assert.notEqual(text, 'SERVER ENGLISH', `${language} ${code}`); assert.doesNotMatch(text, /\{\w+\}/, `${language} ${code} has an unfilled value`);
    }
  }
  assert.equal(codes.length, 34);
});

test('values inside the new sentences are filled and their words translated', () => {
  assert.equal(apiErrorText('de', { code: 'search_length', params: { max: 80 } }), 'Suche mit 2 bis 80 Zeichen.');
  assert.equal(apiErrorText('de', { code: 'name_exists', params: { thing: 'agent' } }), 'Diesen Namen gibt es bereits (KI-Agent).');
  assert.equal(apiErrorText('fr', { code: 'template_invalid', params: { part: 'task' } }), 'Ce modèle de projet contient des données de tâches non valides.');
  assert.equal(apiErrorText('es', { code: 'unknown_field', params: { field: 'colour' } }), 'Campo desconocido «colour».');
});
