"""Running checks: one user's daily run, and the background scheduler that starts them."""
from __future__ import annotations

import datetime as dt
import threading
import time
import traceback

from . import config, db, flights, notify, planner, security

REALERT_DROP = 15   # $ further drop before alerting again on the same trip + dates
EXTRA_RUN = 3       # searches for a "check now" after today's run already happened

DEFAULT_SETTINGS = {
    "hub": "",
    "hub_name": "",
    "currency": "USD",
    "theme": "midnight",
    "ntfy": {"server": "https://ntfy.sh", "topic": ""},
    "prefs": dict(flights.DEFAULT_PREFS),
    "availability": dict(planner.DEFAULT_AVAILABILITY),
    "budget": {"reserve": 15, "cap": 12},
}

_locks: dict[int, threading.Lock] = {}
_locks_guard = threading.Lock()


def settings_of(row) -> dict:
    s = db.loads(row["settings"], {}) or {}
    out = {k: (dict(v) if isinstance(v, dict) else v) for k, v in DEFAULT_SETTINGS.items()}
    for k, v in s.items():
        out[k] = {**out[k], **v} if isinstance(out.get(k), dict) and isinstance(v, dict) else v
    return out


def trips_of(c, user_id) -> list[dict]:
    rows = c.execute("SELECT id, data FROM trips WHERE user_id=? ORDER BY id", (user_id,)).fetchall()
    return [{**db.loads(r["data"], {}), "id": r["id"]} for r in rows]


def history_of(c, user_id) -> dict:
    """{slot_key: {"last": date, "prices": [...last 8], "typical": (lo, hi), "low": min}}"""
    hist: dict = {}
    for r in c.execute("SELECT trip_id, out, back, checked, price, typical_lo, typical_hi FROM prices "
                       "WHERE user_id=? ORDER BY at", (user_id,)):
        h = hist.setdefault(planner.slot_key(r["trip_id"], r["out"], r["back"]), {"prices": []})
        h["last"] = r["checked"]
        if r["price"] is not None:
            h["prices"] = (h["prices"] + [r["price"]])[-8:]
            h["low"] = min(h.get("low", r["price"]), r["price"])
        if r["typical_lo"]:
            h["typical"] = (r["typical_lo"], r["typical_hi"])
    return hist


def fmt_dates(a: dt.date, b: dt.date) -> str:
    f = lambda x: x.strftime("%a %b ") + str(x.day)
    return f"{f(a)} → {f(b)}"


def refresh_quota(user_id: int, key: str, strict: bool = False) -> dict | None:
    """Fetch the account's searches left (free). strict: raise flights.Offline if SerpApi can't be reached."""
    try:
        q = flights.account(key)
    except Exception as e:
        if strict and flights.network_error(e):
            raise flights.Offline(f"couldn't reach SerpApi ({getattr(e, 'reason', None) or e})") from e
        return None
    q["at"] = dt.datetime.now().isoformat(timespec="seconds")
    with db.conn() as c:
        c.execute("UPDATE users SET quota=? WHERE id=?", (db.dumps(q), user_id))
    return q


def run_user(user_id: int, kind: str = "daily", today: dt.date | None = None, log=print) -> dict:
    """Search what's due for one user, record prices, send alerts. Returns a summary."""
    with _locks_guard:
        lock = _locks.setdefault(user_id, threading.Lock())
    if not lock.acquire(blocking=False):
        return {"skipped": "a check is already running"}
    try:
        return _run(user_id, kind, today or dt.date.today(), log)
    finally:
        lock.release()


def _run(user_id, kind, today, log):
    with db.conn() as c:
        u = c.execute("SELECT * FROM users WHERE id=?", (user_id,)).fetchone()
        trips, hist = trips_of(c, user_id), history_of(c, user_id)
    st = settings_of(u)
    key = security.decrypt(u["serp_key"])
    summary = {"kind": kind, "searches": 0, "alerts": 0, "budget": 0, "lines": [], "error": None}

    def finish():
        with db.conn() as c:
            c.execute("INSERT INTO runs (user_id, at, kind, budget, searches, alerts, lines, error) VALUES (?,?,?,?,?,?,?,?)",
                      (user_id, dt.datetime.now().isoformat(timespec="seconds"), kind, summary["budget"],
                       summary["searches"], summary["alerts"], db.dumps(summary["lines"]), summary["error"]))
        return summary

    if not key or not st["hub"]:
        summary["error"] = "Add your SerpApi key and hub airport in Settings first."
        if kind == "daily":
            with db.conn() as c:
                c.execute("UPDATE users SET last_run=? WHERE id=?", (today.isoformat(), user_id))
        return finish()
    try:
        quota = refresh_quota(user_id, key, strict=True)
    except flights.Offline as e:
        # Typically just after waking up, before Wi-Fi is back. Don't count the day; the scheduler retries in minutes.
        log(f"  ! {e}")
        summary["error"] = "Couldn't reach SerpApi. Will try again soon."
        return summary if kind == "daily" else finish()
    first_today = u["last_run"] != today.isoformat()
    if kind == "daily" or first_today:
        budget = planner.run_budget(quota and quota["left"], quota and quota["renews"], today,
                                    int(st["budget"]["reserve"]), int(st["budget"]["cap"]))
        with db.conn() as c:
            c.execute("UPDATE users SET last_run=? WHERE id=?", (today.isoformat(), user_id))
    else:
        left = quota["left"] if quota and quota["left"] is not None else EXTRA_RUN
        budget = max(0, min(EXTRA_RUN, left - int(st["budget"]["reserve"])))
    summary["budget"] = budget
    picks = planner.plan(trips, st["availability"], hist, today, budget)
    prefs, hub, cur = st["prefs"], st["hub"], st["currency"] or "USD"
    found = []
    for t, (a, b) in picks:
        try:
            res, origin = flights.search_hub(key, hub, t["to"], a, b, int(prefs["max_stops"]), cur)
            s = flights.summarize(res, prefs)
        except flights.NoResults as e:
            summary["lines"].append({"trip": t["name"], "out": a.isoformat(), "back": b.isoformat(), "error": str(e)})
            continue
        except flights.Offline as e:
            log(f"  ! {e}; stopping this run")
            summary["error"] = "Couldn't reach SerpApi. Will try again soon."
            if kind == "daily" and not summary["searches"]:
                with db.conn() as c:  # nothing was checked: let the scheduler try again in a few minutes
                    c.execute("UPDATE users SET last_run=? WHERE id=?", (u["last_run"], user_id))
            break
        except Exception as e:
            log(f"  ! {t['name']} {a}: {e}")
            summary["lines"].append({"trip": t["name"], "out": a.isoformat(), "back": b.isoformat(), "error": "search failed"})
            continue
        summary["searches"] += 1
        now = dt.datetime.now().isoformat(timespec="seconds")
        with db.conn() as c:
            c.execute("INSERT INTO prices (user_id, trip_id, out, back, checked, at, origin, price, airline, stops, minutes, level,"
                      " typical_lo, typical_hi, cheapest, cheapest_airline, url, reasonable) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)",
                      (user_id, t["id"], a.isoformat(), b.isoformat(), today.isoformat(), now, origin, s["price"], s["airline"],
                       s["stops"], s["minutes"], s["level"], s["typical_lo"], s["typical_hi"], s["cheapest"],
                       s["cheapest_airline"], s["url"], None if s["reasonable"] is None else int(s["reasonable"])))
            line = {"trip": t["name"], "to": t["to"], "out": a.isoformat(), "back": b.isoformat(), "price": s["price"],
                    "airline": s["airline"], "level": s["level"], "target": t.get("target"), "deal": False}
            if flights.is_deal(t.get("target"), s):
                last = c.execute("SELECT price FROM alerts WHERE user_id=? AND trip_id=? AND out=? AND back=?",
                                 (user_id, t["id"], a.isoformat(), b.isoformat())).fetchone()
                line["deal"] = True
                if last is None or s["price"] <= last["price"] - REALERT_DROP:
                    c.execute("INSERT OR REPLACE INTO alerts VALUES (?,?,?,?,?,?)",
                              (user_id, t["id"], a.isoformat(), b.isoformat(), s["price"], now))
                    found.append((t, a, b, s))
            summary["lines"].append(line)

    topic = (st["ntfy"].get("topic") or "").strip()
    for t, a, b, s in found:
        target = t.get("target")
        low = min(x for x in (s["price"], s["cheapest"]) if x is not None)
        under = target is not None and low <= target
        why = f"under your ${target:g} target" if under else "Google rates it low"
        stops = None if s["stops"] is None else ("nonstop" if s["stops"] == 0 else f"{s['stops']} stop" + ("s" if s["stops"] > 1 else ""))
        body = f"{fmt_dates(a, b)} round trip from {hub.split(',')[0]}: ${s['price']:g} ({why})."
        extra = " · ".join(x for x in (s["airline"], stops) if x)
        if extra:
            body += f"\n{extra}"
        if s["cheapest"] is not None:
            body += f"\nCheapest: ${s['cheapest']:g} on {s['cheapest_airline']}"
        if s["typical_lo"]:
            body += f"\nUsually ${s['typical_lo']:g}–{s['typical_hi']:g}"
        if topic:
            try:
                notify.send(st["ntfy"].get("server"), topic, f"✈ {t['name']} ${s['price']:g}", body, s["url"], high=under)
                summary["alerts"] += 1
            except Exception as e:
                log(f"  ! couldn't send alert: {e}")
    if summary["searches"]:
        refresh_quota(user_id, key)
    return finish()


def scheduler(stop: threading.Event, every: int = 300, log=print) -> None:
    """Once a day after FLYER_RUN_HOUR (server time), run everyone who has a key and hasn't run today."""
    while not stop.is_set():
        try:
            now = dt.datetime.now()
            if now.hour >= config.RUN_HOUR:
                today = now.date().isoformat()
                with db.conn() as c:
                    ids = [r["id"] for r in c.execute(
                        "SELECT id FROM users WHERE serp_key IS NOT NULL AND (last_run IS NULL OR last_run < ?)", (today,))]
                for uid in ids:
                    if stop.is_set():
                        break
                    s = run_user(uid, "daily", log=log)
                    log(f"[flyer] user {uid}: {s.get('searches', 0)} searches, {s.get('alerts', 0)} alerts"
                        + (f" ({s['error']})" if s.get("error") else ""))
        except Exception:
            log(traceback.format_exc())
        stop.wait(every)
