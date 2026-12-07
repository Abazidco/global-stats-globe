import Globe from 'globe.gl';
import { countryCenter, describeMap, fitAltitude } from './view.js';
import { hidePanel, showPanel, showTop } from './panel.js';
import { MAGNITUDES, WINDOWS, initQuakes } from './quakes.js';
import { latestGoodYear, makeScale } from './scale.js';
import { initSearch } from './search.js';
import { buildReport, rankRows } from './report.js';

const DEFAULT = 'wb:SP.POP.TOTL';
const NO_DATA = 'rgba(120, 130, 150, 0.35)';
const fmt = new Intl.NumberFormat('en', { notation: 'compact', maximumSignificantDigits: 3 });
const $ = (id) => document.getElementById(id);
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

const state = { meta: null, data: {}, year: null, s: null, country: null, names: {} };
const files = new Map(); // indicator id -> loaded data, so going back to one is instant
let request = 0; // ignores a slow response when a newer pick has been made

async function getJSON(url) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Could not load ${url} (HTTP ${res.status})`);
  return res.json();
}

function showError(message) {
  $('error').textContent = message;
  $('error').hidden = !message;
}

const valueOf = (f) => state.data[f.properties.iso3]?.[state.year];

function tooltip(f) {
  const v = valueOf(f);
  const value = v == null
    ? '<span class="m">No data</span>'
    : `<span class="v">${esc(fmt.format(v))}</span> <span class="m">${esc(state.meta.unit)}</span>`;
  return `<div class="tip"><b>${esc(f.properties.name)}</b>${value}<br><span class="m">${state.year}</span></div>`;
}

const legendStops = (s) => Array.from({ length: 11 }, (_, i) => s.color(i / 10)).join(', ');

function showLegend() {
  const { meta, s } = state;
  $('bar').style.background = `linear-gradient(to right, ${legendStops(s)})`;
  $('lo').textContent = (s.clippedLo ? '≤ ' : '') + fmt.format(s.lo);
  $('hi').textContent = (s.clippedHi ? '≥ ' : '') + fmt.format(s.hi);
  $('unit').textContent = [meta.unit, s.log ? 'log scale' : ''].filter(Boolean).join(' · ');
  $('source').textContent = meta.source;
  $('source').href = meta.source_url;
  $('license').textContent = meta.license;
  $('legend').hidden = false;
}

function render(globe, shapes) {
  const { meta, year } = state;
  const shown = new Set(shapes.features.filter((f) => valueOf(f) != null).map((f) => f.properties.iso3)); // Australia has 3 shapes
  $('year-label').textContent = `${year} · ${shown.size} countries`;
  $('year').value = year;
  $('globe-desc').textContent = describeMap({ name: meta.name, unit: meta.unit, year, data: state.data, names: state.names, fmt });
  globe.polygonCapColor((f) => (valueOf(f) == null ? NO_DATA : state.s.scale(valueOf(f))));
  if (state.country) showPanel({ ...state.country, meta, data: state.data, year, fmt, color: state.s.scale });
  if (!$('top10').hidden) openTop(globe, shapes); // keep an open list in step with the year and statistic
  const url = new URL(location);
  url.searchParams.set('i', meta.id);
  url.searchParams.set('y', year);
  history.replaceState(null, '', url);
}

function setTop(open) {
  $('top10').hidden = !open;
  $('top-open').setAttribute('aria-expanded', String(open));
}

function openCountry({ iso3, name }) {
  setTop(false); // the country panel and the list share one spot
  state.country = { iso3, name };
  showPanel({ ...state.country, meta: state.meta, data: state.data, year: state.year, fmt, color: state.s.scale });
}

/** Turns the globe to a country shape and stops the spinning. */
function face(globe, f) {
  globe.controls().autoRotate = false;
  globe.pointOfView({ ...countryCenter(f.geometry), altitude: globe.pointOfView().altitude }, 800);
}

function openTop(globe, shapes) {
  showTop({
    rows: rankRows(state.data, state.names, state.year), meta: state.meta, year: state.year, fmt, color: state.s.scale,
    onPick: ({ iso3, name }) => {
      const f = shapes.features.find((x) => x.properties.iso3 === iso3); // two small territories have no shape
      if (f) face(globe, f);
      openCountry({ iso3, name });
      $('p-close').focus(); // the picked button is gone; keep keyboard users in the panel
    },
  });
}

async function selectIndicator(globe, shapes, catalog, search, id, year) {
  if (Object.hasOwn(catalog.replaced ?? {}, id)) id = catalog.replaced[id]; // an old link to a dropped duplicate
  const meta = catalog.indicators.find((m) => m.id === id);
  if (!meta) throw new Error(`Unknown indicator: ${id}`);
  const mine = ++request;
  $('name').textContent = meta.name;
  $('topic').textContent = meta.topic;
  if (!files.has(id)) files.set(id, (await getJSON(`data/ind/${meta.file}.json`)).data);
  if (mine !== request) return;

  const data = files.get(id);
  const all = Object.values(data).flatMap((d) => Object.values(d));
  const years = Object.values(data).flatMap((d) => Object.keys(d).map(Number));
  Object.assign(state, { meta, data, s: makeScale(all, meta.higher_is) });
  state.year = years.includes(Number(year)) ? Number(year) : latestGoodYear(data);

  $('year').min = meta.years[0];
  $('year').max = meta.years[1];
  $('year-row').hidden = meta.years[0] === meta.years[1];
  $('about').textContent = meta.description || 'No description from the source.';
  $('about-also').textContent = meta.also?.length
    ? `The same numbers are also published by ${meta.also.join(' and ')}; shown once here.` : '';
  $('about-link').href = meta.source_url;
  showLegend();
  search.setCurrent(id);
  render(globe, shapes);
}

async function main() {
  // phones stack the legend above the title card, which grows with long or two-line names
  new ResizeObserver(([e]) => document.documentElement.style.setProperty('--title-h', `${e.target.offsetHeight}px`))
    .observe(document.querySelector('.title'));
  const [catalog, shapes] = await Promise.all([getJSON('data/catalog.json'), getJSON('countries.geojson')]);
  state.names = catalog.countries;
  let hovered = null;

  const globe = new Globe($('globe'))
    .backgroundColor('#04060c')
    .showAtmosphere(true)
    .atmosphereColor('#4a7bd0')
    .atmosphereAltitude(0.18)
    .polygonsData(shapes.features)
    .polygonCapColor(() => NO_DATA)
    .polygonSideColor(() => 'rgba(0, 0, 0, 0.3)')
    .polygonStrokeColor(() => 'rgba(4, 6, 12, 0.9)')
    .polygonAltitude((f) => (f === hovered ? 0.03 : 0.008))
    .polygonLabel((f) => (state.meta ? tooltip(f) : ''))
    .onPolygonHover((f) => {
      hovered = f;
      globe.polygonAltitude(globe.polygonAltitude()); // re-run the accessor so the hovered country lifts
    })
    .onPolygonClick((f) => openCountry(f.properties))
    .polygonsTransitionDuration(200);

  globe.globeMaterial().color.set('#0b1626');
  const controls = globe.controls();
  controls.autoRotate = true;
  controls.autoRotateSpeed = 0.35;
  controls.addEventListener('start', () => { controls.autoRotate = false; });
  let fittedWidth = 0;
  const resize = () => {
    globe.width(innerWidth).height(innerHeight);
    // refit only when the width changes (rotation), not when a phone's address bar hides and resizes the height
    if (innerWidth !== fittedWidth) {
      fittedWidth = innerWidth;
      globe.pointOfView({ altitude: fitAltitude(innerWidth / innerHeight, globe.camera().fov) });
    }
  };
  addEventListener('resize', resize);
  resize();
  const pick = (id, year) => selectIndicator(globe, shapes, catalog, search, id, year)
    .then(() => showError(''))
    .catch((e) => showError(e.message));
  // on touch screens a pick closes the keyboard and the list, to show the map
  const putAway = () => { if (matchMedia('(pointer: coarse)').matches) document.activeElement.blur(); };
  const search = initSearch({ indicators: catalog.indicators, onPick: (id) => { putAway(); pick(id); } });

  // keyboard and screen-reader way to pick a country, since the globe itself only takes a pointer
  const byName = new Map(shapes.features.map((f) => [f.properties.name.toLowerCase(), f])); // names are unique
  $('country-list').replaceChildren(...[...byName.values()].map((f) => new Option(f.properties.name))
    .sort((a, b) => a.value.localeCompare(b.value)));
  $('country').addEventListener('change', (e) => {
    const text = e.target.value.trim().toLowerCase();
    const starts = [...byName.keys()].filter((k) => k.startsWith(text));
    const f = byName.get(text) || (text && starts.length === 1 ? byName.get(starts[0]) : null);
    e.target.setAttribute('aria-invalid', String(Boolean(text) && !f));
    if (!f) return;
    e.target.value = f.properties.name;
    face(globe, f);
    openCountry(f.properties);
    putAway();
  });

  $('year').addEventListener('input', (e) => { state.year = Number(e.target.value); render(globe, shapes); });
  const close = () => { state.country = null; hidePanel(); setTop(false); };
  $('p-close').addEventListener('click', close);
  $('top-close').addEventListener('click', () => { setTop(false); $('top-open').focus(); });
  $('top-open').addEventListener('click', () => {
    if (!state.meta) return; // still loading
    const open = $('top10').hidden;
    close();
    if (open) { setTop(true); openTop(globe, shapes); }
  });

  // PDF export: choose a year, then the browser's print window saves the report page as a PDF
  $('export-open').addEventListener('click', () => {
    const years = [...new Set(Object.values(state.data).flatMap((d) => Object.keys(d)))].map(Number).sort((a, b) => b - a);
    $('export-year').replaceChildren(...years.map((y) => new Option(y, y, false, y === state.year)));
    $('export').returnValue = ''; // Escape keeps the last value, so start from none
    $('export').showModal();
  });
  $('export').addEventListener('close', async () => {
    if ($('export').returnValue !== 'ok') return;
    const year = Number($('export-year').value);
    const link = new URL(location);
    link.searchParams.set('y', year);
    try {
      await buildReport({
        meta: state.meta, data: state.data, year, names: state.names, shapes, scale: state.s.scale, fmt, link: link.href,
        legend: { stops: legendStops(state.s), lo: $('lo').textContent, hi: $('hi').textContent, note: $('unit').textContent },
      });
    } catch (e) {
      showError(e.message);
      return;
    }
    const title = document.title;
    document.title = `${state.meta.name} – ${year}`; // the suggested PDF file name
    addEventListener('afterprint', () => { document.title = title; }, { once: true });
    print();
  });
  addEventListener('keydown', (e) => { if (e.key === 'Escape') close(); });

  const params = new URLSearchParams(location.search);
  const quakes = { on: params.get('eq') === '1', win: params.get('eqw') || 'day', mag: params.get('eqm') || '2.5' };
  if (!Object.hasOwn(WINDOWS, quakes.win)) quakes.win = 'day'; // ignore bad values from a hand-edited link
  if (!Object.hasOwn(MAGNITUDES, quakes.mag)) quakes.mag = '2.5';
  initQuakes(globe, quakes, (s) => {
    const url = new URL(location);
    for (const [k, v] of [['eq', '1'], ['eqw', s.win], ['eqm', s.mag]]) {
      if (s.on) url.searchParams.set(k, v);
      else url.searchParams.delete(k);
    }
    history.replaceState(null, '', url);
  });
  await pick(params.get('i') || DEFAULT, params.get('y'));
}

main().catch((e) => showError(e.message));
