"""UN SDG Global Database connector: every SDG series that has one clean value per country and year."""
import math
from functools import partial

from pipeline import net
from pipeline.countries import m49_to_iso3

BASE = "https://unstats.un.org/sdgs/UNSDGAPIV5/v1/sdg"
WORKERS = 6
PAGE_SIZE = 20000
PARSER = 1  # bump when pick_rows or the metadata changes, so unchanged releases are fetched again
GOAL_TOPICS = {
    "1": "Economy", "2": "Food", "3": "Health", "4": "Education", "5": "Society", "6": "Environment",
    "7": "Environment", "8": "Economy", "9": "Economy", "10": "Economy", "11": "Environment",
    "12": "Environment", "13": "Environment", "14": "Environment", "15": "Environment", "16": "Safety",
    "17": "Economy",
}
PREFERRED = {"Reporting Type": "G"}  # global (UN-harmonized) figures over national ones


def is_total(code):
    # shortcut: guesses "total" codes by pattern (ALLAGE, BOTHSEX, _T); series it can't settle are skipped
    return code.startswith("ALL") or code in {"BOTHSEX", "_T", "_Z", "TOTAL"}


def pick_rows(records, countries, m49):
    """One value per (country, year): the total of every dimension that varies.
    Returns None when the series can't be reduced that way (no total, or several units)."""
    keep = {}
    for dim in {k for r in records for k in r["dimensions"]}:
        values = {r["dimensions"].get(dim) for r in records}
        if len(values) == 1:
            continue
        choice = PREFERRED.get(dim) if PREFERRED.get(dim) in values else next((v for v in values if v and is_total(v)), None)
        if choice is None:
            return None
        keep[dim] = choice
    records = [r for r in records if all(r["dimensions"].get(d) == v for d, v in keep.items())]
    if len({r["attributes"].get("Units") for r in records}) > 1:
        return None

    out = {}
    for r in records:
        try:
            iso3, value = m49.get(int(r["geoAreaCode"])), float(r["value"])
        except (TypeError, ValueError):  # values like '<5'
            continue
        if iso3 not in countries or not math.isfinite(value):  # float() accepts 'NaN' and 'inf' without error
            continue
        key = (iso3, int(r["timePeriodStart"]))
        if key in out:
            return None  # still more than one value: an undocumented dimension
        out[key] = value
    return [(iso3, year, value) for (iso3, year), value in out.items()]


def fetch_series(s, countries, m49):
    url = f"{BASE}/Series/Data?seriesCode={s['code']}&pageSize={PAGE_SIZE}"
    d = net.get_json_reusing(url)
    for page in range(2, d["totalPages"] + 1):  # the server fails on single huge responses
        d["data"] += net.get_json_reusing(f"{url}&page={page}")["data"]
    if d["totalElements"] > len(d["data"]):
        raise RuntimeError(f"{s['code']}: got {len(d['data'])} of {d['totalElements']} rows")
    rows = pick_rows(d["data"], countries, m49)
    if not rows:
        return None
    units = {c["code"]: c["description"] for a in d["attributes"] if a["id"] == "Units" for c in a["codes"]}
    unit_code = d["data"][0]["attributes"].get("Units")
    meta = {
        "id": f"sdg:{s['code']}",
        "name": s["description"],
        "topic": GOAL_TOPICS.get(s["goal"][0], "Other"),
        "source": "UN SDG Global Database",
        "unit": units.get(unit_code, unit_code or ""),
        "description": f"SDG indicator {', '.join(s['indicator'])}.",
        "license": "UN terms of use (cite the source)",
        "source_url": "https://unstats.un.org/sdgs/dataportal/database",
        "higher_is": "neutral",
    }
    return meta, rows


def jobs(countries):
    m49 = m49_to_iso3()
    series = net.get_json_reusing(f"{BASE}/Series/List?allreleases=false")
    # the third item is the version: the loader skips a series it already fetched at this release
    return [(f"sdg:{s['code']}", partial(fetch_series, s, countries, m49), f"{s['release']}/{PARSER}") for s in series]
