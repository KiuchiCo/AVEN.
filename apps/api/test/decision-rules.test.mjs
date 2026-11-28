import assert from 'node:assert/strict';
import { test } from 'node:test';
import { diffDecision, directReason, fingerprint, indirectReason, isMaterial, parseDecision, parseLink } from '../dist/decisions/decision-rules.js';

test('a decision needs a title; dates, statuses and kinds are checked', () => {
  assert.throws(() => parseDecision({}, true), /Title is required/);
  assert.deepEqual(parseDecision({ title: ' Launch on the 17th ', decidedOn: '2026-12-01' }, true), { title: 'Launch on the 17th', decidedOn: new Date('2026-12-01T00:00:00.000Z') });
  assert.throws(() => parseDecision({ title: 'x', decidedOn: '1 Dec' }, true), /date like/);
  assert.throws(() => parseDecision({ title: 'x', status: 'DONE' }, true), /Status must be one of/);
  assert.throws(() => parseDecision({ status: 'SUPERSEDED' }, false), /Supersede/);
  assert.throws(() => parseDecision({ title: 'x', sourceType: 'MEETING' }, true), /needs the id/);
});

test('links name a canonical object and a relationship from a small set', () => {
  const id = '11111111-1111-4111-8111-111111111111';
  assert.deepEqual(parseLink({ targetType: 'TASK', targetId: id }), { targetType: 'TASK', targetId: id, relation: 'DECIDES', note: null });
  assert.throws(() => parseLink({ targetType: 'FILE', targetId: id }), /Linked object must be one of/);
  assert.throws(() => parseLink({ targetType: 'TASK', targetId: id, relation: 'BLOCKS' }), /Relationship must be one of/);
});

test('changes are recorded field by field; only material ones raise impact review, with a stable fingerprint', () => {
  const before = { title: 'Launch on the 17th', details: '', status: 'ACTIVE', decidedOn: null, rationale: null };
  const changes = diffDecision(before, { title: 'Launch on the 24th', rationale: 'Press availability' });
  assert.deepEqual(changes.title, { from: 'Launch on the 17th', to: 'Launch on the 24th' });
  assert.ok(isMaterial(changes)); assert.ok(!isMaterial(diffDecision(before, { rationale: 'Why' })));
  assert.equal(fingerprint(changes), fingerprint({ ...changes, rationale: { from: 'a', to: 'b' } }), 'non-material fields do not change the fingerprint');
  assert.notEqual(fingerprint(changes), fingerprint(diffDecision(before, { title: 'Launch on the 31st' })));
  assert.match(directReason('IMPLEMENTED_BY', changes), /implements this decision.*title changed from Launch on the 17th to Launch on the 24th/);
  assert.match(indirectReason('Press plan', changes), /^Indirect: it is linked to “Press plan”/);
});
