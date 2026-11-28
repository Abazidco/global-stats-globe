import { locale, t } from './i18n.js';

const FEED = 'https://earthquake.usgs.gov/earthquakes/feed/v1.0/summary';
export const WINDOWS = { hour: 'Past hour', day: 'Past day', week: 'Past week' };
export const MAGNITUDES = { all: 'All', '1.0': '1+', '2.5': '2.5+', '4.5': '4.5+', significant: 'Significant' };
const REFRESH_MS = 5 * 60 * 1000; // USGS updates the feeds every minute and lets clients cache for 60 s

/** USGS feed URL. Only known names are allowed, since they come from the page URL. */
export function feedUrl(mag, win) {
  if (!Object.hasOwn(MAGNITUDES, mag) || !Object.hasOwn(WINDOWS, win)) throw new Error(`Unknown earthquake feed: ${mag} ${win}`);
  return `${FEED}/${mag}_${win}.geojson`;
}

/** USGS GeoJSON -> globe points, strongest last so they draw on top. */
export function toPoints(geojson) {
  return geojson.features
    .filter((f) => f.properties.mag != null && f.geometry?.coordinates)
    .map((f) => {
      const [lng, lat, depth] = f.geometry.coordinates;
      const p = f.properties;
      return { lat, lng, depth, mag: p.mag, place: p.place || t('unknownPlace'), time: p.time, url: p.url };
    })
    .sort((a, b) => a.mag - b.mag);
}

export function quakeColor(mag) {
  if (mag >= 6) return '#ff4d6d';
  if (mag >= 4) return '#ffd166';
  return '#e8f1ff';
}

export function timeAgo(time, now = Date.now()) {
  const ago = new Intl.RelativeTimeFormat(locale(), { numeric: 'auto' });
  const min = Math.round((time - now) / 60000);
  if (Math.abs(min) < 60) return ago.format(min, 'minute');
  if (Math.abs(min) < 60 * 48) return ago.format(Math.round(min / 60), 'hour');
  return ago.format(Math.round(min / 1440), 'day');
}

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

/**
 * Earthquake controls and globe layer. settings = { on, mag, win }; onChange(settings) saves them (URL).
 */
export function initQuakes(globe, settings, onChange) {
  const $ = (id) => document.getElementById(id);
  const fill = (select, options, value) => {
    select.replaceChildren(...Object.entries(options).map(([k, label]) => new Option(label, k, false, k === value)));
  };
  const labels = (options, prefix) => Object.fromEntries(Object.keys(options).map((k) => [k, t(`${prefix}.${k}`)]));
  fill($('eq-win'), labels(WINDOWS, 'win'), settings.win);
  fill($('eq-mag'), labels(MAGNITUDES, 'mag'), settings.mag);
  $('eq-on').checked = settings.on;

  globe
    .pointLat('lat')
    .pointLng('lng')
    .pointAltitude((d) => Math.max(0.005, d.mag * 0.012))
    .pointRadius((d) => 0.12 + Math.max(0, d.mag) * 0.08)
    .pointColor((d) => quakeColor(d.mag))
    .pointResolution(8)
    .pointsMerge(false)
    .pointLabel((d) => `<div class="tip"><b>M ${d.mag.toFixed(1)}</b><span lang="en">${esc(d.place)}</span><br>` // USGS writes places in English
      + `<span class="m">${esc(t('eqTip', { ago: timeAgo(d.time), km: Math.round(d.depth) }))}</span></div>`)
    .onPointClick((d) => d.url && window.open(d.url, '_blank', 'noopener'));

  let timer = null;
  let request = 0;
  async function load() {
    const mine = ++request;
    $('eq-status').textContent = t('loading');
    try {
      const res = await fetch(feedUrl(settings.mag, settings.win));
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const points = toPoints(await res.json());
      if (mine !== request || !settings.on) return;
      globe.pointsData(points);
      $('eq-status').textContent = t('eqCount', { n: points.length.toLocaleString(locale()),
        time: new Date().toLocaleTimeString(locale(), { hour: '2-digit', minute: '2-digit' }) });
    } catch (e) {
      if (mine === request) $('eq-status').textContent = t('eqError', { msg: e.message });
    }
  }

  function apply() {
    clearInterval(timer);
    $('eq-options').hidden = !settings.on;
    if (settings.on) {
      load();
      timer = setInterval(load, REFRESH_MS);
    } else {
      request++; // drop any response still on its way
      globe.pointsData([]);
      $('eq-status').textContent = '';
    }
    onChange(settings);
  }

  $('eq-on').addEventListener('change', (e) => { settings.on = e.target.checked; apply(); });
  $('eq-win').addEventListener('change', (e) => { settings.win = e.target.value; apply(); });
  $('eq-mag').addEventListener('change', (e) => { settings.mag = e.target.value; apply(); });
  apply();
}
