import assert from 'node:assert/strict';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { apiMessage } from '../app/workspace/api-error.ts';
import { setActiveLanguage } from '../app/i18n/core.ts';
import { loadLanguage } from '../app/i18n/core.ts';
// Other languages load on demand in the app; load them here as the browser would.
await Promise.all(['de', 'es', 'fr'].map(loadLanguage));

test('apiMessage (used by the screens) keeps their own wording when the server sent no message, and translates a code', () => {
  setActiveLanguage('de');
  assert.equal(apiMessage(null, 'AVEN could not complete that request.'), 'AVEN could not complete that request.');
  assert.equal(apiMessage({ message: 'Folders can be nested up to 5 levels deep.' }, 'x'), 'Folders can be nested up to 5 levels deep.');
  assert.equal(apiMessage({ message: 'Forbidden', code: 'forbidden' }, 'x'), 'Dazu hast du keine Berechtigung.');
  setActiveLanguage('en');
  assert.equal(apiMessage({ message: 'Forbidden', code: 'forbidden' }, 'x'), 'You do not have permission to do that.');
});

test('screens read API errors through apiMessage: only a few direct body.message readers remain (ratchet)', () => {
  const walk = (dir) => readdirSync(dir).flatMap((name) => { const p = join(dir, name); return statSync(p).isDirectory() ? walk(p) : /\.(ts|tsx)$/.test(name) ? [p] : []; });
  const direct = walk(new URL('../app', import.meta.url).pathname).filter((f) => !f.includes('/i18n/') && !f.endsWith('api-error.ts'))
    .flatMap((f) => readFileSync(f, 'utf8').split('\n').filter((l) => /(body|json|result|problem|payload)\??\.message\b/.test(l) && !l.includes('apiMessage')).map(() => f));
  assert.ok(direct.length <= 8, `${direct.length} direct readers: ${[...new Set(direct)].join(', ')}`);
});
