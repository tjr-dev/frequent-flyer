"""The downloadable app: runs the sniper for one person on their own computer.

Opening the app starts the server in the background (no window of its own) and opens
the sniper in the browser. Opening it again while it's running just opens the browser.
It keeps running after the browser tab is closed, so daily checks still happen.
Quit from Settings → App.
"""
from __future__ import annotations

import json
import os
import subprocess
import sys
import threading
import time
import urllib.request
import webbrowser
from pathlib import Path

from . import config

LABEL = "com.sidequest.sniper"
URL = f"http://127.0.0.1:{config.PORT}/"


# ---------- start at login ----------
def _launch_cmd() -> list[str] | None:
    if getattr(sys, "frozen", False):
        return [sys.executable, "--background"]
    return None  # running from source: start it yourself


def _mac_plist() -> Path:
    return Path.home() / "Library" / "LaunchAgents" / f"{LABEL}.plist"


def _linux_desktop() -> Path:
    return Path(os.environ.get("XDG_CONFIG_HOME", Path.home() / ".config")) / "autostart" / "sidequest-sniper.desktop"


def autostart_supported() -> bool:
    return _launch_cmd() is not None and (sys.platform == "darwin" or os.name == "nt" or sys.platform.startswith("linux"))


def autostart_enabled() -> bool:
    if sys.platform == "darwin":
        return _mac_plist().exists()
    if os.name == "nt":
        import winreg
        try:
            with winreg.OpenKey(winreg.HKEY_CURRENT_USER, r"Software\Microsoft\Windows\CurrentVersion\Run") as k:
                winreg.QueryValueEx(k, "Sidequest Sniper")
            return True
        except OSError:
            return False
    return _linux_desktop().exists()


def set_autostart(on: bool) -> None:
    cmd = _launch_cmd()
    if not cmd:
        raise RuntimeError("Start at login only works in the downloaded app.")
    if sys.platform == "darwin":
        p = _mac_plist()
        if on:
            import plistlib
            p.parent.mkdir(parents=True, exist_ok=True)
            p.write_bytes(plistlib.dumps({"Label": LABEL, "ProgramArguments": cmd, "RunAtLoad": True}))
        else:
            p.unlink(missing_ok=True)
    elif os.name == "nt":
        import winreg
        with winreg.OpenKey(winreg.HKEY_CURRENT_USER, r"Software\Microsoft\Windows\CurrentVersion\Run", 0, winreg.KEY_SET_VALUE) as k:
            if on:
                winreg.SetValueEx(k, "Sidequest Sniper", 0, winreg.REG_SZ, subprocess.list2cmdline(cmd))
            else:
                try:
                    winreg.DeleteValue(k, "Sidequest Sniper")
                except OSError:
                    pass
    else:
        p = _linux_desktop()
        if on:
            p.parent.mkdir(parents=True, exist_ok=True)
            p.write_text("[Desktop Entry]\nType=Application\nName=Sidequest Sniper\n"
                         f"Exec={subprocess.list2cmdline(cmd)}\nX-GNOME-Autostart-enabled=true\n")
        else:
            p.unlink(missing_ok=True)


# ---------- launcher ----------
def already_running() -> bool:
    try:
        with urllib.request.urlopen(URL + "api/config", timeout=1.5) as r:
            return bool(json.load(r).get("local"))
    except Exception:
        return False


def main(argv=None) -> int:
    argv = sys.argv[1:] if argv is None else argv
    background = "--background" in argv
    if already_running():
        if not background:
            webbrowser.open(URL)
        return 0

    config.DATA.mkdir(parents=True, exist_ok=True)
    # A windowed app has no console: keep a log in the data folder instead.
    if sys.stdout is None or sys.stderr is None or getattr(sys, "frozen", False):
        log = open(config.DATA / "sniper.log", "a", buffering=1, encoding="utf-8")
        sys.stdout = sys.stderr = log

    import uvicorn
    from . import db, runner
    from .app import app
    db.init()
    stop = threading.Event()
    threading.Thread(target=runner.scheduler, args=(stop,), daemon=True, name="scheduler").start()
    server = uvicorn.Server(uvicorn.Config(app, host="127.0.0.1", port=config.PORT, log_level="warning", log_config=None))
    app.state.quit = lambda: setattr(server, "should_exit", True)

    if not background:
        def open_when_up():
            for _ in range(100):
                if server.started:
                    webbrowser.open(URL)
                    return
                time.sleep(0.1)
        threading.Thread(target=open_when_up, daemon=True).start()

    print(time.strftime("%Y-%m-%d %H:%M"), f"Sidequest Sniper on {URL}")
    try:
        server.run()
    finally:
        stop.set()
    return 0


if __name__ == "__main__":
    sys.exit(main())
