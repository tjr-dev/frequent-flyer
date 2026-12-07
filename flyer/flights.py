"""Google Flights through SerpApi: search, pick the fare worth reporting, check the account's quota."""
from __future__ import annotations

import datetime as dt
import json
import socket
import ssl
import time
import urllib.error
import urllib.parse
import urllib.request

SERP = "https://serpapi.com"
UA = {"User-Agent": "frequent-flyer"}

try:  # python.org builds on macOS ship without CA certificates
    import certifi
    _CTX = ssl.create_default_context(cafile=certifi.where())
except Exception:  # pragma: no cover
    _CTX = ssl.create_default_context()


class NoResults(RuntimeError):
    """SerpApi answered with an error body (HTTP 200), e.g. "Google Flights hasn't returned any results". Not billed."""


class Offline(RuntimeError):
    """SerpApi couldn't be reached (no network, e.g. just after waking from sleep, or it kept timing out)."""


RETRY_WAITS = (5, 20, 45)  # seconds between tries when SerpApi times out or the network is down


def network_error(e: BaseException) -> bool:
    if isinstance(e, urllib.error.HTTPError):
        return e.code >= 500
    return isinstance(e, (urllib.error.URLError, socket.timeout, TimeoutError, ConnectionError))


def get_json(url: str, timeout: int = 60) -> dict:
    try:
        with urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=timeout, context=_CTX) as r:
            return json.loads(r.read().decode())
    except urllib.error.HTTPError as e:
        # A bad key (401) or an empty account (429) comes back as an HTTP error with {"error": "..."}: surface that message.
        try:
            body = json.loads(e.read().decode())
        except Exception:
            raise e
        if isinstance(body, dict) and body.get("error"):
            return body
        raise


def account(key: str) -> dict:
    """{'left': int, 'renews': 'YYYY-MM-DD' | None, 'plan': str, 'per_month': int}. Free: doesn't use a search."""
    acc = get_json(f"{SERP}/account.json?" + urllib.parse.urlencode({"api_key": key}), timeout=30)
    if acc.get("error"):
        raise ValueError(acc["error"])
    left = acc.get("total_searches_left", acc.get("plan_searches_left"))
    return {"left": int(left) if left is not None else None, "renews": acc.get("plan_renewal_date"),
            "plan": acc.get("plan_name"), "per_month": acc.get("searches_per_month")}


def search(key: str, origin: str, dest: str, out: dt.date, back: dt.date, max_stops: int | None = None,
           currency: str = "USD") -> dict:
    q = {"engine": "google_flights", "departure_id": origin, "arrival_id": dest,
         "outbound_date": out.isoformat(), "return_date": back.isoformat(), "type": "1",
         "currency": currency, "hl": "en", "gl": "us", "adults": "1", "api_key": key}
    if max_stops is not None and 0 <= max_stops <= 2:
        q["stops"] = str(max_stops + 1)  # SerpApi: 1 nonstop, 2 = at most 1 stop, 3 = at most 2 stops (each way)
    url = f"{SERP}/search.json?" + urllib.parse.urlencode(q)
    # SerpApi keeps finishing a search after we stop waiting and caches it for an hour; cached results are free,
    # so retrying the same query after a timeout doesn't use another search.
    for wait in RETRY_WAITS + (None,):
        try:
            res = get_json(url, timeout=90)
            break
        except Exception as e:
            if not network_error(e):
                raise
            if wait is None:
                raise Offline(f"couldn't reach SerpApi ({getattr(e, 'reason', None) or e})") from e
            time.sleep(wait)
    if res.get("error"):
        raise NoResults(res["error"])
    return res


def search_hub(key: str, hub: str, dest: str, out: dt.date, back: dt.date, max_stops=None, currency="USD"):
    """Search from all hub airports; if Google returns nothing for the combination (it happens, e.g. 4 LA airports x NYC),
    retry from the first hub airport alone. Returns (result, origin used)."""
    try:
        return search(key, hub, dest, out, back, max_stops, currency), hub
    except NoResults:
        if "," not in hub:
            raise
        first = hub.split(",")[0]
        return search(key, first, dest, out, back, max_stops, currency), first


DEFAULT_PREFS = {
    "max_stops": 1,            # each way
    "max_layover_hours": 6,    # and never overnight
    "prefer_airline": "",      # e.g. "American" if you have status
    "prefer_within": 30,       # take it if within $30 ...
    "prefer_within_pct": 10,   # ... or 10% of the cheapest, whichever is more
}


def _airline(f: dict) -> str:
    return ", ".join(dict.fromkeys(l.get("airline", "") for l in f.get("flights") or [] if l.get("airline")))


def _reasonable(f: dict, prefs: dict) -> bool:
    legs, lays = f.get("flights") or [], f.get("layovers") or []
    if len(legs) - 1 > int(prefs["max_stops"]):
        return False
    cap = float(prefs["max_layover_hours"]) * 60
    return all(not l.get("overnight") and (l.get("duration") or 0) <= cap for l in lays)


def summarize(res: dict, prefs: dict | None = None) -> dict:
    """The fare to report: cheapest reasonable itinerary, or the preferred airline if it's about as cheap."""
    prefs = {**DEFAULT_PREFS, **(prefs or {})}
    flights = (res.get("best_flights") or []) + (res.get("other_flights") or [])
    priced = [f for f in flights if isinstance(f.get("price"), (int, float))]
    ok = [f for f in priced if _reasonable(f, prefs)]
    pool = ok or priced
    cheapest = min(pool, key=lambda f: f["price"]) if pool else None
    best = cheapest
    pa = (prefs.get("prefer_airline") or "").strip().lower()
    if cheapest and pa:
        mine = [f for f in pool if f.get("flights") and all((l.get("airline") or "").lower() == pa for l in f["flights"])]
        if mine:
            m = min(mine, key=lambda f: f["price"])
            slack = max(float(prefs["prefer_within"]), cheapest["price"] * float(prefs["prefer_within_pct"]) / 100)
            if m["price"] <= cheapest["price"] + slack:
                best = m
    pi = res.get("price_insights") or {}
    legs = (best or {}).get("flights") or []
    typ = pi.get("typical_price_range") or [None, None]
    s = {
        "price": best["price"] if best else pi.get("lowest_price"),
        "airline": _airline(best) if best else None,
        "stops": max(len(legs) - 1, 0) if legs else None,
        "minutes": (best or {}).get("total_duration"),
        "level": pi.get("price_level"),
        "typical_lo": typ[0], "typical_hi": typ[1],
        "reasonable": (bool(ok) if priced else None),
        "url": (res.get("search_metadata") or {}).get("google_flights_url"),
        "cheapest": None, "cheapest_airline": None,
    }
    if best is not cheapest:
        s["cheapest"], s["cheapest_airline"] = cheapest["price"], _airline(cheapest)
    return s


def is_deal(target: float | None, s: dict) -> bool:
    if s.get("price") is None or s.get("reasonable") is False:
        return False
    low = min(x for x in (s["price"], s.get("cheapest")) if x is not None)
    return (target is not None and low <= target) or s.get("level") == "low"
