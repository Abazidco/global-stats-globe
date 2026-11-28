import test from 'node:test';
import assert from 'node:assert/strict';
import { fitAltitude } from './view.js';

test('fitAltitude keeps the default on wide screens and backs off on tall ones', () => {
  assert.equal(fitAltitude(16 / 9, 50), 2.5);
  const phone = fitAltitude(375 / 812, 50);
  assert.ok(phone > 4 && phone < 5, String(phone));
  // the globe (radius 1) must fit inside the horizontal half-angle at that distance
  const half = Math.atan((375 / 812) * Math.tan((25 * Math.PI) / 180));
  assert.ok(1 / (1 + phone) < Math.sin(half));
});
