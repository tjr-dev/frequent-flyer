"""Settings from environment variables (see .env.example)."""
from __future__ import annotations

import os
import secrets
from pathlib import Path

DATA = Path(os.environ.get("SNIPER_DATA", Path(__file__).resolve().parent.parent / "data"))
DB_PATH = DATA / "sniper.db"
INVITE_CODE = os.environ.get("SNIPER_INVITE_CODE", "").strip()   # if set, sign-up needs it
RUN_HOUR = int(os.environ.get("SNIPER_RUN_HOUR", "7"))           # daily check, server local time
SECURE_COOKIES = os.environ.get("SNIPER_SECURE_COOKIES", "").lower() in ("1", "true", "yes")
HOST = os.environ.get("SNIPER_HOST", "127.0.0.1")
PORT = int(os.environ.get("PORT", os.environ.get("SNIPER_PORT", "8000")))
SCHEDULER = os.environ.get("SNIPER_SCHEDULER", "1") not in ("0", "false", "no")


def secret() -> str:
    """SNIPER_SECRET, or a random one generated once and kept in the data folder.
    It encrypts everyone's SerpApi keys: losing it means people re-enter their keys."""
    s = os.environ.get("SNIPER_SECRET", "").strip()
    if s:
        return s
    DATA.mkdir(parents=True, exist_ok=True)
    f = DATA / "secret.key"
    if not f.exists():
        f.write_text(secrets.token_urlsafe(48))
        f.chmod(0o600)
    return f.read_text().strip()
