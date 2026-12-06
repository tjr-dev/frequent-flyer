# PyInstaller spec for the desktop app.  Build from the repo root:
#   pyinstaller packaging/flyer.spec
# macOS → dist/Frequent Flyer.app   Windows → dist/Frequent Flyer.exe   Linux → dist/frequent-flyer
import sys
from pathlib import Path

from PyInstaller.utils.hooks import collect_submodules

ROOT = Path(SPECPATH).parent
sys.path.insert(0, str(ROOT))
from flyer import __version__  # noqa: E402

NAME = "frequent-flyer" if sys.platform.startswith("linux") else "Frequent Flyer"
ICON = str(ROOT / "packaging" / ("icon.icns" if sys.platform == "darwin" else "icon.ico"))

# The native window (pywebview) on Mac and Windows; Linux builds open the browser instead.
try:
    import webview  # noqa: F401
    WEBVIEW = ["webview"] + [m for m in collect_submodules("webview.platforms")
                             if m.rsplit(".", 1)[-1] in ({"darwin": ["cocoa"], "win32": ["edgechromium", "winforms"]}.get(sys.platform, []))]
except ImportError:
    WEBVIEW = []

a = Analysis(
    [str(ROOT / "packaging" / "launch.py")],
    pathex=[str(ROOT)],
    datas=[(str(ROOT / "flyer" / "static"), "flyer/static")],
    hiddenimports=collect_submodules("uvicorn") + WEBVIEW,
    excludes=["tkinter", "test"],
)
pyz = PYZ(a.pure)

if sys.platform == "darwin":
    # A folder-style .app starts fast. The background engine never touches AppKit, so only the window shows in the Dock.
    exe = EXE(pyz, a.scripts, [], exclude_binaries=True, name=NAME, console=False, icon=ICON)
    coll = COLLECT(exe, a.binaries, a.datas, name=NAME)
    app = BUNDLE(
        coll, name=f"{NAME}.app", icon=ICON, bundle_identifier="com.frequentflyer.app", version=__version__,
        info_plist={"CFBundleShortVersionString": __version__, "NSHumanReadableCopyright": "MIT licensed",
                    "NSHighResolutionCapable": True, "LSApplicationCategoryType": "public.app-category.travel"},
    )
else:
    # One file to download and double-click.
    exe = EXE(pyz, a.scripts, a.binaries, a.datas, [], name=NAME, console=False, icon=ICON, upx=False)
