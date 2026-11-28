"""HTTP helpers shared by the connectors."""
import http.client
import json
import os
import time
import urllib.request

CACHE = "cache"  # big bulk files; delete the folder to force a fresh download
HEADERS = {"User-Agent": "global-stats-globe/0.1"}


def fetch(url, tries=3, timeout=300):
    """GET url as bytes, retrying network errors with backoff."""
    for attempt in range(tries):
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers=HEADERS), timeout=timeout) as resp:
                return resp.read()
        except (OSError, http.client.HTTPException) as e:  # HTTPException covers IncompleteRead
            if attempt == tries - 1:
                raise RuntimeError(f"{url}: {e}") from e
            time.sleep(2 ** attempt)


def get_json(url):
    return json.loads(fetch(url))


def cached(url, name):
    """Path to a local copy of url in CACHE, downloading it first if missing."""
    path = os.path.join(CACHE, name)
    if not os.path.exists(path):
        os.makedirs(CACHE, exist_ok=True)
        with open(path + ".part", "wb") as f:
            f.write(fetch(url, timeout=900))
        os.replace(path + ".part", path)  # never leave a half-written file under the real name
    return path
