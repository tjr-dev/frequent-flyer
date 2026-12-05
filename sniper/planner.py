"""Which trip + dates to search today.

A user has a calendar ("availability") and a wishlist of trips:

- a *flexible* trip ("Mexico City, any free weekend, at least 3 nights") is checked across every free weekend
  in its season;
- a *dated* trip ("Oahu, Mar 3 -> Mar 7") is checked on those exact dates.

Each trip+dates is re-checked every few days: more often the more you want the trip, on weekends you've
starred, and when its price swings a lot; less often when it's steady. The day's search budget is what's left
on the SerpApi plan spread evenly over the days until it renews, so the quota lasts the whole month.
"""
from __future__ import annotations

import datetime as dt
import math

WANT_EVERY = {"must": 2, "keen": 4, "maybe": 10}          # days between checks; "paused" = never
WANT_ORDER = {"must": 0, "keen": 1, "maybe": 2}
LEAVE_OFFSET = {"wed": -3, "thu": -2, "fri": -1, "sat": 0}  # relative to the weekend's Saturday
BACK_OFFSET = {"sun": 1, "mon": 2}
HORIZON_DAYS = 240

DEFAULT_AVAILABILITY = {
    "from": None,          # first date you could leave (default: tomorrow)
    "to": None,            # last date you could be back (default: ~8 months out)
    "leave_day": "thu",    # usual departure day for a weekend trip
    "back_day": "sun",     # usual return day
    "weekends": {},        # {"YYYY-MM-DD" (Saturday): "star" | "off"}; anything else is free
    "days_off": [],        # holidays: a Monday/Friday off stretches that weekend by a day
}


def d(s) -> dt.date:
    return s if isinstance(s, dt.date) else dt.date.fromisoformat(str(s)[:10])


def saturday_on_or_after(x: dt.date) -> dt.date:
    return x + dt.timedelta(days=(5 - x.weekday()) % 7)


def weekend_of(out: dt.date, back: dt.date) -> dt.date | None:
    """Saturday of the first weekend a trip touches."""
    s = saturday_on_or_after(out - dt.timedelta(days=1))
    return s if s <= back + dt.timedelta(days=1) and s - dt.timedelta(days=1) <= back else None


def horizon(avail: dict, today: dt.date) -> tuple[dt.date, dt.date]:
    start = max(today + dt.timedelta(days=1), d(avail["from"])) if avail.get("from") else today + dt.timedelta(days=1)
    end = d(avail["to"]) if avail.get("to") else today + dt.timedelta(days=HORIZON_DAYS)
    return start, end


def busy_weekends(trips: list[dict], today: dt.date) -> set[dt.date]:
    """Weekends already taken by dated trips you've marked must-go."""
    out = set()
    for t in trips:
        if t.get("kind") == "dates" and t.get("want") == "must" and t.get("out") and t.get("back"):
            a, b = d(t["out"]), d(t["back"])
            s = saturday_on_or_after(a - dt.timedelta(days=1))
            while s - dt.timedelta(days=1) <= b:
                out.add(s)
                s += dt.timedelta(days=7)
    return out


def windows(trip: dict, avail: dict, today: dt.date, busy: set[dt.date] = frozenset()) -> list[tuple[dt.date, dt.date]]:
    """(out, back) date pairs to check for a trip, soonest first."""
    avail = {**DEFAULT_AVAILABILITY, **(avail or {})}
    if trip.get("kind") == "dates":
        if not (trip.get("out") and trip.get("back")):
            return []
        a, b = d(trip["out"]), d(trip["back"])
        return [(a, b)] if a > today and b >= a else []
    start, end = horizon(avail, today)                       # when you can be away
    season = (d(trip["from"]) if trip.get("from") else None, d(trip["until"]) if trip.get("until") else None)
    off = {k for k, v in (avail.get("weekends") or {}).items() if v == "off"}
    days_off = set(avail.get("days_off") or [])
    min_nights = int(trip.get("min_nights") or 0)
    pairs = []
    s = saturday_on_or_after(start - dt.timedelta(days=7))
    while s <= end + dt.timedelta(days=7):
        in_season = (not season[0] or s + dt.timedelta(days=1) >= season[0]) and (not season[1] or s - dt.timedelta(days=1) <= season[1])
        if in_season and s.isoformat() not in off and s not in busy:
            out = s + dt.timedelta(days=LEAVE_OFFSET.get(avail["leave_day"], -2))
            back = s + dt.timedelta(days=BACK_OFFSET.get(avail["back_day"], 1))
            if avail["back_day"] == "sun" and (s + dt.timedelta(days=2)).isoformat() in days_off:
                back += dt.timedelta(days=1)       # Monday off: come back Monday
            if out == s - dt.timedelta(days=1) and (s - dt.timedelta(days=1)).isoformat() in days_off:
                out -= dt.timedelta(days=1)        # Friday off: leave Thursday
            if (back - out).days < min_nights:
                out = back - dt.timedelta(days=min_nights)  # need more nights: leave earlier
            if out > today and out >= start and back <= end:
                pairs.append((out, back))
        s += dt.timedelta(days=7)
    return pairs


def slot_key(trip_id, out, back) -> str:
    return f"{trip_id}|{d(out).isoformat()}|{d(back).isoformat()}"


def volatility(prices: list[float], typical: tuple | None) -> str | None:
    """'volatile', 'stable' or None. Prices we've seen first (3+), then Google's 'usual' range."""
    if len(prices) >= 3 and min(prices) > 0:
        swing = (max(prices) - min(prices)) / min(prices)
        if swing >= 0.15:
            return "volatile"
        if swing <= 0.05:
            return "stable"
    if typical and typical[0] and typical[1]:
        spread = (typical[1] - typical[0]) / typical[0]
        if spread >= 0.8:
            return "volatile"
        if spread <= 0.35:
            return "stable"
    return None


def interval(trip: dict, window, avail: dict, hist: dict | None, n_windows: int = 1) -> float:
    """Target days between checks of one trip + dates."""
    days = WANT_EVERY.get(trip.get("want", "keen"), 4) * max(n_windows, 1)  # a flexible trip shares its rate
    stars = {k for k, v in ((avail or {}).get("weekends") or {}).items() if v == "star"}
    if stars:
        s = weekend_of(*window)
        days *= 0.4 if s and s.isoformat() in stars else 1.5
    hist = hist or {}
    v = volatility(hist.get("prices") or [], hist.get("typical"))
    days *= {"volatile": 0.6, "stable": 1.5}.get(v, 1)
    return max(days, 1.0)


def plan(trips: list[dict], avail: dict, history: dict, today: dt.date, budget: int) -> list[tuple[dict, tuple]]:
    """What to search today: never-checked first, then most overdue for its interval. Never twice in a day.

    history: {slot_key: {"last": date, "prices": [...], "typical": (lo, hi)}}
    """
    busy = busy_weekends(trips, today)
    due = []
    for t in trips:
        if t.get("want") == "paused":
            continue
        ws = windows(t, avail, today, busy)
        n = len(ws) if t.get("kind") != "dates" else 1
        for w in ws:
            h = history.get(slot_key(t["id"], *w)) or {}
            last = d(h["last"]) if h.get("last") else None
            if last == today:
                continue
            score = 99.0 if last is None else (today - last).days / interval(t, w, avail, h, n)
            due.append((-score, WANT_ORDER.get(t.get("want"), 1), w[0], str(t["id"]), t, w))
    due.sort(key=lambda x: x[:4])
    return [(t, w) for *_, t, w in due[:max(budget, 0)]]


def run_budget(left: int | None, renews, today: dt.date, reserve: int = 15, cap: int = 12) -> int:
    """Searches for today's run: what's left on the plan (minus a reserve) spread over the days until it renews."""
    if left is None:
        return min(cap, 3)
    renews = d(renews) if renews else None
    if not renews or renews <= today:
        renews = (today.replace(day=1) + dt.timedelta(days=32)).replace(day=1)
    days = max((renews - today).days, 1)
    return max(0, min(cap, math.ceil((left - reserve) / days)))
