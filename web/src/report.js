import { describeMap } from './view.js';

const W = 2000; // map image width in pixels, sharp enough for A4
const TOP = 84; // the map is cropped to 84°N–58°S: Antarctica and the Arctic Ocean have no data
const BOTTOM = -58;
const NO_DATA = '#d9dde3';
const BORDER = '#ffffff';

/** Equirectangular position of [lng, lat] on a w×h image of the cropped world. */
export function project([lng, lat], w, h) {
  return [((lng + 180) / 360) * w, ((TOP - lat) / (TOP - BOTTOM)) * h];
}

/** Countries with a value in year, highest first, as {rank, iso3, name, value}. Equal values share a rank. */
export function rankRows(data, names, year) {
  const rows = Object.entries(data)
    .filter(([iso3, d]) => d[year] != null && names[iso3])
    .map(([iso3, d]) => ({ iso3, name: names[iso3], value: d[year] }))
    .sort((a, b) => b.value - a.value || a.name.localeCompare(b.name));
  rows.forEach((r, i) => { r.rank = i && r.value === rows[i - 1].value ? rows[i - 1].rank : i + 1; });
  return rows;
}

/** Full value for the table: whole numbers with separators, small ones with 4 significant digits. */
const big = new Intl.NumberFormat('en', { maximumFractionDigits: 0 });
const small = new Intl.NumberFormat('en', { maximumSignificantDigits: 4 });
export const fullValue = (v) => (Math.abs(v) >= 1000 ? big : small).format(v);

/** Flat world map of one year, colored like the globe. Returns a PNG data URL. */
function drawMap(shapes, colorOf) {
  const h = Math.round((W * (TOP - BOTTOM)) / 360);
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = h;
  const g = canvas.getContext('2d');
  g.fillStyle = '#ffffff';
  g.fillRect(0, 0, W, h);
  g.lineWidth = 0.7;
  g.lineJoin = 'round';
  g.strokeStyle = BORDER;
  for (const f of shapes.features) {
    const polygons = f.geometry.type === 'Polygon' ? [f.geometry.coordinates] : f.geometry.coordinates;
    g.beginPath();
    for (const polygon of polygons) {
      for (const ring of polygon) {
        ring.forEach((p, i) => {
          const [x, y] = project(p, W, h);
          if (i) g.lineTo(x, y);
          else g.moveTo(x, y);
        });
        g.closePath();
      }
    }
    g.fillStyle = colorOf(f) ?? NO_DATA;
    g.fill('evenodd'); // holes stay open, such as Lesotho inside South Africa
    g.stroke();
  }
  return canvas.toDataURL('image/png');
}

function el(tag, props = {}, ...children) {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...children);
  return node;
}

/**
 * Fills #report with a print-ready page for one year and waits until its map image is ready.
 * legend = { stops, lo, hi, note } as the screen legend shows them; link = URL that reopens this view.
 */
export async function buildReport({ meta, data, year, names, shapes, scale, legend, fmt, link }) {
  const valueOf = (f) => data[f.properties.iso3]?.[year];
  const src = drawMap(shapes, (f) => (valueOf(f) == null ? null : scale(valueOf(f))));
  const rows = rankRows(data, names, year);
  const unit = meta.unit ? ` (${meta.unit})` : '';
  const summary = describeMap({ name: meta.name, unit: meta.unit, year, data, names, fmt, hint: false });

  const map = el('img', { src, alt: summary });
  const table = el('table', {},
    el('thead', {}, el('tr', {}, el('th', { textContent: 'Rank' }), el('th', { textContent: 'Country' }),
      el('th', { textContent: `Value${unit}` }))),
    el('tbody', {}, ...rows.map((r) => el('tr', {},
      el('td', { textContent: r.rank }), el('td', { textContent: r.name }), el('td', { textContent: fullValue(r.value) })))));
  const exported = new Date().toLocaleDateString('en', { year: 'numeric', month: 'long', day: 'numeric' });

  document.getElementById('report').replaceChildren(
    el('p', { className: 'r-eyebrow', textContent: meta.topic }),
    el('h1', { textContent: meta.name }),
    el('p', { className: 'r-year', textContent: `${year} · ${rows.length} countries with data` }),
    map,
    el('div', { className: 'r-legend' },
      el('div', { className: 'r-bar', style: `background: linear-gradient(to right, ${legend.stops})` }),
      el('div', { className: 'r-ends' }, el('span', { textContent: legend.lo }), el('span', { textContent: legend.hi })),
      el('p', { textContent: legend.note }),
      el('p', {}, el('span', { className: 'r-swatch' }), 'No data')),
    el('p', { className: 'r-summary', textContent: summary }),
    table,
    el('h2', { textContent: 'About this data' }),
    el('p', { textContent: meta.description || 'No description from the source.' }),
    ...(meta.also?.length
      ? [el('p', { textContent: `The same numbers are also published by ${meta.also.join(' and ')}.` })] : []),
    el('p', { className: 'r-source' }, 'Source: ', el('a', { href: meta.source_url, textContent: meta.source }),
      ` · ${meta.license} · ${meta.source_url}`),
    el('p', { className: 'r-source' }, `Exported on ${exported} from `, el('a', { href: link, textContent: link })),
  );
  await map.decode(); // print only once the map is drawn into the page
}
