import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { en } from '../app/i18n/en.ts';

const read = (path) => readFileSync(new URL(path, import.meta.url), 'utf8');
const server = [...read('../../api/src/dashboards/dashboard-rules.ts').matchAll(/^ {2}(\w+): w\('/gm)].map((match) => match[1]);

test('every widget the server offers can be drawn, named and described, and nothing else is drawn', () => {
  const sources = [...read('../app/workspace/dashboard-builder/sources.ts').split('export const sources')[1].matchAll(/^ {2}(\w+):|, (\w+): taskSource/gm)].map((match) => match[1] ?? match[2]);
  const own = [...read('../app/workspace/dashboard-builder/widgets.tsx').split('const own:')[1].split('\n};')[0].matchAll(/(\w+): (?:\(|\(props\) =>)/g)].map((match) => match[1]);
  assert.ok(server.length >= 50);
  assert.deepEqual([...new Set([...sources, ...own])].sort(), [...server].sort());
  for (const key of server) { assert.ok(en[`sy.widget.${key}`], `name ${key}`); assert.ok(en[`dash.d.${key}`], `description ${key}`); }
});
