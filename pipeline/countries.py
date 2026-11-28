"""The master country list and country code conversions (see SOURCES.md)."""
import json

from pipeline import net

EXTRA = {"TWN": "Taiwan"}  # not in the World Bank list, but OWID has data for it
NE_FIX = {"KOS": "XKX"}  # Natural Earth code -> World Bank code
SHAPES_URL = ("https://raw.githubusercontent.com/nvkelso/natural-earth-vector/master/"
              "geojson/ne_50m_admin_0_countries.geojson")


def fetch_countries():
    """{iso3: name} for the World Bank's real countries (no regional aggregates), plus EXTRA."""
    data = net.get_json("https://api.worldbank.org/v2/country?format=json&per_page=400")
    countries = {c["id"]: c["name"] for c in data[1] if c["region"]["value"] != "Aggregates"}
    return countries | EXTRA


def natural_earth():
    """The raw Natural Earth 1:50m countries GeoJSON."""
    with open(net.cached(SHAPES_URL, "ne_50m_admin_0_countries.geojson"), encoding="utf-8") as f:
        return json.load(f)


def ne_code(props):
    """Country code for a Natural Earth feature's properties."""
    # ISO_A3 is -99 for France and Norway, so use ISO_A3_EH, then ADM0_A3
    code = props.get("ISO_A3_EH", "-99")
    if code == "-99":
        code = props["ADM0_A3"]
    return NE_FIX.get(code, code)


def m49_to_iso3(shapes=None):
    """{M49 number: iso3}. UN SDG and FAOSTAT use M49, which equals ISO 3166 numeric for countries."""
    shapes = shapes or natural_earth()
    return {int(f["properties"]["ISO_N3_EH"]): ne_code(f["properties"])
            for f in shapes["features"] if f["properties"]["ISO_N3_EH"] != "-99"}
