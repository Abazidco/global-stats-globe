import assert from 'node:assert/strict';
import test from 'node:test';
import { rank } from './panel.js';

test('rank counts only countries with a value that year', () => {
  const data = { A: { 2020: 5 }, B: { 2020: 9 }, C: { 2021: 99 }, D: { 2020: 1 } };
  assert.deepEqual(rank(data, 'A', 2020), { rank: 2, of: 3 });
  assert.deepEqual(rank(data, 'B', 2020), { rank: 1, of: 3 });
  assert.equal(rank(data, 'C', 2020), null);
});
