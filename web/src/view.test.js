import test from 'node:test';
import assert from 'node:assert/strict';
import { countryCenter, describeMap, fitAltitude } from './view.js';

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

test('describeMap names the top and bottom countries', () => {
  const fmt = new Intl.NumberFormat('en');
  const names = { A: 'Aland', B: 'Bland', C: 'Cland', D: 'Dland', E: 'Eland', F: 'Fland', G: 'Gland' };
  const data = Object.fromEntries(Object.keys(names).map((k, i) => [k, { 2024: i + 1 }]));
  data.X = { 2024: 99 }; // a code with no name (an aggregate) is left out
  assert.equal(describeMap({ name: 'Coffee', unit: 'kg', year: 2024, data, names, fmt }),
    'Map of Coffee (kg) in 2024. 7 countries have data. Highest: Gland 7, Fland 6, Eland 5. '
    + 'Lowest: Aland 1, Bland 2, Cland 3. Use Find a country for any one country.');
  assert.ok(describeMap({ name: 'GDP (current US$)', unit: 'current US$', year: 2024, data, names, fmt })
    .startsWith('Map of GDP (current US$) in 2024.')); // the unit is not repeated
  assert.equal(describeMap({ name: 'X', unit: '', year: 2024, data: { A: { 2024: 1 } }, names, fmt }),
    'Map of X in 2024. Only Aland 1 has data.');
  assert.equal(describeMap({ name: 'X', unit: '', year: 1990, data, names, fmt }),
    'Map of X in 1990. No country has data for this year.');
});
