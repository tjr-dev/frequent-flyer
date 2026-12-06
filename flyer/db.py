"""SQLite storage. One file in the data folder; back it up by copying it."""
from __future__ import annotations

import json
import sqlite3
from contextlib import contextmanager

from . import config

SCHEMA = """
CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY, username TEXT UNIQUE NOT NULL COLLATE NOCASE, pw TEXT NOT NULL, created TEXT NOT NULL,
  settings TEXT NOT NULL DEFAULT '{}', serp_key TEXT, quota TEXT, last_run TEXT
);
CREATE TABLE IF NOT EXISTS sessions (token TEXT PRIMARY KEY, user_id INTEGER NOT NULL, expires TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS trips (id INTEGER PRIMARY KEY, user_id INTEGER NOT NULL, data TEXT NOT NULL, created TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS prices (
  id INTEGER PRIMARY KEY, user_id INTEGER NOT NULL, trip_id INTEGER NOT NULL, out TEXT NOT NULL, back TEXT NOT NULL,
  checked TEXT NOT NULL, at TEXT NOT NULL, origin TEXT, price REAL, airline TEXT, stops INTEGER, minutes INTEGER,
  level TEXT, typical_lo REAL, typical_hi REAL, cheapest REAL, cheapest_airline TEXT, url TEXT, reasonable INTEGER
);
CREATE INDEX IF NOT EXISTS prices_slot ON prices (user_id, trip_id, out, back, at);
CREATE TABLE IF NOT EXISTS alerts (
  user_id INTEGER NOT NULL, trip_id INTEGER NOT NULL, out TEXT NOT NULL, back TEXT NOT NULL, price REAL NOT NULL, at TEXT NOT NULL,
  PRIMARY KEY (user_id, trip_id, out, back)
);
CREATE TABLE IF NOT EXISTS runs (
  id INTEGER PRIMARY KEY, user_id INTEGER NOT NULL, at TEXT NOT NULL, kind TEXT, budget INTEGER, searches INTEGER,
  alerts INTEGER, lines TEXT, error TEXT
);
"""


def init() -> None:
    config.migrate_legacy()
    config.DATA.mkdir(parents=True, exist_ok=True)
    with conn() as c:
        c.executescript(SCHEMA)


@contextmanager
def conn():
    c = sqlite3.connect(config.DB_PATH, timeout=30)
    c.row_factory = sqlite3.Row
    c.execute("PRAGMA journal_mode=WAL")
    c.execute("PRAGMA foreign_keys=ON")
    try:
        yield c
        c.commit()
    finally:
        c.close()


def loads(s, default=None):
    try:
        return json.loads(s) if s else default
    except ValueError:
        return default


def dumps(o) -> str:
    return json.dumps(o, separators=(",", ":"), sort_keys=True)
