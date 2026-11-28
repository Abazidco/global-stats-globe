import test from 'node:test';
import assert from 'node:assert/strict';
import { countryCenter, fitAltitude } from './view.js';

test('fitAltitude keeps the default on wide screens and backs off on tall ones', () => {
  assert.equal(fitAltitude(16 / 9, 50), 2.5);
  const phone = fitAltitude(375 / 812, 50);
  assert.ok(phone > 4 && phone < 5, String(phone));
  // the globe (radius 1) must fit inside the horizontal half-angle at that distance
  const half = Math.atan((375 / 812) * Math.tan((25 * Math.PI) / 180));
  assert.ok(1 / (1 + phone) < Math.sin(half));
});

test('countryCenter uses the biggest polygon', () => {
  const square = (x, y, size) => [[[x, y], [x + size, y], [x + size, y + size], [x, y + size], [x, y]]];
  assert.deepEqual(countryCenter({ type: 'Polygon', coordinates: square(0, 0, 2) }), { lat: 1, lng: 1 });
  // a small island far away must not pull the center off the mainland
  assert.deepEqual(countryCenter({ type: 'MultiPolygon', coordinates: [square(100, 50, 1), square(10, 20, 10)] }), { lat: 25, lng: 15 });
});
