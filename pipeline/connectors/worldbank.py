"""World Bank connector: every World Development Indicator, from the bulk CSV download."""
import csv
import datetime
import io
import re
import zipfile
from functools import partial

import duckdb

from pipeline import net

WDI_URL = "https://databank.worldbank.org/data/download/WDI_CSV.zip"
WORKERS = 4
MIN_COUNTRIES = 50  # keep indicators with data for at least this many countries...
RECENT_YEARS = 10  # ...within this many recent years

# Hand-checked topic and direction. All other indicators get a mapped topic and "neutral".
OVERRIDES = {
    "SP.POP.TOTL": ("Population", "neutral"),
    "EN.POP.DNST": ("Population", "neutral"),
    "SP.POP.GROW": ("Population", "neutral"),
    "SP.URB.TOTL.IN.ZS": ("Population", "neutral"),
    "NY.GDP.MKTP.CD": ("Economy", "neutral"),
    "NY.GDP.PCAP.CD": ("Economy", "better"),
    "FP.CPI.TOTL.ZG": ("Economy", "worse"),
    "SL.UEM.TOTL.ZS": ("Economy", "worse"),
    "NE.EXP.GNFS.ZS": ("Economy", "neutral"),
    "SI.POV.DDAY": ("Economy", "worse"),
    "SP.DYN.LE00.IN": ("Health", "better"),
    "SH.DYN.MORT": ("Health", "worse"),
    "SP.DYN.TFRT.IN": ("Health", "neutral"),
    "SH.XPD.CHEX.PC.CD": ("Health", "better"),
    "SE.ADT.LITR.ZS": ("Education", "better"),
    "SE.XPD.TOTL.GD.ZS": ("Education", "better"),
    "EN.GHG.CO2.PC.CE.AR5": ("Environment", "worse"),
    "AG.LND.FRST.ZS": ("Environment", "better"),
    "EG.ELC.ACCS.ZS": ("Environment", "better"),
    "IT.NET.USER.ZS": ("Technology", "better"),
    "VC.IHR.PSRC.P5": ("Safety", "worse"),
}
UNITS = {"SP.POP.TOTL": "people"}  # names with no unit in brackets
UNITS_I18N = {"SP.POP.TOTL": {"ar": "نسمة", "fr": "personnes", "es": "personas"}}
TRANSLATIONS_URL = "https://api.worldbank.org/v2/{lang}/indicator?source=2&per_page=20000&format=json"  # source 2 = WDI
TOPICS = {  # first part of the WDI topic -> our topic
    "Economic Policy & Debt": "Economy", "Private Sector & Trade": "Economy", "Public Sector": "Economy",
    "Financial Sector": "Economy", "Trade": "Economy", "Poverty": "Economy", "Health": "Health",
    "Education": "Education", "Environment": "Environment", "Infrastructure": "Technology",
    "Social Protection & Labor": "Labor", "Gender": "Society", "Policy & institutions": "Society",
}


def topic_for(wdi_topic):
    """'Health: Population: Structure' -> 'Population'."""
    if "Population" in wdi_topic:
        return "Population"
    if "Conflict" in wdi_topic:
        return "Safety"
    return TOPICS.get(wdi_topic.split(":")[0].strip(), "Other")


def unit_from_name(name):
    """'GDP (current US$)' -> 'current US$'."""
    # shortcut: skips "(modeled ILO estimate)"-style notes by keyword, in the languages we show; review if odd units show up
    parts = [p for p in re.findall(r"\(([^()]*)\)", name)
             if not re.search(r"estimat|estimaci|تقدير", p, re.IGNORECASE)]
    return parts[-1] if parts else ""


SCRIPTS = {"ar": re.compile("[؀-ۿ]")}  # text with no Arabic letters is English left in the Arabic feed


def translations(lang, ids):
    """The World Bank's own names and descriptions in another language -> {our id: {name, unit?, description?}}.
    Only real translations are kept: the feed has empty names and some English text, which show as English instead."""
    rows = net.get_json(TRANSLATIONS_URL.format(lang=lang))[1]
    script = SCRIPTS.get(lang)
    real = lambda text: bool(text) and (not script or bool(script.search(text)))
    out = {}
    for r in rows:
        name = (r.get("name") or "").strip()
        if f"wb:{r['id']}" not in ids or not real(name):
            continue
        entry = {"name": name, "unit": UNITS_I18N.get(r["id"], {}).get(lang) or unit_from_name(name)}
        note = (r.get("sourceNote") or "").strip()
        if real(note):
            entry["description"] = note
        out[f"wb:{r['id']}"] = {k: v for k, v in entry.items() if v}
    return out


def make_meta(code, series):
    topic, higher_is = OVERRIDES.get(code, (topic_for(series["Topic"]), "neutral"))
    name = series["Indicator Name"]
    return {
        "id": f"wb:{code}",
        "name": name,
        "topic": topic,
        "source": "World Bank",
        # overrides win; "Unit" is World Bank filler that says nothing
        "unit": UNITS.get(code) or (series["Unit of measure"] if series["Unit of measure"] != "Unit" else "") or unit_from_name(name),
        "description": series["Long definition"] or series["Short definition"],
        "license": "CC BY 4.0",
        "source_url": f"https://data.worldbank.org/indicator/{code}",
        "higher_is": higher_is,
    }


def jobs(countries):
    z = zipfile.ZipFile(net.cached(WDI_URL, "WDI_CSV.zip"))
    with z.open("WDISeries.csv") as f:
        series = {s["Series Code"]: s for s in csv.DictReader(io.TextIOWrapper(f, encoding="utf-8-sig"))}
    path = z.extract("WDICSV.csv", net.CACHE).replace("'", "''")

    db = duckdb.connect()  # in memory: unpivot the wide CSV (one column per year) into rows
    db.execute("CREATE TABLE c (iso3 TEXT)")
    db.executemany("INSERT INTO c VALUES (?)", [[k] for k in countries])
    db.execute(f"""
        CREATE TABLE wdi AS
        SELECT "Indicator Code" AS code, "Country Code" AS iso3, year::INT AS year, value::DOUBLE AS value
        FROM (UNPIVOT (SELECT * EXCLUDE ("Country Name", "Indicator Name") FROM read_csv('{path}', header=true))
              ON COLUMNS(* EXCLUDE ("Country Code", "Indicator Code")) INTO NAME year VALUE value)
        WHERE "Country Code" IN (SELECT iso3 FROM c)
        ORDER BY code""")
    since = datetime.date.today().year - RECENT_YEARS
    covered = db.execute("SELECT code FROM wdi GROUP BY code HAVING count(DISTINCT iso3) FILTER (year >= ?) >= ?",
                         [since, MIN_COUNTRIES]).fetchall()
    # licenses other than CC BY (SIPRI military data) are left out until their terms are checked
    return [(f"wb:{code}", partial(fetch_one, db, code, series[code]))
            for (code,) in covered if code in series and series[code]["License Type"].startswith("CC BY")]


def fetch_one(db, code, series):
    rows = db.cursor().execute("SELECT iso3, year, value FROM wdi WHERE code = ?", [code]).fetchall()
    return make_meta(code, series), rows
