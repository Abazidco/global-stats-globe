"""Writes the static files the web app reads. Run: python -m pipeline.export"""
import json
import os

import duckdb

from pipeline.connectors import worldbank
from pipeline.countries import natural_earth, ne_code
from pipeline.names_i18n import NAMES

OUT = os.path.join("web", "public")
LANGS = ("ar", "fr", "es")  # besides English


def file_name(indicator_id):
    return indicator_id.replace(":", "_")  # ':' is not allowed in Windows file names


def write_json(path, obj):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path, "w", encoding="utf-8") as f:
        json.dump(obj, f, ensure_ascii=False, separators=(",", ":"), allow_nan=False)  # browsers reject NaN


def rounded(coords):
    """Rounds nested coordinate lists to 3 decimals (about 100 m), which halves the file."""
    if isinstance(coords[0], (int, float)):
        return [round(c, 3) for c in coords]
    return [rounded(c) for c in coords]


def shapes(raw):
    """Natural Earth GeoJSON -> features with only {iso3, name, name_ar, name_fr, name_es}."""
    return {"type": "FeatureCollection", "features": [
        {"type": "Feature",
         "properties": {"iso3": ne_code(f["properties"]), "name": f["properties"]["NAME"],
                        **{f"name_{lang}": f["properties"][f"NAME_{lang.upper()}"] for lang in LANGS}},
         "geometry": {"type": f["geometry"]["type"], "coordinates": rounded(f["geometry"]["coordinates"])}}
        for f in raw["features"]
    ]}


SOURCE_RANK = {"owid": 0, "wb": 1, "faostat": 2, "sdg": 3}  # hand-picked OWID charts first, the flaky SDG API last


def duplicates(con, min_matches=30, cover=0.8, agree=0.9):
    """Statistics that another source publishes with the same numbers -> {dropped id: kept id}.

    Two indicators from different sources count as one statistic when they cover the same ground (at least `cover`
    of the smaller one's country-years are in both) and agree there (at least `agree` of those values are within
    5%, since sources revise and round differently).
    Pairs from one source are left alone: those are separate definitions (such as World Bank "linked series").
    """
    # candidates first, cheaply: pairs with many values equal to 3 significant digits in the same country and year;
    # 0, 1 and 100 are left out there because unrelated shares and flags hit them all the time
    pairs = con.execute("""
        WITH r AS (
            SELECT indicator_id id, iso3, year, round(value, 2 - floor(log10(abs(value)))::INT) rv
            FROM observations WHERE isfinite(value) AND value NOT IN (0, 1, -1, 100)),
        cand AS (
            SELECT a.id a, b.id b FROM r a JOIN r b
              ON a.iso3 = b.iso3 AND a.year = b.year AND a.rv = b.rv AND a.id < b.id
             AND split_part(a.id, ':', 1) <> split_part(b.id, ':', 1)
            GROUP BY a.id, b.id HAVING count(*) >= ?),
        o AS (SELECT indicator_id id, iso3, year, value v FROM observations WHERE isfinite(value)),
        n AS (SELECT id, count(*) n FROM o GROUP BY id)
        SELECT c.a, c.b FROM cand c
        JOIN o x ON x.id = c.a JOIN o y ON y.id = c.b AND y.iso3 = x.iso3 AND y.year = x.year
        JOIN n na ON na.id = c.a JOIN n nb ON nb.id = c.b
        GROUP BY c.a, c.b, na.n, nb.n
        HAVING count(*) >= ? * least(na.n, nb.n)
           AND sum((abs(x.v - y.v) <= 0.05 * greatest(abs(x.v), abs(y.v)))::INT) >= ? * count(*)""",
        [min_matches, cover, agree]).fetchall()
    rank = lambda i: SOURCE_RANK.get(i.split(":")[0], len(SOURCE_RANK))
    dropped = {}
    for pair in sorted(pairs):  # sorted, so the same keeper wins on every run
        keep, drop = sorted(pair, key=rank)
        if rank(keep) != rank(drop):
            dropped.setdefault(drop, keep)
    for drop, keep in dropped.items():
        while keep in dropped:  # the keeper may itself repeat a higher-ranked source
            keep = dropped[keep]
        dropped[drop] = keep
    return dropped


def export(con, out=OUT):
    cols = ["id", "name", "topic", "source", "unit", "description", "license", "source_url", "higher_is"]
    dropped = duplicates(con)
    sources = dict(con.execute("SELECT id, source FROM indicators").fetchall())
    also = {}
    for drop, keep in dropped.items():
        also.setdefault(keep, set()).add(sources[drop])
    indicators = []
    for row in con.execute(f"SELECT {', '.join(cols)} FROM indicators ORDER BY topic, name").fetchall():
        meta = dict(zip(cols, row))
        if meta["id"] in dropped:
            continue  # shown once, under the preferred source
        if meta["id"] in also:
            meta["also"] = sorted(also[meta["id"]] - {meta["source"]})
        data = {}
        for iso3, year, value in con.execute(
                "SELECT iso3, year, value FROM observations WHERE indicator_id = ? AND isfinite(value) "
                "ORDER BY iso3, year", [meta["id"]]).fetchall():
            # whole numbers (counts) stay exact; others keep 6 significant digits, which shrinks files a lot
            data.setdefault(iso3, {})[str(year)] = int(value) if value.is_integer() else float(f"{value:.6g}")
        if not data:
            continue  # nothing to show on the globe
        years = [int(y) for d in data.values() for y in d]
        meta |= {"file": file_name(meta["id"]), "years": [min(years), max(years)], "countries": len(data)}
        write_json(os.path.join(out, "data", "ind", meta["file"] + ".json"), {"id": meta["id"], "data": data})
        indicators.append(meta)

    countries = dict(con.execute("SELECT iso3, name FROM countries ORDER BY iso3").fetchall())
    # "replaced" keeps old shared links to a dropped duplicate working
    write_json(os.path.join(out, "data", "catalog.json"),
               {"countries": countries, "indicators": indicators, "replaced": dropped})
    return indicators


def translations(indicators, lang, fetch=worldbank.translations):
    """{id: {name, unit?, description?}} in one language, for the indicators that have one.
    A statistic missing here is shown in English."""
    english = {i["id"]: i for i in indicators}
    try:
        out = fetch(lang, set(english))
    except Exception as e:  # the World Bank API is down: those names stay English until the next deploy
        print(f"::warning::World Bank {lang} names unavailable, shown in English: {e}")
        out = {}
    for i, entry in out.items():
        if entry.get("description") == english[i]["description"]:
            entry.pop("description")  # some 'translated' notes are the English text: mark it as English instead
    for i, by_lang in NAMES.items():
        if i in english:
            name, unit = by_lang[lang]
            out[i] = {"name": name, **({"unit": unit} if unit else {})}
    return out


def main():
    con = duckdb.connect("stats.duckdb", read_only=True)
    indicators = export(con)
    print(f"wrote {len(indicators)} indicators to {OUT}/data")
    for lang in LANGS:
        tr = translations(indicators, lang)
        write_json(os.path.join(OUT, "data", "i18n", f"{lang}.json"), {"indicators": tr})
        print(f"wrote {len(tr)} {lang} names")

    path = os.path.join(OUT, "countries.geojson")
    if not os.path.exists(path):
        write_json(path, shapes(natural_earth()))
        print(f"wrote {path}")


if __name__ == "__main__":
    main()
