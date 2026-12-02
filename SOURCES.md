# Phase 1 Sources: Verified

Checked live on 2026-11-28 by calling each endpoint once. "Verified" means the endpoint responded and returned the shape shown. Licenses are as each source states them and were not re-read in full.

## Summary

| Source | Status | Size | Country code | Key needed |
|---|---|---|---|---|
| World Bank Indicators API | Works | 29,544 indicators in 71 sources (1,498 in WDI) | ISO3 | No |
| Our World in Data | Works | 12,691 chart URLs in sitemap | ISO3 (`OWID_*` for regions) | No |
| UN SDG API | Works | 713 series, 251 indicators | M49 number | No |
| UNdata SDMX | Works, low value | 15 dataflows, mostly copies of WDI/SDG | Mixed | No |
| USGS earthquakes | Works, browser-safe | 352 quakes ≥2.5 in the past week | Lat/lon | No |
| Natural Earth 1:50m | Works | 242 shapes | ISO3, with fixes below | No |
| FAOSTAT bulk | Works | 69 datasets as zipped CSV | FAO code + M49 | No (the REST API needs auth, the bulk files do not) |
| NASA FIRMS fires | Needs key | — | Lat/lon | Free MAP_KEY |
| ACLED conflict | Needs key | — | — | Registration (HTTP 403 without one) |

## World Bank

- Catalog: `GET https://api.worldbank.org/v2/indicator?format=json&per_page=20000` → **29,544** indicators. The "29,000+" figure is correct, but it covers 71 databases, many archived or regional (LAC Equity Lab, Subnational, PEFA). The core World Development Indicators (source 2) has **1,498**. Plan: start with WDI plus a few global sources (Gender, Health/Nutrition/Population, Education, Governance), then apply the coverage filter.
- Data: `GET /v2/country/all/indicator/SP.POP.TOTL?format=json&per_page=20000` → 17,556 rows, 3.5 MB, 0.3 s, one page. Fields: `countryiso3code`, `date` (string), `value` (number or null).
- Must handle: rows with an **empty `countryiso3code`** and **79 aggregate codes** (AFE, ARB, WLD…). Take the 217 real countries from `/v2/country?format=json&per_page=400` where `region.value != "Aggregates"`.
- Check value: Germany population 2023 = **83,287,273** (the plan's "about 84 million" test value was wrong and is fixed in PLAN.md).
- Homicide `VC.IHR.PSRC.P5`: works, 266 rows for 2021, including aggregates.
- License: CC BY 4.0 for most WDI data (per World Bank terms; not re-checked per indicator).

## Our World in Data

- Data: `GET https://ourworldindata.org/grapher/{slug}.csv?v=1&csvType=full&useColumnShortNames=true` → columns `entity, code, year, <value column>`.
- Metadata: `GET https://ourworldindata.org/grapher/{slug}.metadata.json` → title, unit, description, citation, `lastUpdated`, `nextUpdate`.
- Catalog: the sitemap (`/sitemap.xml`) lists 12,691 `/grapher/` URLs. The search API (`/api/search?q=…`) works for finding slugs.
- Must handle: rows with `OWID_*` codes are regions, so drop them. Some charts have several value columns. Slugs can change: `deaths-in-armed-conflicts-based-on-where-they-occurred` returned 404, so resolve slugs through search or the sitemap, never a hard-coded guess.
- Checked: `coffee-bean-production` (FAO, 1961–2024, tonnes) and `homicide-rate-unodc` (rate per 100,000).
- License: the metadata `license` field was empty for the coffee chart. OWID states CC BY for its charts, but data from third parties keeps the original license, so record the citation per chart.

## UN SDG API

- Base: `https://unstats.un.org/sdgs/UNSDGAPIV5`
- `GET /v1/sdg/Series/List?allreleases=false` → 713 series. `GET /v1/sdg/Indicator/List` → 251 indicators.
- Data: `GET /v1/sdg/Series/Data?seriesCode=VC_IHR_PSRC&pageSize=…` → paged (10,291 rows for homicide).
- Must handle: countries use **M49 numbers** (`geoAreaCode: "4"` = Afghanistan), so an M49 → ISO3 table is needed. `value` is a **string**. Series have **dimensions** (Sex, Age, Reporting Type), so keep only totals (`Sex = BOTHSEX`, etc.) or the globe gets several values per country.
- Overlap: many series repeat World Bank and OWID data. Load SDG series only where the World Bank has no match.

## UNdata

- `GET https://data.un.org/ws/rest/dataflow/` → 15 SDMX dataflows: WDI copy, SDG copy, MDGs, UIS (education), energy statistics, energy balance, UNFCCC greenhouse gases, national accounts.
- **Recommendation: move to Phase 2.** Only the energy and greenhouse gas flows are not already covered.

## USGS earthquakes

- `GET https://earthquake.usgs.gov/earthquakes/feed/v1.0/summary/{2.5|4.5|significant|all}_{hour|day|week|month}.geojson`
- Headers: `Access-Control-Allow-Origin: *` and `Cache-Control: max-age=60`, so the browser can fetch it directly as planned.
- Feature: `properties.mag`, `properties.place`, `properties.time`, `geometry.coordinates = [lon, lat, depth_km]`.

## Natural Earth country shapes

- Use **1:50m**, not 1:110m. 1:110m has 177 shapes and is missing 48 World Bank countries (small islands and microstates). 1:50m has 242 and is missing only Channel Islands and Gibraltar.
- File: `https://raw.githubusercontent.com/nvkelso/natural-earth-vector/master/geojson/ne_50m_admin_0_countries.geojson` (3.1 MB raw, so simplify or gzip for the web).
- Code rule: use `ISO_A3_EH`, falling back to `ADM0_A3`. **`ISO_A3` is `-99` for France and Norway**, so joining on it would turn both gray.
- Fix-up table: Natural Earth `KOS` → World Bank `XKX` (Kosovo). `TWN` (Taiwan) is absent from the World Bank but present in OWID. `CYN` (N. Cyprus), `SOL` (Somaliland), `ESH`, `ATA`, `ATF`, `FLK` have no World Bank data and show as "No data".
- License: public domain.

## Coffee consumption: resolved

- **FAOSTAT Food Balances (FBS)**, item "Coffee and products", element "Food supply quantity (kg/capita/yr)".
- File: `https://bulks-faostat.fao.org/production/FoodBalanceSheets_E_All_Data_(Normalized).zip` (63 MB zip, updated 2026-11-23).
- Coverage: **183 countries, 2010–2024**, 3,190 rows.
- Caveat for the legend: this is supply available per person (production + imports − exports − stocks), not measured drinking. Trade hubs come out high: Hong Kong 45 kg, Luxembourg 17 kg. Label it "Coffee supply per person (FAO)".
- Codes: FAO area code and M49, so the same M49 → ISO3 table as the SDG API.
- License: FAOSTAT data is CC BY 4.0 (per FAO terms, not re-checked).
- The FAOSTAT REST API answered `401 Missing Authorization Header`. Use the bulk files.

## Danger layers

- **Homicide rate:** verified in World Bank (`VC.IHR.PSRC.P5`), OWID (`homicide-rate-unodc`) and UN SDG (`VC_IHR_PSRC`). Use the World Bank copy, which already uses ISO3.
- **NASA FIRMS fires:** the API answers `Invalid MAP_KEY` without a key. A free key is needed. Phase 2.
- **ACLED conflict:** HTTP 403 without registration. Terms not read. Decide before Phase 2.
- **Conflict deaths without ACLED:** OWID has charts based on UCDP data. Find the right slug through search.

## Shared work this creates

1. **M49 → ISO3 table**, needed by both UN SDG and FAOSTAT. Use the UN M49 list (it includes ISO3), or FAOSTAT's country definitions.
2. **One country list** (World Bank's 217 non-aggregate countries + Taiwan), with the Natural Earth fix-ups above.

## Step 3 findings (2026-11-28)

- **World Bank:** the per-indicator API would mean about 5 GB of JSON for all of WDI, so the pipeline uses the bulk file `https://databank.worldbank.org/data/download/WDI_CSV.zip` (282 MB, about 2.5 minutes). After the coverage filter (50+ countries since 2016) and leaving out the 6 SIPRI-licensed series: **1,388 indicators**.
- **OWID:** 2 of the first picks (IHME suicide and air pollution charts) return `403 non-redistributable data`. They were replaced with the WHO suicide chart (`death-rate-from-suicides-gho`). **21 charts** loaded.
- **UN SDG:** responses over about 30,000 rows fail with HTTP 500 or a cut-off body, so the connector pages in blocks of 20,000. A full run takes about an hour. **522 series** loaded. 191 were skipped because they have no clear total per country and year (for example, split by product with no total), or several units.
- **FAOSTAT coffee:** 181 countries in 2024.
- **Total:** 1,932 indicators, 8.4 million values. Exported catalog: 1.4 MB (153 KB gzipped). Indicator files: 130 MB in total, the largest 383 KB (79 KB gzipped).
- **Units:** 21 indicators have no unit, because their name has none in brackets or the bracket says "estimate".

## Step 7 findings (2026-11-28)

**Spot-checks.** 11 values, compared with the live source APIs (FAOSTAT with its raw bulk file, because its API needs a login). All match.

| Indicator | Country, year | Our value | Source |
|---|---|---|---|
| WB population | Germany 2025 | 83,491,249 | WB API |
| WB GDP per person (current US$) | Japan 2025 | 35,951.04 | WB API |
| WB life expectancy | Brazil 2024 | 76.023 | WB API |
| WB homicides per 100k | Brazil 2023 | 19.275 | WB API |
| WB unemployment (%) | Germany 2025 | 3.711 | WB API |
| OWID life satisfaction | Finland 2025 | 7.764 | OWID CSV |
| OWID corruption index | Denmark 2024 | 90 | OWID CSV |
| OWID coffee beans (t) | Brazil 2024 | 3,387,724 | OWID CSV |
| SDG maternal mortality | India 2023 | 80.48 | SDG API |
| SDG internet users (%) | Korea 2024 | 97.9 (both sexes) | SDG API |
| FAOSTAT coffee (kg/person) | Germany 2024 | 6.71 | FAOSTAT bulk file |

**Fixed during the check:**
- Exported counts were rounded to 6 digits (Germany showed 83,491,200). Whole numbers now stay exact, which also made the files 3 MB smaller.
- 23 World Bank indicators, population among them, showed the unit "Unit". That filler is now dropped, and the override wins.
- The earthquake dropdowns showed while turned off: `display: flex` beat the `hidden` attribute.
- Picking a result with the keyboard sent focus back to the page body. Focus now stays on the picked result.
- The legend now has a name for screen readers, and its color bar is hidden from them.

**Load size (gzipped):** code 586 KB, country shapes 551 KB, catalog 148 KB, largest indicator 81 KB (median 13 KB). First view is about 1.4 MB, within the plan's limits. Timing on GitHub Pages is not measured yet.

**Since fixed:** countries can be picked by keyboard ("Find a country" box), and screen readers get a text summary of the map (what it shows, how many countries, top and bottom three), updated with each statistic and year.

## UN SDG failures from GitHub (2026-12-02)

Full refreshes on GitHub lost about 220 series each time to "Connection timed out", while the same load worked from a home connection. The inference (not proven) is that the API's load balancer drops bursts of new connections from GitHub. Two changes:

- Each worker keeps one connection open (`net.get_json_reusing`) and gives up on an unanswered one after 30 s.
- A series already fetched at the current release (`Series/List` gives it, e.g. `2026.Q3.G.01`) is skipped. The `fetched` table records this; a failed or cut-off fetch is tried again next run. Bump `PARSER` in `unsdg.py` after changing how series are read.
