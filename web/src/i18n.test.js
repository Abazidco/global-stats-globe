import test from 'node:test';
import assert from 'node:assert/strict';
import { KEYS, pickLang, setLang, t } from './i18n.js';

test('every language has every string (numeric labels fall back to English)', () => {
  const numeric = new Set(['mag.1.0', 'mag.2.5', 'mag.4.5']);
  for (const [lang, keys] of Object.entries(KEYS)) {
    const missing = KEYS.en.filter((k) => !numeric.has(k) && !keys.includes(k));
    assert.deepEqual(missing, [], lang);
  }
});

test('pickLang: link first, then the browser, then English', () => {
  assert.equal(pickLang('ar', ['fr-FR']), 'ar');
  assert.equal(pickLang('xx', ['de-DE', 'es-MX']), 'es');
  assert.equal(pickLang(null, ['de-DE']), 'en');
});

test('t fills slots and falls back to English', () => {
  setLang('fr');
  assert.equal(t('yearLabel', { year: 2024, n: 3 }), '2024 · 3 pays');
  assert.equal(t('mag.2.5'), '2.5+');
  setLang('en');
});
