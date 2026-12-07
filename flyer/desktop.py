"""The downloadable app: Frequent Flyer for one person, on their own computer.

Two processes:
- the engine (`--background`): the local server plus the daily checks. No window. Start at login runs this.
- the window (no flags): makes sure the engine is running, then shows the app in a native window
  (pywebview). Closing the window leaves the engine checking fares. Quit in Settings stops both.
If a native window isn't available (e.g. Linux without WebKitGTK), the app opens in the browser instead.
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

NAME = "Frequent Flyer"
LABEL = "com.frequentflyer.app"
URL = f"http://127.0.0.1:{config.PORT}/"
LEGACY = {"label": "com.sidequest.sniper", "name": "Sidequest Sniper", "desktop": "sidequest-sniper.desktop"}


# ---------- start at login ----------
def _engine_cmd() -> list[str]:
    if getattr(sys, "frozen", False):
        return [sys.executable, "--background"]
    return [sys.executable, "-m", "flyer", "app", "--background"]


def _mac_plist(label=LABEL) -> Path:
    return Path.home() / "Library" / "LaunchAgents" / f"{label}.plist"


def _linux_desktop(name="frequent-flyer.desktop") -> Path:
    return Path(os.environ.get("XDG_CONFIG_HOME", Path.home() / ".config")) / "autostart" / name


def autostart_supported() -> bool:
    return getattr(sys, "frozen", False) and (sys.platform == "darwin" or os.name == "nt" or sys.platform.startswith("linux"))


def _win_run_key(write=False):
    import winreg
    access = winreg.KEY_SET_VALUE | winreg.KEY_QUERY_VALUE if write else winreg.KEY_QUERY_VALUE
    return winreg.OpenKey(winreg.HKEY_CURRENT_USER, r"Software\Microsoft\Windows\CurrentVersion\Run", 0, access)


def autostart_enabled() -> bool:
    if sys.platform == "darwin":
        return _mac_plist().exists()
    if os.name == "nt":
        import winreg
        try:
            with _win_run_key() as k:
                winreg.QueryValueEx(k, NAME)
            return True
        except OSError:
            return False
    return _linux_desktop().exists()


def set_autostart(on: bool) -> None:
    if not autostart_supported():
        raise RuntimeError("Start at login only works in the downloaded app.")
    cmd = _engine_cmd()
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
        with _win_run_key(write=True) as k:
            if on:
                winreg.SetValueEx(k, NAME, 0, winreg.REG_SZ, subprocess.list2cmdline(cmd))
            else:
                try:
                    winreg.DeleteValue(k, NAME)
                except OSError:
                    pass
    else:
        p = _linux_desktop()
        if on:
            p.parent.mkdir(parents=True, exist_ok=True)
            p.write_text(f"[Desktop Entry]\nType=Application\nName={NAME}\nExec={subprocess.list2cmdline(cmd)}\nX-GNOME-Autostart-enabled=true\n")
        else:
            p.unlink(missing_ok=True)


def migrate_autostart() -> None:
    """v0.2 was called Sidequest Sniper: swap its login item for ours."""
    if not autostart_supported():
        return
    had = False
    try:
        if sys.platform == "darwin":
            old = _mac_plist(LEGACY["label"])
            had = old.exists()
            old.unlink(missing_ok=True)
        elif os.name == "nt":
            import winreg
            with _win_run_key(write=True) as k:
                try:
                    winreg.DeleteValue(k, LEGACY["name"])
                    had = True
                except OSError:
                    pass
        else:
            old = _linux_desktop(LEGACY["desktop"])
            had = old.exists()
            old.unlink(missing_ok=True)
        if had:
            set_autostart(True)
    except Exception as e:  # never block startup on this
        print("autostart migration:", e)


def default_autostart() -> None:
    """New install: start at login, so checks keep happening after a restart without anyone finding the setting.
    Turned off in Settings → App, it stays off (this only runs when the data folder is new)."""
    if not autostart_supported():
        return
    try:
        set_autostart(True)
    except Exception as e:  # never block startup on this
        print("autostart:", e)


# ---------- engine ----------
def engine_running() -> bool:
    try:
        with urllib.request.urlopen(URL + "api/config", timeout=1.5) as r:
            return bool(json.load(r).get("local"))
    except Exception:
        return False


def start_engine() -> bool:
    """Start the background engine as its own process (it outlives the window). True once it answers."""
    if engine_running():
        return True
    kw = {"stdin": subprocess.DEVNULL, "stdout": subprocess.DEVNULL, "stderr": subprocess.DEVNULL, "close_fds": True}
    if os.name == "nt":
        kw["creationflags"] = 0x00000008 | 0x00000200 | 0x08000000  # DETACHED_PROCESS | NEW_PROCESS_GROUP | NO_WINDOW
    else:
        kw["start_new_session"] = True
    if not getattr(sys, "frozen", False):
        kw["cwd"] = str(Path(__file__).resolve().parent.parent)
    subprocess.Popen(_engine_cmd(), **kw)
    for _ in range(150):
        if engine_running():
            return True
        time.sleep(0.1)
    return False


def run_engine() -> int:
    if engine_running():
        return 0
    config.DATA.mkdir(parents=True, exist_ok=True)
    # No console in the packaged app: keep a log in the data folder.
    if sys.stdout is None or sys.stderr is None or getattr(sys, "frozen", False):
        sys.stdout = sys.stderr = open(config.DATA / "flyer.log", "a", buffering=1, encoding="utf-8")

    import uvicorn
    from . import db, runner
    from .app import app
    fresh = not config.DB_PATH.exists()
    db.init()
    migrate_autostart()
    if fresh:
        default_autostart()
    stop = threading.Event()
    threading.Thread(target=runner.scheduler, args=(stop,), daemon=True, name="scheduler").start()
    server = uvicorn.Server(uvicorn.Config(app, host="127.0.0.1", port=config.PORT, log_level="warning", log_config=None))
    app.state.quit = lambda: setattr(server, "should_exit", True)
    print(time.strftime("%Y-%m-%d %H:%M"), f"{NAME} engine on {URL}")
    try:
        server.run()
    finally:
        stop.set()
    return 0


# ---------- window ----------
class WindowApi:
    """Called from the page as window.pywebview.api.*"""
    def __init__(self):
        self._window = None  # private: pywebview only exposes public members to the page

    def close(self):
        if self._window:
            self._window.destroy()


def run_window() -> int:
    config.migrate_legacy()
    if not start_engine():
        print(f"{NAME}: the background engine didn't start; see {config.DATA / 'flyer.log'}", file=sys.stderr)
        return 1
    try:
        import webview
    except Exception:
        webbrowser.open(URL)
        return 0
    api = WindowApi()
    try:
        api._window = webview.create_window(
            NAME, URL, js_api=api, width=1160, height=780, min_size=(420, 560),
            background_color="#0b1020", text_select=True)
        storage = config.DATA / "window"
        storage.mkdir(parents=True, exist_ok=True)
        webview.start(private_mode=False, storage_path=str(storage))
    except Exception as e:  # no native webview on this machine: fall back to the browser
        print("window:", e, file=sys.stderr)
        webbrowser.open(URL)
    return 0


def main(argv=None) -> int:
    argv = sys.argv[1:] if argv is None else argv
    if "--background" in argv:
        return run_engine()
    if "--browser" in argv:
        config.migrate_legacy()
        if start_engine():
            webbrowser.open(URL)
        return 0
    return run_window()


if __name__ == "__main__":
    sys.exit(main())
