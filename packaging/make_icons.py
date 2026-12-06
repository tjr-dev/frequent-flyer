"""Rebuild packaging/icon.icns, icon.ico and icon.png from flyer/static/icon.svg (macOS only).

    pip install pillow && python packaging/make_icons.py

macOS Quick Look (qlmanage) renders SVGs onto an opaque white background, so each icon is rendered
twice, on white and on black, and the real transparency is recovered from the difference.
"""
import re
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path

from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "packaging"
SVG = (ROOT / "flyer" / "static" / "icon.svg").read_text()


def render(svg: str, tmp: Path, name: str, size: int = 1024) -> Image.Image:
    black = re.sub(r"(<svg[^>]*>)", r'\1<rect x="-500" y="-500" width="1000" height="1000" fill="#000"/>', svg, count=1)
    (tmp / f"{name}_w.svg").write_text(svg)
    (tmp / f"{name}_k.svg").write_text(black)
    subprocess.run(["qlmanage", "-t", "-s", str(size), "-o", str(tmp), str(tmp / f"{name}_w.svg"), str(tmp / f"{name}_k.svg")],
                   check=True, capture_output=True)
    w = Image.open(tmp / f"{name}_w.svg.png").convert("RGB")
    k = Image.open(tmp / f"{name}_k.svg.png").convert("RGB")
    W, K = w.load(), k.load()
    out = Image.new("RGBA", w.size)
    O = out.load()
    for y in range(w.size[1]):
        for x in range(w.size[0]):
            (wr, wg, wb), (kr, kg, kb) = W[x, y], K[x, y]
            a = min(1.0, max(0.0, 1 - ((wr - kr) + (wg - kg) + (wb - kb)) / 765.0))
            O[x, y] = (0, 0, 0, 0) if a < 0.004 else (min(255, round(kr / a)), min(255, round(kg / a)), min(255, round(kb / a)), round(a * 255))
    return out


def main() -> int:
    if sys.platform != "darwin":
        print("Needs macOS (qlmanage and iconutil).")
        return 1
    with tempfile.TemporaryDirectory() as t:
        tmp = Path(t)
        full = render(SVG, tmp, "full")
        # macOS icons sit inside a margin (824 of 1024 px), so pad the artwork for the .icns.
        mac = render(SVG.replace('viewBox="0 0 64 64"', 'viewBox="-7.75 -7.75 79.5 79.5"'), tmp, "mac")
        iconset = tmp / "icon.iconset"
        iconset.mkdir()
        for s in (16, 32, 128, 256, 512):
            mac.resize((s, s), Image.LANCZOS).save(iconset / f"icon_{s}x{s}.png")
            mac.resize((s * 2, s * 2), Image.LANCZOS).save(iconset / f"icon_{s}x{s}@2x.png")
        subprocess.run(["iconutil", "-c", "icns", str(iconset), "-o", str(OUT / "icon.icns")], check=True)
        full.save(OUT / "icon.ico", sizes=[(16, 16), (24, 24), (32, 32), (48, 48), (64, 64), (128, 128), (256, 256)])
        full.resize((512, 512), Image.LANCZOS).save(OUT / "icon.png")
    print("wrote icon.icns, icon.ico, icon.png")
    return 0


if __name__ == "__main__":
    sys.exit(main())
