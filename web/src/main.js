import Globe from 'globe.gl';
import { countryCenter, describeMap, fitAltitude } from './view.js';
import { hidePanel, showPanel } from './panel.js';
import { MAGNITUDES, WINDOWS, initQuakes } from './quakes.js';
import { latestGoodYear, makeScale } from './scale.js';
import { initSearch } from './search.js';
import { LANGS, RTL, getLang, locale, pickLang, setLang, t } from './i18n.js';

const DEFAULT = 'wb:SP.POP.TOTL';
const NO_DATA = 'rgba(120, 130, 150, 0.35)';
setLang(pickLang(new URLSearchParams(location.search).get('lang'), navigator.languages || []));
const fmt = new Intl.NumberFormat(locale(), { notation: 'compact', maximumSignificantDigits: 3 });
const $ = (id) => document.getElementById(id);
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

const state = { meta: null, data: {}, year: null, s: null, country: null, names: {} };
const files = new Map(); // indicator id -> loaded data, so going back to one is instant
let request = 0; // ignores a slow response when a newer pick has been made

async function getJSON(url) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(t('couldNotLoad', { url, status: res.status }));
  return res.json();
}

/** Fixed page text, direction and the language picker. Picking a language reloads the page with ?lang=. */
function applyLanguage() {
  const lang = getLang();
  document.documentElement.lang = lang;
  document.documentElement.dir = RTL.has(lang) ? 'rtl' : 'ltr';
  for (const el of document.querySelectorAll('[data-i18n]')) el.textContent = t(el.dataset.i18n);
  for (const el of document.querySelectorAll('[data-i18n-placeholder]')) el.placeholder = t(el.dataset.i18nPlaceholder);
  for (const el of document.querySelectorAll('[data-i18n-aria-label]')) el.setAttribute('aria-label', t(el.dataset.i18nAriaLabel));
  $('lang').replaceChildren(...Object.entries(LANGS).map(([code, label]) => {
    const o = new Option(label, code, false, code === lang);
    o.lang = code; // each name is read in its own language
    return o;
  }));
  $('lang').addEventListener('change', (e) => {
    const url = new URL(location);
    url.searchParams.set('lang', e.target.value);
    location.assign(url);
  });
}

/** Marks text that stayed in English (no official translation), for screen readers and with a small EN tag. */
function markEnglish(el, english) {
  el.classList.toggle('en', english);
  if (english) {
    el.lang = 'en';
    el.title = t('englishOnly');
  } else {
    el.removeAttribute('lang');
    el.removeAttribute('title');
  }
}

/** Puts the chosen language's names into the catalog and shapes, keeping the English ones for search. */
async function localize(catalog, shapes) {
  const lang = getLang();
  let tr = {};
  if (lang !== 'en') {
    try {
      tr = (await getJSON(`data/i18n/${lang}.json`)).indicators;
    } catch { /* names stay English */ }
  }
  for (const m of catalog.indicators) {
    const x = tr[m.id];
    m.name_en = m.name;
    m.englishName = lang !== 'en' && !x;
    m.englishDescription = lang !== 'en' && !x?.description && Boolean(m.description);
    if (!x) continue;
    m.name = x.name;
    if (x.unit) m.unit = x.unit;
    if (x.description) m.description = x.description;
  }
  // the list without a search runs by topic, translated names before English ones, then by name
  catalog.indicators.sort((a, b) => a.topic.localeCompare(b.topic) || a.englishName - b.englishName
    || a.name.localeCompare(b.name, locale()));
  const names = { ...catalog.countries };
  const seen = new Set();
  for (const f of shapes.features) {
    const p = f.properties;
    p.name_en = p.name;
    p.name = p[`name_${lang}`] || p.name;
    if (!seen.has(p.iso3)) names[p.iso3] = p.name; // a country's first shape is its main one (Australia has 3)
    seen.add(p.iso3);
  }
  return names;
}

function showError(message) {
  $('error').textContent = message;
  $('error').hidden = !message;
}

const valueOf = (f) => state.data[f.properties.iso3]?.[state.year];

function tooltip(f) {
  const v = valueOf(f);
  const value = v == null
    ? `<span class="m">${esc(t('noData'))}</span>`
    : `<span class="v">${esc(fmt.format(v))}</span> <span class="m">${esc(state.meta.unit)}</span>`;
  return `<div class="tip"><b>${esc(f.properties.name)}</b>${value}<br><span class="m">${state.year}</span></div>`;
}

function showLegend() {
  const { meta, s } = state;
  const stops = Array.from({ length: 11 }, (_, i) => s.color(i / 10)).join(', ');
  $('bar').style.background = `linear-gradient(to right, ${stops})`;
  $('lo').textContent = (s.clippedLo ? '≤ ' : '') + fmt.format(s.lo);
  $('hi').textContent = (s.clippedHi ? '≥ ' : '') + fmt.format(s.hi);
  $('unit').textContent = [meta.unit, s.log ? t('logScale') : ''].filter(Boolean).join(' · ');
  $('source').textContent = meta.source;
  $('source').href = meta.source_url;
  $('license').textContent = meta.license;
  $('legend').hidden = false;
}

function render(globe, shapes) {
  const { meta, year } = state;
  const shown = new Set(shapes.features.filter((f) => valueOf(f) != null).map((f) => f.properties.iso3)); // Australia has 3 shapes
  $('year-label').textContent = t('yearLabel', { year, n: shown.size });
  $('year').value = year;
  $('globe-desc').textContent = describeMap({ name: meta.name, unit: meta.unit, year, data: state.data, names: state.names, fmt });
  globe.polygonCapColor((f) => (valueOf(f) == null ? NO_DATA : state.s.scale(valueOf(f))));
  if (state.country) showPanel({ ...state.country, meta, data: state.data, year, fmt, color: state.s.scale });
  const url = new URL(location);
  url.searchParams.set('i', meta.id);
  url.searchParams.set('y', year);
  history.replaceState(null, '', url);
}

async function selectIndicator(globe, shapes, catalog, search, id, year) {
  if (Object.hasOwn(catalog.replaced ?? {}, id)) id = catalog.replaced[id]; // an old link to a dropped duplicate
  const meta = catalog.indicators.find((m) => m.id === id);
  if (!meta) throw new Error(t('unknownIndicator', { id }));
  const mine = ++request;
  $('name').textContent = meta.name;
  markEnglish($('name'), meta.englishName);
  $('topic').textContent = t(`topic.${meta.topic}`);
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
  $('about').textContent = meta.description || t('noDescription');
  markEnglish($('about'), meta.englishDescription);
  $('about-also').textContent = meta.also?.length ? t('alsoPublished', { sources: meta.also.join(t('and')) }) : '';
  $('about-link').href = meta.source_url;
  showLegend();
  search.setCurrent(id);
  render(globe, shapes);
}

async function main() {
  applyLanguage();
  // phones stack the legend above the title card, which grows with long or two-line names
  new ResizeObserver(([e]) => document.documentElement.style.setProperty('--title-h', `${e.target.offsetHeight}px`))
    .observe(document.querySelector('.title'));
  const [catalog, shapes] = await Promise.all([getJSON('data/catalog.json'), getJSON('countries.geojson')]);
  state.names = await localize(catalog, shapes);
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
  const search = initSearch({ indicators: catalog.indicators, onPick: (id) => pick(id) });

  function openCountry({ iso3, name }) {
    state.country = { iso3, name };
    showPanel({ ...state.country, meta: state.meta, data: state.data, year: state.year, fmt, color: state.s.scale });
  }

  // keyboard and screen-reader way to pick a country, since the globe itself only takes a pointer
  // names are unique per language; English names also work, whatever the page language
  const byName = new Map(shapes.features.flatMap((f) => [[f.properties.name_en.toLowerCase(), f], [f.properties.name.toLowerCase(), f]]));
  $('country-list').replaceChildren(...shapes.features.map((f) => new Option(f.properties.name))
    .sort((a, b) => a.value.localeCompare(b.value, locale())));
  $('country').addEventListener('change', (e) => {
    const text = e.target.value.trim().toLowerCase();
    const starts = new Set([...byName.keys()].filter((k) => k.startsWith(text)).map((k) => byName.get(k)));
    const f = byName.get(text) || (text && starts.size === 1 ? [...starts][0] : null);
    e.target.setAttribute('aria-invalid', String(Boolean(text) && !f));
    if (!f) return;
    e.target.value = f.properties.name;
    controls.autoRotate = false;
    globe.pointOfView({ ...countryCenter(f.geometry), altitude: globe.pointOfView().altitude }, 800);
    openCountry(f.properties);
  });

  $('year').addEventListener('input', (e) => { state.year = Number(e.target.value); render(globe, shapes); });
  const close = () => { state.country = null; hidePanel(); };
  $('p-close').addEventListener('click', close);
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
