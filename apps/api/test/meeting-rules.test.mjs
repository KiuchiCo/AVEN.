import assert from 'node:assert/strict';
import { test } from 'node:test';
import { dueFrom, extractProposals, ownerFrom, proposalsFromAi, similarity } from '../dist/meetings/meeting-rules.js';

const members = [{ userId: 'u-mayu', displayName: 'Mayu Tanaka' }, { userId: 'u-sam1', displayName: 'Sam Lee' }, { userId: 'u-sam2', displayName: 'Sam Ortiz' }, { userId: 'u-ana', displayName: 'Ana' }];
const today = new Date('2026-11-29T09:00:00Z'); // a Sunday

test('lines become actions, decisions, questions and risks by their prefix; plain notes stay notes', () => {
  const found = extractProposals(['Discussed the launch.', 'Action: @Mayu send the press kit by Friday', 'Decision: launch moves to the 24th', 'Who owns the FAQ?', 'Risk: venue not confirmed', '- [ ] Book photographer'].join('\n'), { today, projectId: 'p1', members });
  assert.deepEqual(found.map((item) => item.kind), ['ACTION', 'DECISION', 'QUESTION', 'RISK', 'ACTION']);
  const [send] = found;
  assert.equal(send.title, 'send the press kit'); assert.equal(send.ownerId, 'u-mayu'); assert.equal(send.dueAt, '2026-12-04T12:00:00.000Z');
  assert.deepEqual(send.inferred, ['owner', 'dueAt', 'project']); assert.equal(send.origin, 'PATTERN'); assert.equal(send.state, 'PROPOSED');
});

test('owners are only guessed when exactly one member matches', () => {
  assert.equal(ownerFrom('ask @Ana', members), 'u-ana');
  assert.equal(ownerFrom('ask @Sam', members), null, 'two Sams: no guess');
  assert.equal(ownerFrom('ask @"Sam Lee"', members), 'u-sam1');
  assert.equal(ownerFrom('nobody named', members), null);
});

test('dates in words: ISO dates, tomorrow, and the next weekday', () => {
  assert.equal(dueFrom('by 2026-12-10', today), '2026-12-10T12:00:00.000Z');
  assert.equal(dueFrom('by tomorrow', today), '2026-11-30T12:00:00.000Z');
  assert.equal(dueFrom('before sunday', today), '2026-12-06T12:00:00.000Z', 'the next Sunday, not today');
  assert.equal(dueFrom('soon', today), null);
});

test('AI action text becomes AI-marked proposals; similar titles are recognised', () => {
  const ai = proposalsFromAi('Here are the action items:\n1. Draft the FAQ\n- Confirm the venue', 'p1');
  assert.deepEqual(ai.map((item) => [item.title, item.origin]), [['Draft the FAQ', 'AI'], ['Confirm the venue', 'AI']]);
  assert.ok(similarity('Prepare the press kit', 'Prepare press kit') >= 0.66);
  assert.ok(similarity('Book the venue', 'Draft the FAQ') < 0.2);
});
