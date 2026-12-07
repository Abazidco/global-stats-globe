const SVG = 'http://www.w3.org/2000/svg';
const W = 280;
const H = 70;

function el(tag, attrs) {
  const node = document.createElementNS(SVG, tag);
  for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, v);
  return node;
}

/** Rank of iso3 among the countries with a value in year (1 = highest). */
export function rank(data, iso3, year) {
  const values = Object.entries(data).filter(([, d]) => d[year] != null);
  const mine = data[iso3]?.[year];
  if (mine == null) return null;
  return { rank: 1 + values.filter(([, d]) => d[year] > mine).length, of: values.length };
}

/** Small trend line of one country's values over the indicator's years, with the current year marked. */
function sparkline(byYear, years, year, color) {
  const pts = Object.entries(byYear).map(([y, v]) => [Number(y), v]).sort((a, b) => a[0] - b[0]);
  const svg = el('svg', { viewBox: `0 0 ${W} ${H}`, width: W, height: H, role: 'img' });
  if (pts.length < 2) return svg;
  const vs = pts.map((p) => p[1]);
  const lo = Math.min(...vs);
  const hi = Math.max(...vs);
  const x = (y) => 4 + ((y - years[0]) / Math.max(1, years[1] - years[0])) * (W - 8);
  const yy = (v) => H - 6 - ((v - lo) / (hi - lo || 1)) * (H - 12);
  svg.append(el('path', {
    d: pts.map(([y, v], i) => `${i ? 'L' : 'M'}${x(y).toFixed(1)},${yy(v).toFixed(1)}`).join(''),
    fill: 'none', stroke: 'currentColor', 'stroke-width': 1.5, opacity: 0.8,
  }));
  if (byYear[year] != null) {
    svg.append(el('circle', { cx: x(year), cy: yy(byYear[year]), r: 4, fill: color, stroke: '#04060c', 'stroke-width': 1.5 }));
  }
  return svg;
}

/** Fills the country panel. fmt formats numbers; color(v) is the map color. */
export function showPanel({ name, iso3, meta, data, year, fmt, color }) {
  const panel = document.getElementById('panel');
  const byYear = data[iso3] || {};
  const v = byYear[year];
  const r = rank(data, iso3, year);
  const set = (id, text) => { document.getElementById(id).textContent = text; };

  set('p-name', name);
  set('p-value', v == null ? 'No data' : `${fmt.format(v)} ${meta.unit}`.trim());
  set('p-rank', r ? `#${r.rank} highest of ${r.of} countries in ${year}` : `No value for ${year}`);
  const years = Object.keys(byYear).map(Number);
  set('p-span', years.length ? `${Math.min(...years)}–${Math.max(...years)}, ${years.length} years of data` : 'No data in any year');
  const spark = sparkline(byYear, meta.years, year, v == null ? 'transparent' : color(v));
  spark.setAttribute('aria-label', `${name}: ${meta.name} over time`);
  document.getElementById('p-spark').replaceChildren(spark);
  panel.hidden = false;
}

export function hidePanel() {
  document.getElementById('panel').hidden = true;
}

/** Fills the top-10 list. rows come from rankRows; onPick(row) runs when a country is chosen. */
export function showTop({ rows, meta, year, fmt, color, onPick }) {
  const set = (id, text) => { document.getElementById(id).textContent = text; };
  set('top-title', `Top 10 · ${year}`);
  set('top-unit', rows.length ? [meta.unit, 'highest first'].filter(Boolean).join(' · ') : 'No country has data for this year.');
  document.getElementById('top-list').replaceChildren(...rows.slice(0, 10).map((r) => {
    const button = document.createElement('button');
    button.type = 'button';
    const part = (className, text) => Object.assign(document.createElement('span'), { className, textContent: text });
    const swatch = part('swatch', '');
    swatch.style.background = color(r.value); // same color as on the globe
    button.append(part('t-rank', r.rank), swatch, part('t-name', r.name), part('t-value', fmt.format(r.value)));
    button.addEventListener('click', () => onPick(r));
    const li = document.createElement('li');
    li.append(button);
    return li;
  }));
  document.getElementById('top10').hidden = false;
}
