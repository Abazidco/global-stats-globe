import test from 'node:test';
import assert from 'node:assert/strict';
import { fullValue, project, rankRows } from './report.js';

test('project maps the cropped world onto the image', () => {
  assert.deepEqual(project([-180, 84], 360, 142), [0, 0]);
  assert.deepEqual(project([180, -58], 360, 142), [360, 142]);
  assert.deepEqual(project([0, 13], 360, 142), [180, 71]);
});

test('rankRows: highest first, ties share a rank, unnamed codes left out', () => {
  const data = { A: { 2024: 5 }, B: { 2024: 9 }, C: { 2024: 5 }, D: { 2023: 1 }, X: { 2024: 99 } };
  const rows = rankRows(data, { A: 'Aland', B: 'Bland', C: 'Cland', D: 'Dland' }, 2024);
  assert.deepEqual(rows.map((r) => [r.rank, r.name]), [[1, 'Bland'], [2, 'Aland'], [2, 'Cland']]);
});

test('fullValue keeps counts exact and small numbers readable', () => {
  assert.equal(fullValue(83491249), '83,491,249');
  assert.equal(fullValue(2.123456), '2.123');
  assert.equal(fullValue(0.0004567), '0.0004567');
});
