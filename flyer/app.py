"""Web app: JSON API under /api, the single-page GUI at /."""
from __future__ import annotations

import datetime as dt
import re
import secrets
import threading
from pathlib import Path
from typing import Literal, Optional

from fastapi import Depends, FastAPI, HTTPException, Request, Response
from fastapi.responses import FileResponse, JSONResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field

from . import __version__, config, db, flights, notify, planner, runner, security

STATIC = Path(__file__).resolve().parent / "static"
COOKIE = "flyer_session"
SESSION_DAYS = 60
IATA = re.compile(r"^[A-Z]{3}(,[A-Z]{3}){0,6}$")
USERNAME = re.compile(r"^[a-zA-Z0-9_.-]{3,32}$")
TOPIC = re.compile(r"^[A-Za-z0-9_-]{1,64}$")

app = FastAPI(title="Frequent Flyer", docs_url=None, redoc_url=None)
app.mount("/static", StaticFiles(directory=STATIC), name="static")


@app.middleware("http")
async def csrf_and_headers(request: Request, call_next):
    # Desktop mode has no sign-in, so only answer to our own address (blocks DNS-rebinding pages).
    if config.LOCAL and request.headers.get("host", "").split(":")[0] not in ("127.0.0.1", "localhost"):
        return JSONResponse({"detail": "Wrong host"}, status_code=403)
    # Mutating API calls must carry a custom header, which a cross-site form or image can't send.
    if request.url.path.startswith("/api/") and request.method not in ("GET", "HEAD") and request.headers.get("x-flyer") != "1":
        return JSONResponse({"detail": "Missing X-Flyer header"}, status_code=403)
    resp = await call_next(request)
    resp.headers["X-Content-Type-Options"] = "nosniff"
    resp.headers["Referrer-Policy"] = "same-origin"
    resp.headers["X-Frame-Options"] = "DENY"
    return resp


# ---------- helpers ----------
def airports(s: str | None, field: str) -> str:
    v = re.sub(r"[\s;/]+", ",", (s or "").upper()).strip(",")
    v = re.sub(r",+", ",", v)
    if not IATA.match(v):
        raise HTTPException(422, f"{field}: use 3-letter airport codes separated by commas, e.g. LAX,BUR")
    return v


def date_or_none(s, field):
    if s in (None, ""):
        return None
    try:
        return dt.date.fromisoformat(str(s)[:10]).isoformat()
    except ValueError:
        raise HTTPException(422, f"{field}: not a date")


def local_user() -> dict:
    """Desktop mode: the one person using this computer, created on first visit."""
    with db.conn() as c:
        row = c.execute("SELECT * FROM users ORDER BY id LIMIT 1").fetchone()
        if not row:
            st = {"ntfy": {"server": "https://ntfy.sh", "topic": "flyer-" + secrets.token_hex(6)}}
            c.execute("INSERT INTO users (username, pw, created, settings) VALUES (?,?,?,?)",
                      ("me", security.hash_password(secrets.token_urlsafe(24)), dt.datetime.now().isoformat(), db.dumps(st)))
            row = c.execute("SELECT * FROM users ORDER BY id LIMIT 1").fetchone()
    return dict(row)


def current_user(request: Request) -> dict:
    if config.LOCAL:
        return local_user()
    tok = request.cookies.get(COOKIE)
    if tok:
        with db.conn() as c:
            row = c.execute("SELECT u.* FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.token=? AND s.expires > ?",
                            (security.token_hash(tok), dt.datetime.now().isoformat())).fetchone()
        if row:
            return dict(row)
    raise HTTPException(401, "Sign in first")


def start_session(resp: Response, user_id: int):
    tok, h = security.new_token()
    with db.conn() as c:
        c.execute("DELETE FROM sessions WHERE expires < ?", (dt.datetime.now().isoformat(),))
        c.execute("INSERT INTO sessions VALUES (?,?,?)",
                  (h, user_id, (dt.datetime.now() + dt.timedelta(days=SESSION_DAYS)).isoformat()))
    resp.set_cookie(COOKIE, tok, max_age=SESSION_DAYS * 86400, httponly=True, samesite="lax", secure=config.SECURE_COOKIES)


def me_payload(u: dict) -> dict:
    st = runner.settings_of(u)
    key = security.decrypt(u.get("serp_key"))
    return {
        "username": u["username"], "settings": st,
        "key": {"set": bool(key), "last4": key[-4:] if key else None},
        "quota": db.loads(u.get("quota")),
        "last_run": u.get("last_run"),
        "run_hour": config.RUN_HOUR,
        "invite_required": bool(config.INVITE_CODE),
        "local": config.LOCAL,
        "version": __version__,
    }


# ---------- accounts ----------
class Creds(BaseModel):
    username: str = Field(max_length=64)
    password: str = Field(max_length=256)
    invite: Optional[str] = Field(default=None, max_length=128)


@app.get("/api/config")
def public_config():
    return {"invite_required": bool(config.INVITE_CODE), "local": config.LOCAL}


@app.post("/api/signup")
def signup(body: Creds, resp: Response):
    if config.INVITE_CODE and not secrets.compare_digest((body.invite or "").strip(), config.INVITE_CODE):
        raise HTTPException(403, "That invite code isn't right. Ask whoever runs this Frequent Flyer server.")
    if not USERNAME.match(body.username):
        raise HTTPException(422, "Username: 3–32 letters, numbers, dots, dashes or underscores.")
    if len(body.password) < 8:
        raise HTTPException(422, "Password: at least 8 characters.")
    st = {"ntfy": {"server": "https://ntfy.sh", "topic": "flyer-" + secrets.token_hex(6)}}
    try:
        with db.conn() as c:
            cur = c.execute("INSERT INTO users (username, pw, created, settings) VALUES (?,?,?,?)",
                            (body.username, security.hash_password(body.password), dt.datetime.now().isoformat(), db.dumps(st)))
            uid = cur.lastrowid
    except Exception:
        raise HTTPException(409, "That username is taken.")
    start_session(resp, uid)
    return {"ok": True}


@app.post("/api/login")
def login(body: Creds, resp: Response):
    with db.conn() as c:
        u = c.execute("SELECT id, pw FROM users WHERE username=?", (body.username,)).fetchone()
    if not u or not security.check_password(body.password, u["pw"]):
        raise HTTPException(401, "Wrong username or password.")
    start_session(resp, u["id"])
    return {"ok": True}


@app.post("/api/logout")
def logout(request: Request, resp: Response):
    tok = request.cookies.get(COOKIE)
    if tok:
        with db.conn() as c:
            c.execute("DELETE FROM sessions WHERE token=?", (security.token_hash(tok),))
    resp.delete_cookie(COOKIE)
    return {"ok": True}


@app.get("/api/me")
def me(u=Depends(current_user)):
    return me_payload(u)


# ---------- settings ----------
THEMES = ("midnight", "black", "light", "system")


class SettingsIn(BaseModel):
    hub: Optional[str] = None
    hub_name: Optional[str] = Field(default=None, max_length=80)
    theme: Optional[str] = None
    currency: Optional[str] = None
    ntfy: Optional[dict] = None
    prefs: Optional[dict] = None
    availability: Optional[dict] = None
    budget: Optional[dict] = None


@app.put("/api/settings")
def save_settings(body: SettingsIn, u=Depends(current_user)):
    st = runner.settings_of(u)
    if body.hub is not None:
        st["hub"] = airports(body.hub, "Home airports")
    if body.hub_name is not None:
        st["hub_name"] = body.hub_name.strip()
    if body.theme is not None:
        if body.theme not in THEMES:
            raise HTTPException(422, "Theme: " + ", ".join(THEMES))
        st["theme"] = body.theme
    if body.currency is not None:
        cur = body.currency.strip().upper()
        if not re.match(r"^[A-Z]{3}$", cur):
            raise HTTPException(422, "Currency: a 3-letter code like USD")
        st["currency"] = cur
    if body.ntfy is not None:
        server = str(body.ntfy.get("server") or "https://ntfy.sh").strip().rstrip("/")
        topic = str(body.ntfy.get("topic") or "").strip()
        if not re.match(r"^https?://[^\s/]+(/[^\s]*)?$", server):
            raise HTTPException(422, "ntfy server: a URL like https://ntfy.sh")
        if topic and not TOPIC.match(topic):
            raise HTTPException(422, "Topic: letters, numbers, dashes and underscores only")
        same = server == st["ntfy"].get("server") and topic == st["ntfy"].get("topic")
        st["ntfy"] = {"server": server, "topic": topic, "tested": bool(same and st["ntfy"].get("tested"))}
    if body.prefs is not None:
        p = {**st["prefs"], **body.prefs}
        try:
            p = {"max_stops": max(0, min(2, int(p["max_stops"]))),
                 "max_layover_hours": max(1.0, min(24.0, float(p["max_layover_hours"]))),
                 "prefer_airline": str(p.get("prefer_airline") or "").strip()[:40],
                 "prefer_within": max(0.0, float(p["prefer_within"])),
                 "prefer_within_pct": max(0.0, min(100.0, float(p["prefer_within_pct"])))}
        except (TypeError, ValueError):
            raise HTTPException(422, "Preferences: numbers only")
        st["prefs"] = p
    if body.availability is not None:
        a = {**st["availability"], **body.availability}
        if a.get("leave_day") not in planner.LEAVE_OFFSET or a.get("back_day") not in planner.BACK_OFFSET:
            raise HTTPException(422, "Pick a leave day (Wed–Sat) and a back day (Sun or Mon)")
        a["from"], a["to"] = date_or_none(a.get("from"), "From"), date_or_none(a.get("to"), "To")
        wk = {}
        for k, v in (a.get("weekends") or {}).items():
            if v in ("star", "off"):
                k = date_or_none(k, "Weekend")
                if dt.date.fromisoformat(k).weekday() != 5:
                    raise HTTPException(422, "Weekends are keyed by their Saturday")
                wk[k] = v
        a["weekends"] = wk
        a["days_off"] = sorted({date_or_none(x, "Day off") for x in (a.get("days_off") or []) if x})
        st["availability"] = {k: a[k] for k in planner.DEFAULT_AVAILABILITY}
    if body.budget is not None:
        try:
            st["budget"] = {"reserve": max(0, int(body.budget.get("reserve", st["budget"]["reserve"]))),
                            "cap": max(1, min(50, int(body.budget.get("cap", st["budget"]["cap"]))))}
        except (TypeError, ValueError):
            raise HTTPException(422, "Budget: whole numbers")
    with db.conn() as c:
        c.execute("UPDATE users SET settings=? WHERE id=?", (db.dumps(st), u["id"]))
        u = dict(c.execute("SELECT * FROM users WHERE id=?", (u["id"],)).fetchone())
    return me_payload(u)


class KeyIn(BaseModel):
    key: str = Field(max_length=200)


@app.put("/api/key")
def save_key(body: KeyIn, u=Depends(current_user)):
    key = body.key.strip()
    if not re.match(r"^[A-Za-z0-9]{20,128}$", key):
        raise HTTPException(422, "That doesn't look like a SerpApi key (copy it from serpapi.com → Api Key).")
    try:
        q = flights.account(key)
    except ValueError as e:
        raise HTTPException(422, f"SerpApi says: {e}")
    except Exception:
        raise HTTPException(502, "Couldn't reach SerpApi to check the key. Try again in a minute.")
    q["at"] = dt.datetime.now().isoformat(timespec="seconds")
    with db.conn() as c:
        c.execute("UPDATE users SET serp_key=?, quota=? WHERE id=?", (security.encrypt(key), db.dumps(q), u["id"]))
        u = dict(c.execute("SELECT * FROM users WHERE id=?", (u["id"],)).fetchone())
    return me_payload(u)


@app.delete("/api/key")
def delete_key(u=Depends(current_user)):
    with db.conn() as c:
        c.execute("UPDATE users SET serp_key=NULL, quota=NULL WHERE id=?", (u["id"],))
        u = dict(c.execute("SELECT * FROM users WHERE id=?", (u["id"],)).fetchone())
    return me_payload(u)


@app.post("/api/quota")
def quota(u=Depends(current_user)):
    key = security.decrypt(u.get("serp_key"))
    if not key:
        raise HTTPException(400, "No SerpApi key yet")
    q = runner.refresh_quota(u["id"], key)
    if q is None:
        raise HTTPException(502, "Couldn't reach SerpApi")
    return q


@app.post("/api/test-alert")
def test_alert(u=Depends(current_user)):
    st = runner.settings_of(u)
    if not st["ntfy"].get("topic"):
        raise HTTPException(400, "Set a topic first")
    try:
        notify.send(st["ntfy"]["server"], st["ntfy"]["topic"], "Frequent Flyer",
                    "Alerts are working. You'll hear from me when a fare is worth grabbing.")
    except Exception as e:
        raise HTTPException(502, f"Couldn't send: {e}")
    st["ntfy"]["tested"] = True
    with db.conn() as c:
        c.execute("UPDATE users SET settings=? WHERE id=?", (db.dumps(st), u["id"]))
    return {"ok": True}


# ---------- trips ----------
class TripIn(BaseModel):
    name: str = Field(min_length=1, max_length=60)
    to: str = Field(max_length=80)
    kind: Literal["flex", "dates"] = "flex"
    out: Optional[str] = None
    back: Optional[str] = None
    from_: Optional[str] = Field(default=None, alias="from")
    until: Optional[str] = None
    min_nights: Optional[int] = Field(default=None, ge=0, le=30)
    target: Optional[float] = Field(default=None, ge=0, le=100000)
    want: Literal["must", "keen", "maybe", "paused"] = "keen"
    notes: Optional[str] = Field(default=None, max_length=500)


def clean_trip(t: TripIn) -> dict:
    data = {"name": t.name.strip(), "to": airports(t.to, "Destination"), "kind": t.kind, "want": t.want,
            "target": t.target, "notes": (t.notes or "").strip() or None}
    if t.kind == "dates":
        out, back = date_or_none(t.out, "Depart"), date_or_none(t.back, "Return")
        if not out or not back or back < out:
            raise HTTPException(422, "Specific dates: pick a departure and a return on or after it")
        data.update(out=out, back=back)
    else:
        data.update({"from": date_or_none(t.from_, "Season start"), "until": date_or_none(t.until, "Season end"),
                     "min_nights": t.min_nights or 0})
    return data


@app.get("/api/trips")
def list_trips(u=Depends(current_user)):
    with db.conn() as c:
        return runner.trips_of(c, u["id"])


@app.post("/api/trips")
def add_trip(body: TripIn, u=Depends(current_user)):
    data = clean_trip(body)
    with db.conn() as c:
        if c.execute("SELECT COUNT(*) FROM trips WHERE user_id=?", (u["id"],)).fetchone()[0] >= 100:
            raise HTTPException(422, "That's a lot of trips. Delete a few first.")
        cur = c.execute("INSERT INTO trips (user_id, data, created) VALUES (?,?,?)",
                        (u["id"], db.dumps(data), dt.datetime.now().isoformat()))
        return {**data, "id": cur.lastrowid}


@app.put("/api/trips/{trip_id}")
def edit_trip(trip_id: int, body: TripIn, u=Depends(current_user)):
    data = clean_trip(body)
    with db.conn() as c:
        if not c.execute("UPDATE trips SET data=? WHERE id=? AND user_id=?", (db.dumps(data), trip_id, u["id"])).rowcount:
            raise HTTPException(404, "No such trip")
    return {**data, "id": trip_id}


@app.delete("/api/trips/{trip_id}")
def delete_trip(trip_id: int, u=Depends(current_user)):
    with db.conn() as c:
        c.execute("DELETE FROM trips WHERE id=? AND user_id=?", (trip_id, u["id"]))
        c.execute("DELETE FROM prices WHERE trip_id=? AND user_id=?", (trip_id, u["id"]))
        c.execute("DELETE FROM alerts WHERE trip_id=? AND user_id=?", (trip_id, u["id"]))
    return {"ok": True}


# ---------- board ----------
@app.get("/api/board")
def board(u=Depends(current_user)):
    today = dt.date.today()
    st = runner.settings_of(u)
    with db.conn() as c:
        trips = {t["id"]: t for t in runner.trips_of(c, u["id"])}
        hist = runner.history_of(c, u["id"])
        rows = c.execute(
            "SELECT p.* FROM prices p JOIN (SELECT trip_id, out, back, MAX(at) at FROM prices WHERE user_id=? AND out > ? "
            "GROUP BY trip_id, out, back) m ON p.trip_id=m.trip_id AND p.out=m.out AND p.back=m.back AND p.at=m.at "
            "WHERE p.user_id=?", (u["id"], today.isoformat(), u["id"])).fetchall()
    cards = []
    for r in rows:
        t = trips.get(r["trip_id"])
        if not t:
            continue
        h = hist.get(planner.slot_key(r["trip_id"], r["out"], r["back"]), {})
        s = dict(r)
        cards.append({**{k: s[k] for k in ("trip_id", "out", "back", "checked", "origin", "price", "airline", "stops", "minutes",
                                         "level", "typical_lo", "typical_hi", "cheapest", "cheapest_airline", "url")},
                      "name": t["name"], "to": t["to"], "want": t["want"], "target": t.get("target"),
                      "history": h.get("prices", []), "low": h.get("low"),
                      "deal": flights.is_deal(t.get("target"), {**s, "reasonable": None if s["reasonable"] is None else bool(s["reasonable"])})})
    q = db.loads(u.get("quota"))
    budget = planner.run_budget(q and q.get("left"), q and q.get("renews"), today, int(st["budget"]["reserve"]), int(st["budget"]["cap"]))
    nxt = planner.plan(list(trips.values()), st["availability"], hist,
                       today + (dt.timedelta(days=1) if u.get("last_run") == today.isoformat() else dt.timedelta()), budget)
    return {"cards": cards,
            "next": [{"trip_id": t["id"], "name": t["name"], "to": t["to"], "out": a.isoformat(), "back": b.isoformat()} for t, (a, b) in nxt],
            "budget": budget, "quota": q, "last_run": u.get("last_run"), "run_hour": config.RUN_HOUR}


@app.get("/api/windows/{trip_id}")
def trip_windows(trip_id: int, u=Depends(current_user)):
    """The dates a trip would be checked on, for the trip editor's preview."""
    st = runner.settings_of(u)
    with db.conn() as c:
        trips = runner.trips_of(c, u["id"])
    t = next((x for x in trips if x["id"] == trip_id), None)
    if not t:
        raise HTTPException(404, "No such trip")
    ws = planner.windows(t, st["availability"], dt.date.today(), planner.busy_weekends(trips, dt.date.today()))
    return [{"out": a.isoformat(), "back": b.isoformat()} for a, b in ws]


# ---------- runs ----------
@app.post("/api/run")
def run_now(u=Depends(current_user)):
    if not security.decrypt(u.get("serp_key")):
        raise HTTPException(400, "Add your SerpApi key in Settings first")
    threading.Thread(target=runner.run_user, args=(u["id"], "manual"), daemon=True).start()
    return {"started": True}


@app.get("/api/runs")
def runs(u=Depends(current_user)):
    with db.conn() as c:
        rows = c.execute("SELECT * FROM runs WHERE user_id=? ORDER BY id DESC LIMIT 20", (u["id"],)).fetchall()
    return [{**dict(r), "lines": db.loads(r["lines"], [])} for r in rows]


@app.delete("/api/account")
def delete_account(resp: Response, u=Depends(current_user)):
    with db.conn() as c:
        for tbl in ("sessions", "trips", "prices", "alerts", "runs"):
            c.execute(f"DELETE FROM {tbl} WHERE user_id=?", (u["id"],))
        c.execute("DELETE FROM users WHERE id=?", (u["id"],))
    resp.delete_cookie(COOKIE)
    return {"ok": True}


# ---------- desktop app ----------
class AutostartIn(BaseModel):
    on: bool


def local_only():
    if not config.LOCAL:
        raise HTTPException(404, "Only in the desktop app")


@app.get("/api/app", dependencies=[Depends(local_only)])
def app_info():
    from . import desktop
    return {"version": __version__, "data": str(config.DATA),
            "autostart": desktop.autostart_supported() and desktop.autostart_enabled(),
            "autostart_supported": desktop.autostart_supported()}


@app.put("/api/app/autostart", dependencies=[Depends(local_only)])
def app_autostart(body: AutostartIn):
    from . import desktop
    try:
        desktop.set_autostart(body.on)
    except Exception as e:
        raise HTTPException(400, str(e))
    return app_info()


@app.post("/api/app/quit", dependencies=[Depends(local_only)])
def app_quit():
    quit_fn = getattr(app.state, "quit", None)
    if not quit_fn:
        raise HTTPException(400, "Not running as the desktop app")
    threading.Timer(0.3, quit_fn).start()
    return {"ok": True}


# ---------- GUI ----------
@app.get("/")
def index():
    return FileResponse(STATIC / "index.html", headers={"Cache-Control": "no-cache"})
