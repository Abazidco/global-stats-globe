"""FAOSTAT connector: coffee supply per person, from the Food Balances bulk file."""
import csv
import io
import zipfile

from pipeline import net
from pipeline.countries import m49_to_iso3

FBS_URL = "https://bulks-faostat.fao.org/production/FoodBalanceSheets_E_All_Data_(Normalized).zip"
WORKERS = 1
COFFEE = ("Coffee and products", "645")  # item, element "Food supply quantity (kg/capita/yr)"


def parse_rows(rows, countries, m49):
    out = {}
    for r in rows:
        if (r["Item"], r["Element Code"]) != COFFEE or not r["Value"]:
            continue
        iso3 = m49.get(int(r["Area Code (M49)"].lstrip("'")))  # FAO writes M49 as '798
        if iso3 in countries:
            out[(iso3, int(r["Year"]))] = float(r["Value"])
    return [(iso3, year, value) for (iso3, year), value in out.items()]


def fetch_coffee(countries):
    z = zipfile.ZipFile(net.cached(FBS_URL, "FoodBalanceSheets.zip"))
    name = next(n for n in z.namelist() if n.endswith(".csv") and "All_Data" in n)
    with z.open(name) as f:
        rows = parse_rows(csv.DictReader(io.TextIOWrapper(f, encoding="latin-1")), countries, m49_to_iso3())
    meta = {
        "id": "faostat:coffee-supply",
        "name": "Coffee supply per person",
        "topic": "Food",
        "source": "FAOSTAT Food Balances",
        "unit": "kg per person per year",
        "description": ("Coffee available for consumption per person: production plus imports, minus exports "
                        "and stock changes. Not measured drinking, so trade hubs can look high."),
        "license": "CC BY 4.0",
        "source_url": "https://www.fao.org/faostat/en/#data/FBS",
        "higher_is": "neutral",
    }
    return meta, rows


def jobs(countries):
    return [("faostat:coffee-supply", lambda: fetch_coffee(countries))]
