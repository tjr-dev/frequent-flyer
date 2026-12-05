"""python -m sniper          start the multi-user web app + daily scheduler
python -m sniper app      desktop mode: just you, no sign-in, opens your browser
python -m sniper run-now  run today's check for every user once, then exit (for cron / CI)"""
from __future__ import annotations

import sys
import threading


def main(argv=None):
    argv = sys.argv[1:] if argv is None else argv
    if argv[:1] == ["app"]:
        import os
        os.environ["SNIPER_LOCAL"] = "1"
        from . import desktop
        return desktop.main(argv[1:])
    from . import config, db, runner
    db.init()
    if argv[:1] == ["run-now"]:
        with db.conn() as c:
            ids = [r["id"] for r in c.execute("SELECT id FROM users WHERE serp_key IS NOT NULL")]
        for uid in ids:
            print(uid, runner.run_user(uid, "daily"))
        return 0
    import uvicorn
    from .app import app
    stop = threading.Event()
    if config.SCHEDULER:
        threading.Thread(target=runner.scheduler, args=(stop,), daemon=True, name="scheduler").start()
    print(f"Sidequest Sniper on http://{config.HOST}:{config.PORT}  (daily checks after {config.RUN_HOUR}:00 server time)")
    try:
        uvicorn.run(app, host=config.HOST, port=config.PORT, log_level="warning", proxy_headers=True, forwarded_allow_ips="*")
    finally:
        stop.set()
    return 0


if __name__ == "__main__":
    sys.exit(main())
