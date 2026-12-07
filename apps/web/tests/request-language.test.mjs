import assert from 'node:assert/strict';
import { test } from 'node:test';
import { loadLanguage, pickLanguage, translate } from '../app/i18n/core.ts';

test('shared and invitation pages follow the reader’s browser language, falling back to English', async () => {
  assert.equal(pickLanguage('de-CH,de;q=0.9,en;q=0.8'), 'de');
  assert.equal(pickLanguage('ja,fr;q=0.7,en;q=0.5'), 'fr', 'an unsupported first choice falls through to the next supported one');
  assert.equal(pickLanguage('en;q=0.4,es;q=0.9'), 'es', 'quality values decide the order');
  assert.equal(pickLanguage('fr;q=0'), 'en', 'q=0 means not acceptable');
  assert.equal(pickLanguage(''), 'en');
  assert.equal(pickLanguage(null), 'en');
  await loadLanguage('es'); // node has no `require` here, so other languages load on demand as they do in the browser
  assert.equal(translate(pickLanguage('es-ES'), 'sh.done'), 'Hecho');
});
