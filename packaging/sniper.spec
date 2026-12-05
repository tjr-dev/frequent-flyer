# PyInstaller spec for the desktop app.  Build from the repo root:
#   pyinstaller packaging/sniper.spec
# macOS → dist/Sidequest Sniper.app   Windows → dist/Sidequest Sniper.exe   Linux → dist/sidequest-sniper
import sys
from pathlib import Path

from PyInstaller.utils.hooks import collect_submodules

ROOT = Path(SPECPATH).parent
sys.path.insert(0, str(ROOT))
from sniper import __version__  # noqa: E402

NAME = "sidequest-sniper" if sys.platform.startswith("linux") else "Sidequest Sniper"
ICON = str(ROOT / "packaging" / ("icon.icns" if sys.platform == "darwin" else "icon.ico"))

a = Analysis(
    [str(ROOT / "packaging" / "launch.py")],
    pathex=[str(ROOT)],
    datas=[(str(ROOT / "sniper" / "static"), "sniper/static")],
    hiddenimports=collect_submodules("uvicorn"),
    excludes=["tkinter", "test", "unittest", "pydoc"],
)
pyz = PYZ(a.pure)

if sys.platform == "darwin":
    # A folder-style .app starts fast; LSUIElement keeps it out of the Dock (it lives in the browser).
    exe = EXE(pyz, a.scripts, [], exclude_binaries=True, name=NAME, console=False, icon=ICON)
    coll = COLLECT(exe, a.binaries, a.datas, name=NAME)
    app = BUNDLE(
        coll, name=f"{NAME}.app", icon=ICON, bundle_identifier="com.sidequest.sniper", version=__version__,
        info_plist={"LSUIElement": True, "CFBundleShortVersionString": __version__, "NSHumanReadableCopyright": "MIT licensed"},
    )
else:
    # One file to download and double-click.
    exe = EXE(pyz, a.scripts, a.binaries, a.datas, [], name=NAME, console=False, icon=ICON, upx=False)
