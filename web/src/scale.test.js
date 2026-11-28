import assert from 'node:assert/strict';
import test from 'node:test';
import { latestGoodYear, makeScale, quantile } from './scale.js';

const range = (n, f) => Array.from({ length: n }, (_, i) => f(i));

test('latestGoodYear skips a recent year with thin coverage', () => {
  const data = { A: { 2022: 1, 2023: 1, 2024: 1 }, B: { 2022: 1, 2023: 1 }, C: { 2022: 1, 2023: 1 } };
  assert.equal(latestGoodYear(data), 2023);
});

test('quantile interpolates', () => {
  assert.equal(quantile([0, 10], 0.5), 5);
  assert.equal(quantile([1, 2, 3], 1), 3);
});

test('makeScale uses log for skewed positive data only', () => {
  assert.equal(makeScale(range(100, (i) => 10 ** (3 + i / 15)), 'neutral').log, true); // 1e3 .. 1e9.6
  assert.equal(makeScale(range(100, (i) => 10 + i), 'better').log, false);
  assert.equal(makeScale(range(100, (i) => i - 50), 'worse').log, false); // log impossible with values <= 0
});

test('makeScale clips one extreme outlier so the rest keep their colors', () => {
  const coffee = [...range(99, (i) => i / 10), 45]; // 0..9.8 kg, plus Hong Kong at 45
  const s = makeScale(coffee, 'neutral');
  assert.ok(s.hi < 10, `top of scale should ignore the outlier, got ${s.hi}`);
  assert.equal(s.clippedHi, true);
  assert.equal(s.scale(45), s.scale(s.hi)); // the outlier gets the end color
  assert.notEqual(s.scale(2), s.scale(8));
});

test('makeScale survives a single value and zeros on a log scale', () => {
  assert.match(makeScale([5], 'neutral').scale(5), /^(rgb|#)/);
  const s = makeScale([0, ...range(100, (i) => 10 ** (1 + i / 20))], 'neutral');
  assert.equal(s.log, true);
  assert.equal(s.scale(0), s.color(0));
});
