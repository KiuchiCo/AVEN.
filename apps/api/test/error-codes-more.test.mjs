import assert from 'node:assert/strict';
import { test } from 'node:test';
import { errorCodeFor } from '../dist/common/error-codes.js';

const fixed = {
  'That version does not exist.': 'version_missing', 'The file contents are missing from storage.': 'file_contents_missing', 'This proposal has already been handled.': 'proposal_handled',
  'This plan has already been decided.': 'plan_decided', 'A folder with that name already exists here.': 'folder_exists', 'Assignee must be a member of this workspace.': 'assignee_not_member',
  'This API key is not valid.': 'api_key_invalid', 'You can only edit your own messages.': 'own_messages_only', 'This invitation is invalid, expired, or has already been used.': 'invitation_invalid',
  'This invitation is invalid, expired or was withdrawn.': 'invitation_invalid', 'This invitation was already used.': 'invitation_used', 'The task no longer exists.': 'task_gone',
  'Some selected records no longer exist. Refresh and try again.': 'records_gone', 'One or more selected tasks are not in this workspace.': 'tasks_unavailable',
  'One or more selected tasks are no longer available.': 'tasks_unavailable', 'One of those items was not found, or you cannot see it.': 'items_not_found',
  'That risk is not showing for this project any more.': 'risk_gone', 'Your AVEN account is not connected to a workspace yet.': 'no_workspace',
  'Only the project owner or a workspace administrator can change the team.': 'team_admin_only', 'Only the person it was proposed to can decide this.': 'proposal_recipient_only',
  'Your experience settings changed somewhere else. Reload them first.': 'settings_changed', 'This email is already linked to another AVEN account. Contact support to resolve it.': 'email_linked',
  'This action cannot be undone.': 'not_undoable', 'Unknown status.': 'unknown_status', 'That is not a valid device token.': 'bad_device_token', 'Task IDs are required.': 'task_ids_required',
  'Subtasks cannot repeat.': 'subtasks_repeat', 'Task label must be 1–32 letters, numbers, underscores, or hyphens.': 'task_label_invalid', 'Something went wrong. Please try again.': 'server_error',
  'That already exists. Refresh to see the latest version.': 'already_exists', 'That item no longer exists. It may have just been deleted.': 'item_gone',
  'This service is briefly unavailable. Please try again in a moment.': 'service_unavailable',
};

test('the next 30 most common sentences get a code whatever the status', () => {
  for (const [message, code] of Object.entries(fixed)) for (const status of [400, 404, 409]) assert.deepEqual(errorCodeFor(status, message), { code }, message);
  assert.ok(Object.keys(fixed).length >= 30);
});

test('sentences with values, and the wider "not found" forms', () => {
  assert.deepEqual(errorCodeFor(400, 'Search must be between 2 and 100 characters.'), { code: 'search_length', params: { max: 100 } });
  assert.deepEqual(errorCodeFor(400, 'Search for between 2 and 80 characters.'), { code: 'search_length', params: { max: 80 } });
  assert.deepEqual(errorCodeFor(409, 'An agent with that name already exists.'), { code: 'name_exists', params: { thing: 'agent' } });
  assert.deepEqual(errorCodeFor(409, 'A workflow with that name already exists.'), { code: 'name_exists', params: { thing: 'workflow' } });
  assert.deepEqual(errorCodeFor(400, 'This project template has invalid milestone data.'), { code: 'template_invalid', params: { part: 'milestone' } });
  assert.deepEqual(errorCodeFor(400, 'Unknown field “colour”.'), { code: 'unknown_field', params: { field: 'colour' } });
  assert.deepEqual(errorCodeFor(404, 'Milestone not found in this project.'), { code: 'not_found_thing', params: { thing: 'milestone' } });
  assert.deepEqual(errorCodeFor(404, 'Comment not found on this task.'), { code: 'not_found_thing', params: { thing: 'comment' } });
  assert.equal(errorCodeFor(400, 'toString'), null, 'prototype names are not codes');
});
