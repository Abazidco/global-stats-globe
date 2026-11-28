# Global Statistics Globe

An interactive 3D globe of about 1,850 world statistics (population, economy, health, coffee, safety and more) from public sources, plus live earthquakes.

In English, Arabic, French and Spanish: the page follows your browser's language, or pick one at the bottom of the sidebar. Country names and the interface are translated in full. Statistic names and descriptions come in the World Bank's own translations where it has them (most World Bank statistics), plus the 22 hand-picked Our World in Data and FAOSTAT names; the rest, mostly UN SDG series, have no official translation and show in English with an "EN" tag.

Pick a statistic in the search box. Countries color by value, hover for numbers, click a country for its trend over time, and drag the year slider. The link in the address bar reopens the same view.

## Data sources

| Source | What | License |
|---|---|---|
| [World Bank WDI](https://datacatalog.worldbank.org/search/dataset/0037712) | About 1,400 indicators | CC BY 4.0 |
| [UN SDG Global Database](https://unstats.un.org/sdgs/dataportal) | About 440 SDG series | UN terms of use (cite the source) |
| [Our World in Data](https://ourworldindata.org) | 21 hand-picked charts | CC BY 4.0. Third-party data keeps its own terms; each chart names its source. |
| [FAOSTAT](https://www.fao.org/faostat/en/#data/FBS) | Coffee supply per person | CC BY 4.0 |
| [USGS](https://earthquake.usgs.gov/earthquakes/feed/) | Live earthquakes | Public domain |
| [Natural Earth](https://www.naturalearthdata.com) | Country shapes | Public domain |

See [SOURCES.md](SOURCES.md) for details and known gaps, and [PLAN.md](PLAN.md) for the design.

## How it works

Python scripts download every source into one DuckDB file, then export static JSON files that the web page reads. A statistic that two sources publish with the same numbers is shown once, under the first of Our World in Data, World Bank, FAOSTAT and UN SDG; its About section names the other source. There is no server. A GitHub Action reruns everything weekly and redeploys to GitHub Pages. If a source fails, it keeps that source's previous data and the run is marked as failed.

## Run it locally

Needs Python 3.12 and Node 24.

```sh
python -m venv .venv && .venv/Scripts/pip install -r requirements.txt   # on macOS/Linux: .venv/bin/pip
.venv/Scripts/python -m pipeline.load      # about 1.5 hours; or name sources: worldbank owid faostat unsdg
.venv/Scripts/python -m pipeline.export
cd web && npm install && npm run dev
```

Tests: `python -m pytest pipeline` and `npm test --prefix web`. Big downloads are kept in `cache/`; delete it to force fresh ones.

## License

The code is under the [MIT License](LICENSE). The data is not: each source keeps its own license (see the table above).
