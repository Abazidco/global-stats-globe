# Global Statistics Globe: Build Plan

Date: 2026-11-28
Source: the conversation in `global-statistics-globe-conversation.md`

## 1. What we are building

An interactive 3D Earth in the browser. The user searches a catalog of thousands of world statistics (population, GDP, coffee production, homicide rate, and so on), picks one, and the countries color by value. Hovering a country shows its value, year, unit, and source. Live layers (earthquakes) draw as points on the globe.

## 2. Key design decision: no backend server

All statistics are country-by-year numbers that change at most daily. So there is no live API server:

1. **Python scripts** download from each source and write one common table.
2. **DuckDB** stores that table (one file, no server to run).
3. An **export script** writes static files: one small JSON per indicator, plus a catalog index.
4. The **website** is static (HTML + JS) and reads those files. It can be hosted free.
5. A **scheduled job** reruns steps 1–3 (for example nightly or weekly).

Why: there is no server to pay for, patch, or keep online. The page stays up even when a source API is down. Earthquakes are the one exception: the browser fetches the USGS feed directly, because it updates every minute and allows browser requests.

```
 Sources (World Bank, UN SDG, OWID, IMF, ...)
        │  Python connectors (one file per source)
        ▼
 DuckDB: observations(iso3, indicator_id, year, value)  + indicators catalog
        │  export.py
        ▼
 static/data/catalog.json         (all indicators: id, name, topic, source, unit)
 static/data/ind/<id>.json        (values by country and year for one indicator)
        │
        ▼
 Static web app (Vite + globe.gl)  ──►  browser also fetches USGS GeoJSON live
```

## 3. Tech stack

| Part | Choice | Why |
|---|---|---|
| Data scripts | Python 3.12, `requests`, `pandas` | Every source has CSV or JSON. |
| Storage | DuckDB (one file) | Fast analytics, no server, reads CSV/Parquet directly. |
| Globe | globe.gl (three.js) | Country polygons, points, labels, and hover built in. |
| Country shapes | Natural Earth 1:50m admin-0 countries (GeoJSON) | Public domain, has ISO3 codes. 1:110m misses 48 small countries (see SOURCES.md). |
| Color scales | d3-scale + d3-scale-chromatic | Quantile and log scales, readable palettes. |
| Search | Fuse.js over `catalog.json` | Fuzzy search in the browser, no search server. |
| Build | Vite, plain JavaScript (TypeScript optional) | Quick dev server, static output. |
| Hosting | Vercel, Netlify, or GitHub Pages | Free static hosting. |
| Refresh | GitHub Actions on a schedule | Reruns the scripts and redeploys. |

## 4. Data model

```sql
CREATE TABLE indicators (
  id          TEXT PRIMARY KEY,   -- e.g. 'wb:SP.POP.TOTL', 'owid:coffee-production'
  name        TEXT,               -- 'Population, total'
  topic       TEXT,               -- 'Population', 'Economy', 'Health', 'Food', 'Safety'
  source      TEXT,               -- 'World Bank'
  unit        TEXT,               -- 'people', 'USD', 'per 100,000'
  description TEXT,
  license     TEXT,               -- 'CC BY 4.0'
  source_url  TEXT,
  higher_is   TEXT                -- 'better' | 'worse' | 'neutral' (picks the palette)
);

CREATE TABLE observations (
  iso3         TEXT,              -- 'DEU'
  indicator_id TEXT,
  year         INTEGER,
  value        DOUBLE,
  PRIMARY KEY (iso3, indicator_id, year)
);
```

Rules:
- Countries are joined only by ISO3 code, never by name. Aggregates such as "World" and "Euro area" are dropped.
- Missing values are left missing. The globe shows "No data" in gray. Values are never guessed.
- Each indicator ID carries its source prefix, so two sources with the same topic never overwrite each other.

Per-indicator export file (`ind/wb_SP.POP.TOTL.json`):
```json
{ "id": "wb:SP.POP.TOTL", "years": [1960, 2023],
  "data": { "DEU": { "2022": 83797985, "2023": 84482267 }, "...": {} } }
```

## 5. Data sources by phase

Endpoints below are from memory and are checked in Step 0 before any code is written.

### Phase 1: Foundation
| Source | Access | Notes |
|---|---|---|
| World Bank Indicators API | `https://api.worldbank.org/v2/country/all/indicator/{ID}?format=json&per_page=20000` | List all indicators at `/v2/indicator?format=json`. Count to verify (a third-party listing says 29,000+). Many indicators are archived or regional, so filter to ones with recent country data. |
| Our World in Data | Chart CSVs: `https://ourworldindata.org/grapher/{slug}.csv` | Coffee production, homicide, conflict deaths, and much more. CC BY. |
| UN SDG Global Database | SDG API at unstats.un.org | Around 230 SDG indicators. Some have extra dimensions (sex, age), so take the "total" slice. |
| UNdata | SDMX/REST at data.un.org | Overlaps with the above. Add only what is missing. |

### Phase 2: Economics and hazards
IMF (World Economic Outlook, IFS, DOTS, BOP), OECD Data Explorer (SDMX), ECB and Eurostat (SDMX), FRED (needs a free API key, mostly US series), and the USGS earthquake GeoJSON feeds (live, in the browser).

### Phase 3: Sector agencies
WHO GHO (OData API), FAOSTAT (bulk downloads), UNESCO UIS, ILOSTAT, UNODC, UNHCR. Check each API before starting.

### Phase 4: National statistics offices
Largest countries first. Each one is its own connector. Only worth it for sub-national data (regions or states), which also needs sub-national shapes.

### Phase 5: Polish
Two-indicator comparison, year playback, CSV/PNG export, shareable URLs.

### Known gaps
- **Coffee consumption per person:** resolved in Step 0. FAOSTAT Food Balances bulk file, "Coffee and products" kg/capita/yr, 183 countries, 2010–2024. It is supply, not measured drinking (see SOURCES.md).
- **Danger layers:** homicide rate (World Bank `VC.IHR.PSRC.P5` and OWID) works in Phase 1. NASA FIRMS fires needs a free key and is point data. ACLED conflict needs registration and has license limits on redistribution, so read its terms before including it.

## 6. Web app features

### MVP (end of Phase 1)
- 3D globe with a dark space background, slow auto-rotate that stops on interaction.
- Search box with fuzzy search across the whole catalog, plus topic filters (Population, Economy, Health, Food, Environment, Safety).
- Choosing an indicator colors the countries. The legend shows the scale, unit, and source.
- Year slider (the indicator's available years). The default is the latest year with good coverage.
- Hover tooltip: country, value with unit, year. Click a country for a side panel with a small trend line over time.
- Earthquake toggle: points sized by magnitude, with time window (hour, day, week) and minimum magnitude.
- The URL keeps the state (`?i=wb:SP.POP.TOTL&y=2023`) so a link reopens the same view.
- "No data" countries are gray and say "No data" in the tooltip.
- Attribution in the legend for every indicator (needed by CC BY).

### Color rules
- Skewed data (population, GDP) uses a log or quantile scale. Otherwise one large country makes the rest look the same.
- `higher_is = worse` (homicide) uses a red palette, `better` uses blue/green, `neutral` uses a single-hue palette.
- Palettes must be readable for color-blind users. Never rely on red versus green alone.

### Later
Compare mode (two indicators, bivariate color or side-by-side), animated year playback, ranking table, mobile layout, CSV/PNG export.

## 7. Project layout

```
global-stats-globe/
  pipeline/
    connectors/worldbank.py
    connectors/owid.py
    connectors/unsdg.py
    countries.py          # ISO3 list and name→ISO3 fixes
    load.py               # runs connectors into stats.duckdb
    export.py             # writes web/public/data/
    tests/test_pipeline.py
  web/
    index.html
    src/main.js           # globe, layers, URL state
    src/search.js
    src/legend.js
    public/data/          # generated, not committed
    public/countries.geojson
  .github/workflows/refresh.yml
  PLAN.md
```

## 8. Build steps

**Step 0: Verify sources (half a day).** Call each Phase 1 endpoint once. Record the real indicator count, response shape, rate limits, and license. Settle the coffee consumption question. Output: a short `SOURCES.md`.

**Step 1: Pipeline skeleton.** `countries.py` with the ISO3 list from Natural Earth. DuckDB schema. World Bank connector for about 20 hand-picked indicators. Test: population of Germany 2023 is 83,287,273, no aggregate codes are present, and France and Norway have shapes matched.

**Step 2: Export plus the bare globe.** `export.py` writes the catalog and indicator files. Vite app shows the globe colored by population with a tooltip. This is the first visible result.

**Step 3: All of World Bank, plus OWID and UN SDG.** Pull the full World Bank WDI catalog from its bulk CSV, filtered to indicators with data for at least about 50 countries in the last 10 years. Add OWID (a chosen list of chart slugs) and the SDG API.

**Step 4: UI.** Search, topic filters, legend, year slider, country panel with trend line, URL state, "No data" handling.

**Step 5: Earthquakes.** Live USGS layer with filters.

**Step 6: Deploy and schedule.** Host the static site. Add a GitHub Action that reruns the pipeline weekly and redeploys. If a source fails, the job keeps the last good data and reports the error.

**Step 7: Check.** Spot-check 10 indicators against the source websites. Check load time (catalog under about 1 MB gzipped, each indicator file under about 200 KB). Keyboard and screen-reader basics for search and the legend.

Phases 2–5 then repeat the same pattern: one connector per source, added to the catalog, with no change to the web app.

## 9. Hard parts and how we handle them

| Problem | Handling |
|---|---|
| Different definitions and units | Store the unit and source per indicator. Never merge two sources into one indicator. |
| Country codes differ (Kosovo, Taiwan, former states) | One fix-up table in `countries.py`. Rows that cannot be matched are logged, not dropped silently. |
| Disputed borders | Natural Earth shapes, with a note in the About panel. |
| Catalog size (tens of thousands of indicators) | Coverage filter. Load the catalog once and each indicator only when chosen. |
| Source outages or format changes | Static files keep serving. The refresh job fails loudly and keeps old data. |
| Licenses | Record a license per indicator. Show attribution. Exclude anything whose terms forbid redistribution. |
| Big countries hiding small ones | Log or quantile scales. Small island states also appear in the search ranking table. |

## 10. Decisions still needed from you

1. **Hosting:** public website (Vercel/GitHub Pages, free) or local only?
2. **Coffee consumption:** use production as a stand-in, or load a static table by hand?
3. **Phase 1 size:** about 20 indicators first for a quick visible result, or the full World Bank catalog straight away?
4. **ACLED:** worth registering for conflict data, given its license limits?

## 11. Rough effort

| Part | Estimate |
|---|---|
| Step 0 verification | 0.5 day |
| Steps 1–2 (first globe on screen) | 1–2 days |
| Steps 3–4 (full Phase 1 catalog and UI) | 3–5 days |
| Steps 5–7 (earthquakes, deploy, checks) | 1–2 days |
| Each later source connector | 0.5–2 days, depending on its API |
