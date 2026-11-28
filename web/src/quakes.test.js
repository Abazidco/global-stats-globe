import assert from 'node:assert/strict';
import test from 'node:test';
import { feedUrl, quakeColor, timeAgo, toPoints } from './quakes.js';

test('feedUrl builds USGS URLs and refuses unknown names', () => {
  assert.equal(feedUrl('2.5', 'day'), 'https://earthquake.usgs.gov/earthquakes/feed/v1.0/summary/2.5_day.geojson');
  assert.throws(() => feedUrl('9', 'day'));
  assert.throws(() => feedUrl('all', '../x'));
  assert.throws(() => feedUrl('toString', 'day')); // inherited names are not feeds
});

test('toPoints keeps quakes with a magnitude, strongest last', () => {
  const f = (mag, lng, lat) => ({ properties: { mag, place: 'P', time: 0, url: 'u' }, geometry: { coordinates: [lng, lat, 10] } });
  const pts = toPoints({ features: [f(5, 1, 2), f(null, 0, 0), f(2, 3, 4)] });
  assert.deepEqual(pts.map((p) => [p.mag, p.lat, p.lng]), [[2, 4, 3], [5, 2, 1]]);
});

test('quakeColor and timeAgo', () => {
  assert.notEqual(quakeColor(2), quakeColor(6.5));
  assert.equal(timeAgo(0, 5 * 60000), '5 minutes ago');
  assert.equal(timeAgo(0, 3 * 3600000), '3 hours ago');
});
