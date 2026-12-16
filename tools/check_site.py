"""Fails if any page links to a file or page that does not exist (run in CI before every deploy).

Checks the built site (web/dist by default; build it first with `npm run build` in web/): local src/href targets
(pages, images, styles, Astro's /_astro/ bundles) in every *.html, url(...) in the stylesheet, and #anchors within
the same page. External links and mailto: are skipped.

    python tools/check_site.py              check web/dist
    python tools/check_site.py <dir>        check another built copy
"""
import re
import sys
from pathlib import Path

root = Path(__file__).resolve().parent.parent
site = Path(sys.argv[1]).resolve() if len(sys.argv) > 1 else root / "web" / "dist"
if not (site / "index.html").is_file():
    sys.exit(f"{site}: no index.html. Build the site first: cd web && npm ci && npm run build")
problems, checked = [], 0
pages = sorted(site.glob("*.html"))
for page in pages:
    html = page.read_text(encoding="utf-8")
    ids = set(re.findall(r'id="([^"]+)"', html))
    for ref in re.findall(r'(?:src|href)="([^"]+)"', html):
        if ref.startswith(("http:", "https:", "mailto:", "tel:", "//")):
            continue
        checked += 1
        path, _, anchor = ref.partition("#")
        path = path.partition("?")[0]
        if path and not (site / path.lstrip("/")).is_file():
            problems.append(f"{page.name}: missing {path}")
        elif not path and anchor and anchor not in ids:
            problems.append(f"{page.name}: no element with id '{anchor}'")
css = site / "assets" / "style.css"
for ref in re.findall(r"url\(([^)]+)\)", css.read_text(encoding="utf-8")):
    ref = ref.strip("'\"")
    if ref.startswith("data:"):
        continue
    checked += 1
    if not (css.parent / ref.partition("?")[0]).is_file():
        problems.append(f"style.css: missing {ref}")
print(f"{len(pages)} pages, {checked} local links checked, {len(problems)} problems")
for p in problems:
    print("  -", p)
sys.exit(1 if problems else 0)
