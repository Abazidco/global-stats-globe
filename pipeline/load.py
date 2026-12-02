"""Loads every connector's data into stats.duckdb. Run: python -m pipeline.load [connector ...]"""
import csv
import os
import sys
import tempfile
from concurrent.futures import ThreadPoolExecutor, as_completed

import duckdb

from pipeline.connectors import faostat, owid, unsdg, worldbank
from pipeline.countries import fetch_countries

# the slow, flaky UN SDG API goes last so a time cap never cuts off the quick sources
CONNECTORS = {"worldbank": worldbank, "owid": owid, "faostat": faostat, "unsdg": unsdg}

SCHEMA = """
CREATE TABLE IF NOT EXISTS countries (iso3 TEXT PRIMARY KEY, name TEXT);
CREATE TABLE IF NOT EXISTS indicators (
  id TEXT PRIMARY KEY, name TEXT, topic TEXT, source TEXT, unit TEXT,
  description TEXT, license TEXT, source_url TEXT, higher_is TEXT
);
CREATE TABLE IF NOT EXISTS observations (
  iso3 TEXT, indicator_id TEXT, year INTEGER, value DOUBLE,
  PRIMARY KEY (iso3, indicator_id, year)
);
CREATE TABLE IF NOT EXISTS fetched (id TEXT PRIMARY KEY, version TEXT);
"""


def connect(path="stats.duckdb"):
    con = duckdb.connect(path)
    con.execute(SCHEMA)
    return con


def save_indicator(con, meta, rows):
    """Replaces one indicator in a single transaction, so a failure keeps the old data."""
    # rows go through a temp CSV: DuckDB's executemany manages only ~6,000 rows a second
    fd, path = tempfile.mkstemp(suffix=".csv")
    with os.fdopen(fd, "w", newline="") as f:
        csv.writer(f).writerows((iso3, meta["id"], year, value) for iso3, year, value in rows)
    con.begin()
    try:
        con.execute("DELETE FROM observations WHERE indicator_id = ?", [meta["id"]])
        con.execute("INSERT OR REPLACE INTO indicators VALUES ($id, $name, $topic, $source, $unit, "
                    "$description, $license, $source_url, $higher_is)", meta)
        if rows:
            con.execute("INSERT INTO observations SELECT * FROM read_csv(?, header=false, columns="
                        "{'iso3': 'VARCHAR', 'indicator_id': 'VARCHAR', 'year': 'INTEGER', 'value': 'DOUBLE'})",
                        [path])
        con.commit()
    except Exception:
        con.rollback()
        raise
    finally:
        os.remove(path)


def run_connector(con, module, countries):
    """Runs one connector's jobs in parallel and saves results here. Returns failed job labels.
    A job is (label, thunk) or (label, thunk, version); a version already fetched is not fetched again."""
    done = dict(con.execute("SELECT id, version FROM fetched").fetchall())
    jobs = module.jobs(countries)
    todo = [(label, fn, version) for label, fn, *version in jobs if not version or done.get(label) != version[0]]
    saved = skipped = 0
    failed = []
    with ThreadPoolExecutor(module.WORKERS) as pool:
        futures = {pool.submit(fn): (label, version) for label, fn, version in todo}
        for fut in as_completed(futures):
            label, version = futures[fut]
            try:
                result = fut.result()
                if result is None:
                    skipped += 1  # shortcut: a series skipped now keeps any older copy; clean up if that bites
                else:
                    save_indicator(con, *result)
                    saved += 1
                if version:  # only after the data is in, so a failed or cut-off fetch is tried again
                    con.execute("INSERT OR REPLACE INTO fetched VALUES (?, ?)", [label, version[0]])
            except Exception as e:  # one bad indicator must not stop the rest
                failed.append(label)
                print(f"FAIL {label}: {e}", file=sys.stderr)
    print(f"{module.__name__.split('.')[-1]}: {saved} saved, {skipped} skipped, "
          f"{len(jobs) - len(todo)} unchanged, {len(failed)} failed")
    return failed


def main(names, path="stats.duckdb"):
    con = connect(path)
    countries = fetch_countries()
    con.execute("DELETE FROM countries")
    con.executemany("INSERT INTO countries VALUES (?, ?)", list(countries.items()))

    failed = []
    for name in names or CONNECTORS:
        try:
            failed += run_connector(con, CONNECTORS[name], countries)
        except Exception as e:  # the source itself is down: keep its old data
            failed.append(name)
            print(f"FAIL {name}: {e}", file=sys.stderr)
    if failed:
        sys.exit(f"{len(failed)} failed: {', '.join(failed[:20])}")


if __name__ == "__main__":
    main(sys.argv[1:])
