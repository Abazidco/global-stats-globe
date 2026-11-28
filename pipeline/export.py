"""Writes the static files the web app reads. Run: python -m pipeline.export"""
import json
import os

import duckdb

from pipeline.countries import natural_earth, ne_code

OUT = os.path.join("web", "public")


def file_name(indicator_id):
    return indicator_id.replace(":", "_")  # ':' is not allowed in Windows file names


def write_json(path, obj):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path, "w", encoding="utf-8") as f:
        json.dump(obj, f, ensure_ascii=False, separators=(",", ":"))


def rounded(coords):
    """Rounds nested coordinate lists to 3 decimals (about 100 m), which halves the file."""
    if isinstance(coords[0], (int, float)):
        return [round(c, 3) for c in coords]
    return [rounded(c) for c in coords]


def shapes(raw):
    """Natural Earth GeoJSON -> features with only {iso3, name}."""
    return {"type": "FeatureCollection", "features": [
        {"type": "Feature",
         "properties": {"iso3": ne_code(f["properties"]), "name": f["properties"]["NAME"]},
         "geometry": {"type": f["geometry"]["type"], "coordinates": rounded(f["geometry"]["coordinates"])}}
        for f in raw["features"]
    ]}


def export(con, out=OUT):
    cols = ["id", "name", "topic", "source", "unit", "description", "license", "source_url", "higher_is"]
    indicators = []
    for row in con.execute(f"SELECT {', '.join(cols)} FROM indicators ORDER BY topic, name").fetchall():
        meta = dict(zip(cols, row))
        data = {}
        for iso3, year, value in con.execute(
                "SELECT iso3, year, value FROM observations WHERE indicator_id = ? ORDER BY iso3, year",
                [meta["id"]]).fetchall():
            # whole numbers (counts) stay exact; others keep 6 significant digits, which shrinks files a lot
            data.setdefault(iso3, {})[str(year)] = int(value) if value.is_integer() else float(f"{value:.6g}")
        if not data:
            continue  # nothing to show on the globe
        years = [int(y) for d in data.values() for y in d]
        meta |= {"file": file_name(meta["id"]), "years": [min(years), max(years)], "countries": len(data)}
        write_json(os.path.join(out, "data", "ind", meta["file"] + ".json"), {"id": meta["id"], "data": data})
        indicators.append(meta)

    countries = dict(con.execute("SELECT iso3, name FROM countries ORDER BY iso3").fetchall())
    write_json(os.path.join(out, "data", "catalog.json"), {"countries": countries, "indicators": indicators})
    return indicators


def main():
    con = duckdb.connect("stats.duckdb", read_only=True)
    indicators = export(con)
    print(f"wrote {len(indicators)} indicators to {OUT}/data")

    path = os.path.join(OUT, "countries.geojson")
    if not os.path.exists(path):
        write_json(path, shapes(natural_earth()))
        print(f"wrote {path}")


if __name__ == "__main__":
    main()
