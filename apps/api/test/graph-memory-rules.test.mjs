import assert from 'node:assert/strict';
import { test } from 'node:test';
import { findDuplicates, impactOf, linkedObjects, parseKey, shortestTrail, similarity, suggestLinks, tokens } from '../dist/graph/graph-rules.js';
import { conflictsOf, detectCandidates, fingerprint, rank, sensitivity, subjectFrom } from '../dist/memory/memory-rules.js';

const A = '11111111-1111-4111-8111-111111111111'; const B = '22222222-2222-4222-8222-222222222222'; const C = '33333333-3333-4333-8333-333333333333';

test('AVEN links written in text become MENTIONS edges, each once', () => {
  const found = linkedObjects(`See /workspace/tasks/${A} and https://x/workspace/documents/${B} and again /workspace/tasks/${A}`);
  assert.deepEqual(found, [{ type: 'TASK', id: A }, { type: 'DOCUMENT', id: B }]);
  assert.deepEqual(parseKey(`TASK:${A}`), { type: 'TASK', id: A }); assert.equal(parseKey('NOPE:1'), null);
});

test('similarity ignores case, accents and common words; duplicates need a high score and say why', () => {
  assert.ok(tokens('The Draft Launch Plan').has('launch')); assert.ok(!tokens('The Draft Launch Plan').has('the'));
  assert.equal(similarity('Launch plan', 'launch  PLAN'), 1);
  assert.ok(similarity('Book venue for launch', 'Launch venue booking') >= 0.5);
  const pairs = findDuplicates([{ id: '1', title: 'Write launch announcement', projectId: 'p' }, { id: '2', title: 'Write the launch announcement', projectId: 'p' }, { id: '3', title: 'Pay invoices' }]);
  assert.equal(pairs.length, 1); assert.match(pairs[0].reason, /same project/);
});

test('missing-link suggestions use shared words or a title written in the text, and skip what is already connected', () => {
  const candidates = [{ type: 'DOCUMENT', id: A, title: 'Venue contract terms', href: null }, { type: 'TASK', id: B, title: 'Order catering', href: null }, { type: 'TASK', id: C, title: 'Venue contract signature', href: null }];
  const out = suggestLinks({ title: 'Negotiate venue contract', text: 'Remember to order catering early.' }, candidates, new Set([`TASK:${C}`]));
  assert.deepEqual(out.map((item) => item.node.id).sort(), [A, B].sort());
  assert.equal(out.find((item) => item.node.id === B).relation, 'REFERENCES');
});

test('trails find the shortest chain of stored edges; impact walks downstream with the chain', async () => {
  const graph = { [`TASK:${A}`]: [`TASK:${B}`], [`TASK:${B}`]: [`TASK:${C}`], [`TASK:${C}`]: [] };
  const node = (key) => ({ type: 'TASK', id: key.split(':')[1], title: key, href: null });
  const expand = async (key) => ({ nodes: (graph[key] ?? []).map(node), edges: (graph[key] ?? []).map((to) => ({ from: key, to, relation: 'DEPENDS_ON', basis: 'x', origin: 'RECORD' })) });
  const trail = await shortestTrail(`TASK:${A}`, `TASK:${C}`, expand);
  assert.equal(trail.edges.length, 2);
  const hits = await impactOf(node(`TASK:${A}`), async (n) => (graph[`TASK:${n.id}`] ?? []).map((key) => ({ node: node(key), reason: 'depends' })));
  assert.deepEqual(hits.map((hit) => hit.depth), [1, 2]); assert.match(hits[1].reason, /Indirect/);
});

test('sensitive text is recognised so it is never stored without consent', () => {
  assert.deepEqual(sensitivity('Ship the launch on Friday'), []);
  assert.ok(sensitivity('My password is hunter2').includes('a password or key'));
  assert.ok(sensitivity('Call me on +61 412 345 678').length);
  assert.ok(sensitivity('I take medication at noon').includes('health information'));
});

test('memory fingerprints de-duplicate by scope and normalised content; conflicts need the same subject in the same scope', () => {
  assert.equal(fingerprint({ scope: 'WORKSPACE', content: 'We  ship on Fridays' }), fingerprint({ scope: 'WORKSPACE', content: 'we ship on fridays' }));
  assert.notEqual(fingerprint({ scope: 'WORKSPACE', content: 'x' }), fingerprint({ scope: 'PERSONAL', ownerId: 'u', content: 'x' }));
  const base = { scope: 'WORKSPACE', ownerId: null, projectId: null, agentKey: null, status: 'ACTIVE' };
  const a = { ...base, id: '1', subject: 'release day', content: 'Fridays' }; const b = { ...base, id: '2', subject: 'Release  day', content: 'Tuesdays' }; const c = { ...base, id: '3', subject: 'release day', content: 'Tuesdays', scope: 'PROJECT', projectId: 'p' };
  assert.deepEqual(conflictsOf(a, [a, b, c]).map((m) => m.id), ['2']);
  assert.equal(subjectFrom('Our release day is Friday, always.'), 'our release day is friday, always');
});

test('candidate detection finds decisions, “remember…” messages, glossary lines and preferences, and skips sensitive text', () => {
  const { candidates, skippedSensitive } = detectCandidates({
    decisions: [{ id: A, title: 'Use Postgres', details: '', rationale: 'Team knows it', kind: 'DECISION', projectId: null }],
    chat: [{ conversationId: B, userId: 'u', text: 'Remember that I prefer short summaries' }, { conversationId: B, userId: 'u', text: 'remember my password is abc123' }, { conversationId: B, userId: 'u', text: 'What is due?' }],
    glossary: [{ documentId: C, title: 'Glossary', projectId: null, text: 'MRR: monthly recurring revenue\nnot a definition line' }],
    preferences: [{ userId: 'u', label: 'Working hours', value: '09:00–17:00', sourceId: null }],
  });
  assert.deepEqual(candidates.map((item) => item.sourceType), ['DECISION', 'CONVERSATION', 'DOCUMENT', 'SETTINGS']);
  assert.equal(candidates[1].scope, 'PERSONAL'); assert.equal(candidates[2].kind, 'GLOSSARY'); assert.equal(skippedSensitive, 1);
  assert.ok(candidates.every((item) => item.reason));
});

test('retrieval ranks by shared words, subject first', () => {
  const found = rank('when do we release', [{ subject: 'lunch', content: 'Noon' }, { subject: 'release day', content: 'Friday' }, { subject: 'deploys', content: 'We release after review' }]);
  assert.deepEqual(found.map((m) => m.subject), ['release day', 'deploys']);
});
