/**
 * Camera altitude (in globe radii above the surface) that fits the whole globe on screen with a margin.
 * A tall phone screen is narrower than the vertical field of view, so the width decides there.
 */
export function fitAltitude(aspect, fovDeg, margin = 0.85) {
  const half = Math.atan(Math.min(aspect, 1) * Math.tan((fovDeg * Math.PI) / 360));
  return Math.max(2.5, 1 / (Math.sin(half) * margin) - 1); // 2.5 is globe.gl's own default
}

/** Point to face for a country: the bounding-box center of its biggest polygon (GeoJSON Polygon or MultiPolygon). */
export function countryCenter(geometry) {
  const polygons = geometry.type === 'Polygon' ? [geometry.coordinates] : geometry.coordinates;
  let best = null;
  for (const [ring] of polygons) {
    const lngs = ring.map((p) => p[0]);
    const lats = ring.map((p) => p[1]);
    const box = [Math.min(...lngs), Math.min(...lats), Math.max(...lngs), Math.max(...lats)];
    const area = (box[2] - box[0]) * (box[3] - box[1]);
    if (!best || area > best.area) best = { area, box };
  }
  const [w, s, e, n] = best.box;
  return { lat: (s + n) / 2, lng: (w + e) / 2 };
}

/** One-paragraph text version of the map for screen readers: what it shows, coverage, top and bottom three. */
export function describeMap({ name, unit, year, data, names, fmt, hint = true }) {
  const rows = Object.entries(data)
    .filter(([iso3, d]) => d[year] != null && names[iso3])
    .map(([iso3, d]) => [names[iso3], d[year]])
    .sort((a, b) => b[1] - a[1]);
  const head = `Map of ${unit && !name.includes(unit) ? `${name} (${unit})` : name} in ${year}.`; // names often carry it
  if (!rows.length) return `${head} No country has data for this year.`;
  const list = (part) => part.map(([n, v]) => `${n} ${fmt.format(v)}`).join(', ');
  const n = Math.min(3, Math.floor(rows.length / 2));
  if (!n) return `${head} Only ${list(rows)} has data.`;
  return `${head} ${rows.length} countries have data. Highest: ${list(rows.slice(0, n))}. `
    + `Lowest: ${list(rows.slice(-n).reverse())}.${hint ? ' Use Find a country for any one country.' : ''}`;
}
