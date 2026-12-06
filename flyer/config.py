"""Settings from environment variables (see .env.example)."""
from __future__ import annotations

import os
import secrets
import sys
from pathlib import Path

# Desktop mode: one person, on their own laptop, no sign-in. On for the packaged app.
LOCAL = getattr(sys, "frozen", False) or os.environ.get("FLYER_LOCAL", "").lower() in ("1", "true", "yes")


def app_data_dir() -> Path:
    home = Path.home()
    if sys.platform == "darwin":
        return home / "Library" / "Application Support" / "Frequent Flyer"
    if os.name == "nt":
        return Path(os.environ.get("APPDATA", home)) / "Frequent Flyer"
    return Path(os.environ.get("XDG_DATA_HOME", home / ".local" / "share")) / "frequent-flyer"


_default_data = app_data_dir() if LOCAL else Path(__file__).resolve().parent.parent / "data"
DATA = Path(os.environ.get("FLYER_DATA", _default_data))
DB_PATH = DATA / "flyer.db"
INVITE_CODE = os.environ.get("FLYER_INVITE_CODE", "").strip()   # if set, sign-up needs it
RUN_HOUR = int(os.environ.get("FLYER_RUN_HOUR", "7"))           # daily check, server local time
SECURE_COOKIES = os.environ.get("FLYER_SECURE_COOKIES", "").lower() in ("1", "true", "yes")
HOST = "127.0.0.1" if LOCAL else os.environ.get("FLYER_HOST", "127.0.0.1")
PORT = int(os.environ.get("PORT", os.environ.get("FLYER_PORT", "8723" if LOCAL else "8000")))
SCHEDULER = os.environ.get("FLYER_SCHEDULER", "1") not in ("0", "false", "no")


def migrate_legacy() -> None:
    """Carry data over from when the app was called Sidequest Sniper (v0.2)."""
    if LOCAL and "FLYER_DATA" not in os.environ and not DATA.exists():
        old = DATA.with_name("sidequest-sniper" if DATA.name == "frequent-flyer" else "Sidequest Sniper")
        if old.is_dir():
            old.rename(DATA)
    for ext in ("", "-wal", "-shm"):
        o, n = DATA / f"sniper.db{ext}", DATA / f"flyer.db{ext}"
        if o.exists() and not n.exists():
            o.rename(n)


def secret() -> str:
    """FLYER_SECRET, or a random one generated once and kept in the data folder.
    It encrypts everyone's SerpApi keys: losing it means people re-enter their keys."""
    s = os.environ.get("FLYER_SECRET", "").strip()
    if s:
        return s
    DATA.mkdir(parents=True, exist_ok=True)
    f = DATA / "secret.key"
    if not f.exists():
        f.write_text(secrets.token_urlsafe(48))
        f.chmod(0o600)
    return f.read_text().strip()
