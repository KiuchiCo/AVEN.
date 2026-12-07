import assert from 'node:assert/strict';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { systemPrompt, allTools } from '../dist/ai/ai-rules.js';
import { expertSystem } from '../dist/ai/router.js';
import { systemAgents } from '../dist/ai/agents.js';
import { builtInTeams } from '../dist/mission/agent-team-rules.js';
import { workflowTemplates } from '../dist/workflows/workflow-rules.js';
import { multiStepSystem } from '../dist/command/command-rules.js';
import { registry } from '../dist/integrations/integrations.service.js';
import { builtInContent } from '../dist/experience/experience-content.js';

// Nothing AVEN tells a person or a model may claim a capability that does not exist. The words below are claims; the registry says what is built.
const unbuilt = /\b(slack|dropbox|github|gitlab|figma|trello|jira|salesforce|hubspot|notion|asana|google drive|microsoft teams|zoom)\b/i;
const claimsLink = /\b(connect(s|ed)? (to|with)|integrat\w* (with|into)|sync(s|ed)? (with|to)|imports? from|works? with|plugs? into|built-in .* for|native .* for)\b/i;
const denies = /\b(not|no|never|cannot|can’t|can't|isn’t|isn't|aren’t|without|yet|planned|not built|unavailable|off)\b/i;
const sentences = (text) => String(text).split(/(?<=[.!?])\s+|\n+/).map((s) => s.trim()).filter(Boolean);

/** The reasons a sentence would be a false claim. Questions are skipped (a FAQ asks what people ask). */
function problems(text, { webOn = false } = {}) {
  const found = [];
  for (const sentence of sentences(text)) {
    if (sentence.endsWith('?')) continue;
    if (unbuilt.test(sentence) && claimsLink.test(sentence) && !denies.test(sentence)) found.push(`claims an integration that is not built: ${sentence.slice(0, 140)}`);
    if (!webOn && /\b(can|could|will|lets?|able to)\b[^.]{0,40}\b(search|browse|look up)\b[^.]{0,20}\bthe (public )?(web|internet)\b/i.test(sentence) && !/\b(where|when|if|cannot|can’t|can't|not|unless|only|off|switched on|turned on|configured|set up|available)\b/i.test(sentence)) found.push(`claims web access without saying it depends on configuration: ${sentence.slice(0, 140)}`);
    if (/\b(remember(s)?|recall(s)?|knows?)\b[^.]{0,30}\b(everything|all (your|our) (past|previous)|every (past |previous )?(conversation|chat))\b/i.test(sentence) || /\bnever forgets?\b/i.test(sentence)) found.push(`claims memory the assistant does not have: ${sentence.slice(0, 140)}`);
  }
  return found;
}
const walk = (dir, out = []) => { for (const name of readdirSync(dir)) { if (['node_modules', 'generated', 'dist', '.next'].includes(name)) continue; const full = join(dir, name); statSync(full).isDirectory() ? walk(full, out) : out.push(full); } return out; };

test('the scanner itself catches the claims it exists for', () => {
  assert.ok(problems('AVEN. connects to Slack and posts your updates.').length);
  assert.ok(problems('Sync with Google Drive every hour.').length);
  assert.ok(problems('The assistant can search the web for anything.').length);
  assert.ok(problems('It remembers everything you ever told it.').length);
  assert.equal(problems('Not directly yet: AVEN. does not integrate with Slack.').length, 0);
  assert.equal(problems('It can search the web where web search is switched on.').length, 0);
});

test('system prompts, built-in agents and teams, automation templates and tool descriptions make no false claim', () => {
  // What is only sent or offered when web search is configured (its prompt line and its tool) may say so plainly.
  const webOnly = [systemPrompt('Acme', new Date(), true), allTools.find((tool) => tool.name === 'search_web').description];
  const texts = [systemPrompt('Acme', new Date(), false), expertSystem, multiStepSystem,
    ...systemAgents.flatMap((a) => [a.name, a.description, a.instructions]), ...builtInTeams.flatMap((x) => [x.name, x.description]),
    ...workflowTemplates.flatMap((x) => [x.name, x.description]), ...allTools.filter((tool) => tool.name !== 'search_web').map((tool) => tool.description)];
  assert.ok(texts.length > 30);
  assert.deepEqual([...texts.flatMap((x) => problems(x)), ...webOnly.flatMap((x) => problems(x, { webOn: true }))], []);
  assert.match(systemPrompt('Acme', new Date(), false), /cannot browse the web/, 'with web search off the assistant is told it cannot browse');
  assert.ok(!allTools.some((tool) => unbuilt.test(`${tool.name} ${tool.description}`)));
});

test('the Integration Hub registry builds only what exists: calendars and incoming webhooks; every other provider says NOT_BUILT', () => {
  process.env.DATABASE_URL ??= 'postgresql://user:pass@localhost:5432/honesty';
  const live = registry().filter((p) => p.status !== 'NOT_BUILT').map((p) => p.key).sort();
  assert.deepEqual(live, ['GOOGLE_CALENDAR', 'OUTLOOK_CALENDAR', 'WEBHOOK_IN']);
  for (const provider of registry()) if (unbuilt.test(provider.name)) assert.equal(provider.status, 'NOT_BUILT', provider.name);
});

test('no built-in listing, template or experience copy on the server mentions an integration that is not built', () => {
  const mentions = [];
  for (const file of walk(new URL('../src', import.meta.url).pathname)) {
    if (!file.endsWith('.ts') || /integrations\.service\.ts$|api-environment\.ts$/.test(file)) continue; // the registry lists them as NOT_BUILT; the environment file lists email domains
    const match = readFileSync(file, 'utf8').match(unbuilt); if (match) mentions.push(`${file.split('/src/')[1]}: ${match[0]}`);
  }
  assert.deepEqual(mentions, []);
  assert.deepEqual(builtInContent.flatMap((v) => problems(JSON.stringify(v))), []);
});

test('the website, help and FAQ copy that describes these capabilities stays honest', () => {
  const web = new URL('../../web/app', import.meta.url).pathname;
  const files = walk(join(web, '(site)')).filter((f) => /\.(ts|tsx)$/.test(f) && !/\.css$/.test(f)).concat(['i18n/en.ts', 'i18n/systems-en.ts', 'i18n/a2-en.ts', 'i18n/a3-en.ts', 'i18n/a4-en.ts', 'i18n/a5-en.ts'].map((f) => join(web, f)));
  const found = files.flatMap((file) => problems(readFileSync(file, 'utf8').replace(/\\'/g, '’')).map((p) => `${file.split('/app/')[1]}: ${p}`));
  assert.deepEqual(found, []);
});
