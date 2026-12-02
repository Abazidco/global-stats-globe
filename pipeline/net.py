"""HTTP helpers shared by the connectors."""
import http.client
import json
import os
import threading
import time
import urllib.parse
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


_local = threading.local()  # one open connection per worker thread


def get_json_reusing(url, tries=4):
    """Like get_json for one https host, but keeps the connection open between calls.
    The UN SDG server often leaves new connections unanswered, so open few and give up on them fast.
    shortcut: no redirects or proxy support, which that API does not need."""
    parts = urllib.parse.urlsplit(url)
    for attempt in range(tries):
        try:
            conn = getattr(_local, "conn", None)
            if conn is None or conn.host != parts.netloc:
                conn = _local.conn = http.client.HTTPSConnection(parts.netloc, timeout=30)
            if conn.sock is None:
                conn.connect()
                conn.sock.settimeout(300)  # big responses are slow to arrive once connected
            conn.request("GET", f"{parts.path}?{parts.query}", headers=HEADERS)
            resp = conn.getresponse()
            body = resp.read()
            if resp.status != 200:
                raise OSError(f"HTTP {resp.status}")
            return json.loads(body)
        except (OSError, http.client.HTTPException) as e:
            if getattr(_local, "conn", None) is not None:
                _local.conn.close()
                _local.conn = None
            if attempt == tries - 1:
                raise RuntimeError(f"{url}: {e}") from e
            time.sleep(2 ** attempt)


def cached(url, name):
    """Path to a local copy of url in CACHE, downloading it first if missing."""
    path = os.path.join(CACHE, name)
    if not os.path.exists(path):
        os.makedirs(CACHE, exist_ok=True)
        with open(path + ".part", "wb") as f:
            f.write(fetch(url, timeout=900))
        os.replace(path + ".part", path)  # never leave a half-written file under the real name
    return path
