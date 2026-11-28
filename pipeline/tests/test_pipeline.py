import json
import os

import duckdb
import pytest

from pipeline.connectors import faostat, owid, unsdg
from pipeline.connectors import worldbank
from pipeline.connectors.worldbank import make_meta, topic_for, unit_from_name
from pipeline.countries import m49_to_iso3, ne_code
from pipeline.export import duplicates, export, shapes, translations
from pipeline.load import connect, save_indicator

COUNTRIES = {"DEU": "Germany", "FRA": "France"}
M49 = {276: "DEU", 250: "FRA"}
META = {"id": "wb:X", "name": "X", "topic": "T", "source": "World Bank", "unit": "people",
        "description": "", "license": "CC BY 4.0", "source_url": "", "higher_is": "neutral"}


def test_unit_from_name():
    assert unit_from_name("GDP (current US$)") == "current US$"
    assert unit_from_name("Population, total") == ""
    assert unit_from_name("Unemployment, total (% of total labor force) (modeled ILO estimate)") == "% of total labor force"


def test_topic_for():
    assert topic_for("Health: Population: Structure") == "Population"
    assert topic_for("Public Sector: Conflict & fragility") == "Safety"
    assert topic_for("Economic Policy & Debt: National accounts") == "Economy"
    assert topic_for("Something new") == "Other"


def test_ne_code_handles_france_norway_and_kosovo():
    assert ne_code({"ISO_A3": "-99", "ISO_A3_EH": "FRA", "ADM0_A3": "FRA"}) == "FRA"
    assert ne_code({"ISO_A3": "-99", "ISO_A3_EH": "-99", "ADM0_A3": "KOS"}) == "XKX"
    assert ne_code({"ISO_A3": "DEU", "ISO_A3_EH": "DEU", "ADM0_A3": "DEU"}) == "DEU"


def test_m49_to_iso3_uses_the_eh_code():
    feats = {"features": [{"properties": {"ISO_N3_EH": "250", "ISO_A3_EH": "FRA", "ADM0_A3": "FRA"}},
                          {"properties": {"ISO_N3_EH": "-99", "ISO_A3_EH": "-99", "ADM0_A3": "KOS"}}]}
    assert m49_to_iso3(feats) == {250: "FRA"}


def test_owid_parse_csv_drops_regions_and_blanks():
    text = "entity,code,year,v,owid_region\nGermany,DEU,2023,1.5,Europe\nEurope,OWID_EUR,2023,9,\nFrance,FRA,2023,,Europe\n"
    assert owid.parse_csv(text, "v", COUNTRIES) == [("DEU", 2023, 1.5)]


def sdg(code, year, value, **dims):
    return {"geoAreaCode": code, "timePeriodStart": year, "value": value,
            "dimensions": {"Reporting Type": "G", **dims}, "attributes": {"Units": "PERCENT"}}


def test_sdg_pick_rows_keeps_totals():
    records = [sdg("276", 2020, "5", Sex="BOTHSEX"), sdg("276", 2020, "4", Sex="FEMALE"),
               sdg("250", 2020, "<5", Sex="BOTHSEX"), sdg("4", 2020, "7", Sex="BOTHSEX")]
    assert unsdg.pick_rows(records, COUNTRIES, M49) == [("DEU", 2020, 5.0)]


def test_sdg_pick_rows_skips_ambiguous_series():
    no_total = [sdg("276", 2020, "1", Product="RICE"), sdg("276", 2020, "2", Product="WHEAT")]
    assert unsdg.pick_rows(no_total, COUNTRIES, M49) is None
    two_units = [sdg("276", 2020, "1"), {**sdg("276", 2021, "2"), "attributes": {"Units": "NUMBER"}}]
    assert unsdg.pick_rows(two_units, COUNTRIES, M49) is None


def test_faostat_parse_rows_keeps_coffee_per_person():
    rows = [{"Item": "Coffee and products", "Element Code": "645", "Area Code (M49)": "'276", "Year": "2022", "Value": "5.5"},
            {"Item": "Coffee and products", "Element Code": "5511", "Area Code (M49)": "'276", "Year": "2022", "Value": "9"},
            {"Item": "Tea", "Element Code": "645", "Area Code (M49)": "'276", "Year": "2022", "Value": "1"},
            {"Item": "Coffee and products", "Element Code": "645", "Area Code (M49)": "'159", "Year": "2022", "Value": "1"}]
    assert faostat.parse_rows(rows, COUNTRIES, M49) == [("DEU", 2022, 5.5)]


def test_save_indicator_replaces_and_rolls_back():
    con = connect(":memory:")
    save_indicator(con, META, [("DEU", 2023, 1.0), ("FRA", 2023, 2.0)])
    save_indicator(con, META, [("DEU", 2023, 3.0)])  # a rerun replaces, never duplicates
    assert con.execute("SELECT iso3, value FROM observations").fetchall() == [("DEU", 3.0)]

    with pytest.raises(duckdb.Error):  # duplicate key mid-insert
        save_indicator(con, META, [("DEU", 2023, 9.0), ("DEU", 2023, 9.0)])
    assert con.execute("SELECT iso3, value FROM observations").fetchall() == [("DEU", 3.0)]


def test_export_writes_catalog_and_indicator_files(tmp_path):
    con = connect(":memory:")
    con.execute("INSERT INTO countries VALUES ('DEU', 'Germany')")
    save_indicator(con, META, [("DEU", 2022, 1.0), ("DEU", 2023, 2.123456789)])
    save_indicator(con, META | {"id": "wb:EMPTY"}, [])
    export(con, str(tmp_path))

    catalog = json.loads((tmp_path / "data" / "catalog.json").read_text(encoding="utf-8"))
    assert [i["id"] for i in catalog["indicators"]] == ["wb:X"]  # empty indicators are left out
    first = catalog["indicators"][0]
    assert (first["file"], first["years"], first["countries"], first["unit"]) == ("wb_X", [2022, 2023], 1, "people")
    assert catalog["countries"] == {"DEU": "Germany"}
    ind = json.loads((tmp_path / "data" / "ind" / "wb_X.json").read_text(encoding="utf-8"))
    assert ind["data"] == {"DEU": {"2022": 1.0, "2023": 2.12346}}
    save_indicator(con, META, [("DEU", 2025, 83491249.0)])  # counts stay exact
    export(con, str(tmp_path))
    assert json.loads((tmp_path / "data" / "ind" / "wb_X.json").read_text(encoding="utf-8"))["data"] == {"DEU": {"2025": 83491249}}


def test_shapes_keeps_only_code_and_name():
    raw = {"features": [{"properties": {"ISO_A3": "-99", "ISO_A3_EH": "FRA", "ADM0_A3": "FRA", "NAME": "France",
                                        "NAME_AR": "فرنسا", "NAME_FR": "France", "NAME_ES": "Francia"},
                         "geometry": {"type": "Polygon", "coordinates": [[[2.123456, 48.98765], [3, 49]]]}}]}
    f = shapes(raw)["features"][0]
    assert f["properties"] == {"iso3": "FRA", "name": "France", "name_ar": "فرنسا", "name_fr": "France", "name_es": "Francia"}
    assert f["geometry"]["coordinates"] == [[[2.123, 48.988], [3, 49]]]


@pytest.mark.skipif(not os.path.exists("web/public/data/catalog.json"), reason="run python -m pipeline.export first")
def test_exported_shapes_match_countries():
    codes = {f["properties"]["iso3"] for f in json.load(open("web/public/countries.geojson", encoding="utf-8"))["features"]}
    assert {"FRA", "NOR", "XKX", "DEU"} <= codes
    catalog = json.load(open("web/public/data/catalog.json", encoding="utf-8"))
    assert set(catalog["countries"]) - codes == {"CHI", "GIB"}  # the only two with no 1:50m shape


@pytest.mark.skipif(not os.path.exists("stats.duckdb"), reason="run python -m pipeline.load first")
def test_loaded_database():
    con = duckdb.connect("stats.duckdb", read_only=True)
    q = lambda sql: con.execute(sql).fetchall()
    assert q("SELECT value FROM observations WHERE indicator_id='wb:SP.POP.TOTL' "
             "AND iso3='DEU' AND year=2023") == [(83287273.0,)]
    assert q("SELECT count(*) FROM observations WHERE iso3 IN ('WLD','ARB','EUU','')") == [(0,)]
    assert q("SELECT count(*) FROM observations o LEFT JOIN countries c USING (iso3) "
             "WHERE c.iso3 IS NULL") == [(0,)]
    assert q("SELECT count(DISTINCT iso3) > 200 FROM observations WHERE indicator_id='wb:SP.POP.TOTL'") == [(True,)]


def test_worldbank_unit_skips_filler():
    series = {"Topic": "Health: Population: Structure", "Indicator Name": "Population, female", "Unit of measure": "Unit",
              "Long definition": "", "Short definition": ""}
    assert make_meta("SP.POP.TOTL.FE", series)["unit"] == ""
    assert make_meta("SP.POP.TOTL", series | {"Indicator Name": "Population, total"})["unit"] == "people"


def test_duplicates_keep_one_source_and_skip_nan(tmp_path):
    con = connect(":memory:")
    con.execute("INSERT INTO countries VALUES ('DEU', 'Germany')")
    rows = [("DEU", y, 2.5 + y / 1000) for y in range(1990, 2030)]
    save_indicator(con, META | {"id": "wb:TB", "source": "World Bank"}, rows)
    save_indicator(con, META | {"id": "sdg:TB", "source": "UN SDG"}, [(i, y, round(v, 4)) for i, y, v in rows])
    save_indicator(con, META | {"id": "wb:TB.LINKED"}, rows)  # same source: a separate definition, kept
    save_indicator(con, META | {"id": "sdg:OTHER", "source": "UN SDG"}, [("DEU", 2020, 7.0), ("DEU", 2021, float("nan"))])
    assert duplicates(con) == {"sdg:TB": "wb:TB"}

    catalog = {i["id"]: i for i in export(con, str(tmp_path))}
    assert "sdg:TB" not in catalog and catalog["wb:TB"]["also"] == ["UN SDG"]
    written = json.loads((tmp_path / "data" / "catalog.json").read_text(encoding="utf-8"))
    assert written["replaced"] == {"sdg:TB": "wb:TB"}
    assert "also" not in catalog["wb:TB.LINKED"]
    assert catalog["sdg:OTHER"]["years"] == [2020, 2020]  # the NaN year is left out


def test_translations_mark_english_notes_and_add_hand_names():
    indicators = [{"id": "wb:X", "description": "Same in English."}, {"id": "owid:homicide-rate-unodc", "description": ""}]
    fake = lambda lang, ids: {"wb:X": {"name": "Le X", "unit": "%", "description": "Same in English."}}
    tr = translations(indicators, "fr", fetch=fake)
    assert tr["wb:X"] == {"name": "Le X", "unit": "%"}  # an untranslated note is left out, so it shows as English
    assert tr["owid:homicide-rate-unodc"] == {"name": "Taux d'homicides", "unit": "homicides pour 100 000 habitants"}

    def down(lang, ids):
        raise OSError("API down")
    assert set(translations(indicators, "fr", fetch=down)) == {"owid:homicide-rate-unodc"}  # still deploys


def test_worldbank_translations_keep_only_real_ones(monkeypatch):
    feed = [None, [{"id": "A", "name": "نصيب الفرد (%)", "sourceNote": "English note left in the Arabic feed."},
                   {"id": "B", "name": "", "sourceNote": "وصف"},  # empty name: shown in English
                   {"id": "C", "name": "Not ours", "sourceNote": ""}]]
    monkeypatch.setattr(worldbank.net, "get_json", lambda url: feed)
    assert worldbank.translations("ar", {"wb:A", "wb:B"}) == {"wb:A": {"name": "نصيب الفرد (%)", "unit": "%"}}
