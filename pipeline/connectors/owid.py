"""Our World in Data connector: a hand-picked list of charts the World Bank does not cover."""
import csv
import io
from functools import partial

from pipeline import net

BASE = "https://ourworldindata.org/grapher"
WORKERS = 4

# (chart slug, topic, higher_is). Slugs were checked through OWID search on 2026-11-28.
CHARTS = [
    ("coffee-bean-production", "Food", "neutral"),
    ("cocoa-bean-production", "Food", "neutral"),
    ("wine-production", "Food", "neutral"),
    ("meat-supply-per-person", "Food", "neutral"),
    ("total-alcohol-consumption-per-capita-litres-of-pure-alcohol", "Health", "worse"),
    ("share-of-adults-who-are-overweight", "Health", "worse"),
    ("share-of-adults-who-smoke", "Health", "worse"),
    ("death-rate-from-suicides-gho", "Health", "worse"),  # WHO; the IHME charts are not redistributable
    ("mismanaged-plastic-waste-per-capita", "Environment", "worse"),
    ("share-of-final-energy-consumption-from-renewable-sources", "Environment", "better"),
    ("homicide-rate-unodc", "Safety", "worse"),
    ("deaths-in-armed-conflicts-by-country", "Safety", "worse"),
    ("earthquake-deaths", "Safety", "worse"),
    ("nuclear-warhead-stockpiles-lines", "Safety", "neutral"),
    ("happiness-cantril-ladder", "Society", "better"),
    ("electoral-democracy-index", "Society", "better"),
    ("ti-corruption-perception-index", "Society", "better"),  # higher score = less corrupt
    ("children-aged-5-17-engaged-in-labor", "Society", "worse"),
    ("international-tourist-trips", "Economy", "neutral"),
    ("labor-productivity-per-hour-pennworldtable", "Economy", "better"),
    ("death-rate-road-traffic-injuries", "Transport", "worse"),
    ("electric-car-sales-share", "Transport", "neutral"),  # IEA, about 60 countries
    ("share-car-stocks-electric", "Transport", "neutral"),  # IEA, about 45 countries
    ("per-capita-co2-transport", "Transport", "worse"),  # Climate Watch; the World Bank has totals only
]


def parse_csv(text, column, countries):
    """Chart CSV -> [(iso3, year, value)] for real countries (regions have OWID_* codes)."""
    return [(r["code"], int(r["year"]), float(r[column]))
            for r in csv.DictReader(io.StringIO(text))
            if r["code"] in countries and r.get(column)]


def fetch_chart(slug, topic, higher_is, countries):
    info = net.get_json(f"{BASE}/{slug}.metadata.json")
    col = next(iter(info["columns"].values()))  # the chart's main series; extra columns are helpers
    text = net.fetch(f"{BASE}/{slug}.csv?v=1&csvType=full&useColumnShortNames=true").decode("utf-8")
    meta = {
        "id": f"owid:{slug}",
        "name": info["chart"]["title"],
        "topic": topic,
        "source": "Our World in Data",
        "unit": col.get("unit", ""),
        "description": " ".join(filter(None, [col.get("descriptionShort"), f"Data: {col.get('citationShort', '')}"])),
        "license": "CC BY 4.0",  # OWID's license; third-party data keeps its own terms (see citation)
        "source_url": f"{BASE}/{slug}",
        "higher_is": higher_is,
    }
    return meta, parse_csv(text, col["shortName"], countries)


def jobs(countries):
    return [(f"owid:{slug}", partial(fetch_chart, slug, topic, higher_is, countries))
            for slug, topic, higher_is in CHARTS]
