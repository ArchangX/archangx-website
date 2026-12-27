"""Dev-only: makes the 1200 x 630 images shown when a page is shared (og:image), in web/public/assets/og-*.jpg.

    python tools/og_images.py

Run it after changing a title below or the Summit dates in api/src/tiers.json, and commit the images. Needs Pillow and
Edge or Chrome (BROWSER=/path/to/chrome if it is not found).
"""
import json
import os
import subprocess
import sys
import tempfile
from html import escape
from pathlib import Path

from PIL import Image

root = Path(__file__).resolve().parent.parent
assets = root / "web" / "public" / "assets"
cities = json.loads((root / "api" / "src" / "tiers.json").read_text(encoding="utf-8"))["cities"]
both = " · ".join(f"{c['name']} {c['dates'].rsplit(' ', 1)[0]}" for c in cities.values())
IMAGES = {  # file: (label, title, its highlighted end, line below)
    "home": ("ArchAngX", "Data centres in orbit,", "intelligence for a planet under fire", "Space data centres, wildfire AI and digital twins"),
    "summit": ("Metatron Summit 2027", "Data centres", "in orbit", both + " 2027"),
    "guardian": ("ArchAngX", "Metatron Guardian:", "The Eternal Watch", "Orbital AI for critical thermal events"),
    "wildfire": ("Metatron Guardian", "Guardian Uriel:", "wildfire detection from orbit", "Detecting ignitions where the data is captured"),
    "technology-stack": ("Metatron technology stack", "The space data centre,", "layer by layer", "21 layers, from orbit and power to data, AI and agents"),
    "digital-twin": ("ArchAngX digital twin", "Test the data centre", "before it flies", "Orbit, power, thermal, compute and network, coupled"),
    **{f"summit-{k}": ("Space data centre conference", "Metatron Summit", c["name"], c["dates"]) for k, c in cities.items()},
}
browser = next((b for b in (os.environ.get("BROWSER"),
                            "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe",
                            "C:/Program Files/Google/Chrome/Application/chrome.exe",
                            "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
                            "/usr/bin/google-chrome", "/usr/bin/chromium") if b and Path(b).exists()), None)
if not browser:
    sys.exit("No Edge or Chrome found. Set BROWSER to the path of a Chromium browser.")
css, logo = (assets / "style.css").as_uri(), (assets / "logo-dark.png").as_uri()
with tempfile.TemporaryDirectory(ignore_cleanup_errors=True) as tmp:
    for name, (label, title, end, line) in IMAGES.items():
        page, shot = Path(tmp) / f"{name}.html", Path(tmp) / f"{name}.png"
        page.write_text(f"""<!doctype html><meta charset="utf-8"><link rel="stylesheet" href="{css}"><style>
body {{ width: 1200px; height: 630px; overflow: hidden; background: var(--aurora), var(--grid), var(--night); color: var(--on-dark); }}
main {{ box-sizing: border-box; height: 630px; padding: 64px 72px; display: flex; flex-direction: column; justify-content: space-between; }}
h1 {{ font-size: 78px; max-width: 1050px; }} p {{ font-size: 30px; color: var(--night-muted); max-width: none; }}
.eyebrow {{ font-size: 20px; padding: 10px 20px; color: var(--wing-bright); }} footer {{ display: flex; justify-content: space-between; align-items: end; }}
</style><main><span class="eyebrow">{escape(label).replace("ArchAngX", '<span class="company">ArchAngX</span>')}</span><h1>{escape(title)} <span class="flame-text">{escape(end)}</span></h1>
<footer><p>{escape(line)}</p><img src="{logo}" width="230"></footer></main>""", encoding="utf-8")
        subprocess.run([browser, "--headless=new", "--disable-gpu", "--hide-scrollbars", "--no-first-run", "--window-size=1200,630",
                        f"--user-data-dir={Path(tmp) / 'profile'}", f"--screenshot={shot}", page.as_uri()],
                       check=True, capture_output=True, timeout=60)
        out = assets / f"og-{name}.jpg"
        im = Image.open(shot).convert("RGB")
        assert im.size == (1200, 630), im.size
        im.save(out, quality=86, optimize=True, progressive=True)
        print(f"wrote web/public/assets/{out.name}  {out.stat().st_size // 1024} KB")
