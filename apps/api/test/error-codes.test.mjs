import assert from 'node:assert/strict';
import { test } from 'node:test';
import { errorCodeFor } from '../dist/common/error-codes.js';

const cases = [
  [402, 'This workspace has used its AI credits for this billing month. They reset on 1 February.', 'ai_credits_workspace', { date: '1 February' }],
  [402, 'You have used your personal AI credits for this month, as set in the workspace’s AI policy.', 'ai_credits_member', undefined],
  [402, 'This run reached its limit of 30 credits, set in the workspace’s AI policy.', 'ai_credits_run', { limit: 30 }],
  [403, 'Forbidden', 'forbidden', undefined],
  [403, 'Forbidden resource', 'forbidden', undefined],
  [404, 'Not found.', 'not_found', undefined],
  [404, 'Task not found in this workspace.', 'not_found_thing', { thing: 'task' }],
  [404, 'Knowledge item not found in this workspace.', 'not_found_thing', { thing: 'knowledge item' }],
  [404, 'Record not found in this database.', 'not_found_thing', { thing: 'record' }],
  [404, 'Mystery not found.', 'not_found', undefined],
  [429, 'Too many requests. Please slow down and try again shortly.', 'rate_limited', undefined],
  [429, 'Too many attempts. Please wait a few minutes.', 'rate_limited', undefined],
  [400, 'A JSON object is required.', 'json_object', undefined],
  [400, 'Name must be between 1 and 120 characters.', 'length_between', { label: 'Name', max: 120 }],
  [400, 'Title is required.', 'required', { label: 'Title' }],
  [400, 'Project is invalid.', 'invalid', { label: 'Project' }],
  [400, 'The start date cannot be after the due date.', 'start_after_due', undefined],
];

test('the common refusals are recognised from status and message, with the values to fill in', () => {
  for (const [status, message, code, params] of cases) assert.deepEqual(errorCodeFor(status, message), params ? { code, params } : { code }, `${status} ${message}`);
});

test('anything else, or the right text under the wrong status, has no code', () => {
  assert.equal(errorCodeFor(400, 'Folders can be nested up to 5 levels deep.'), null);
  assert.equal(errorCodeFor(500, 'Not found.'), null);
  assert.equal(errorCodeFor(403, 'Only owners and administrators can change that.'), null);
  assert.equal(errorCodeFor(404, undefined), null);
  assert.equal(errorCodeFor(404, ['Not found.']), null);
});
