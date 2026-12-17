"""Fails if any page links to a file or page that does not exist (run in CI before every deploy).

Checks the built site (web/dist by default; build it first with `npm run build` in web/): local src/href targets
(pages, images, styles, Astro's /_astro/ bundles) in every *.html, url(...) in the stylesheet, and #anchors within
the same page. External links and mailto: are skipped.

It also checks what search engines are told. The live site: every page has its own title and description, a canonical
address, a share image and valid structured data, and the sitemap lists exactly the pages that may be indexed.
The test site (PUBLIC_STAGING=1, as for the build): every page says "noindex", and there is no sitemap or robots.txt.

    python tools/check_site.py              check web/dist
    python tools/check_site.py <dir>        check another built copy
"""
import json
import os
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
        if path == "./":
            path = "index.html"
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

# search engines
staging = os.environ.get("PUBLIC_STAGING") == "1"
live, hidden, seen = "https://www.archangx.com/", {"admin.html", "ticket.html"}, {}
indexed = set()
for page in pages:
    html = page.read_text(encoding="utf-8")
    noindex = bool(re.search(r'<meta name="robots" content="[^"]*noindex', html))
    if noindex != (staging or page.name in hidden):
        problems.append(f"{page.name}: " + ("hidden from search engines (noindex)" if noindex else "search engines may index it: noindex is missing"))
    for data in re.findall(r'<script type="application/ld\+json"[^>]*>(.*?)</script>', html, re.S):
        try:
            json.loads(data)
        except ValueError as e:
            problems.append(f"{page.name}: structured data is not valid JSON ({e})")
    if page.name in hidden:
        continue
    canonical = live + ("" if page.name == "index.html" else page.name)
    indexed.add(canonical)
    if f'<link rel="canonical" href="{canonical}"' not in html:
        problems.append(f"{page.name}: canonical address is not {canonical}")
    for what, pattern in (("title", r"<title>(.+?)</title>"), ("description", r'<meta name="description" content="(.+?)"')):
        m = re.search(pattern, html, re.S)
        if not m:
            problems.append(f"{page.name}: no {what}")
        elif seen.setdefault((what, m[1]), page.name) != page.name:
            problems.append(f"{page.name}: same {what} as {seen[what, m[1]]}")
    if len(re.findall(r"<h1[ >]", html)) != 1:
        problems.append(f"{page.name}: needs exactly one <h1>")
    image = re.search(r'<meta property="og:image" content="' + re.escape(live) + r'([^"]+)"', html)
    if not image or not (site / image[1]).is_file():
        problems.append(f"{page.name}: share image (og:image) missing")
sitemap, robots = site / "sitemap.xml", site / "robots.txt"
if staging:
    problems += [f"{f.name}: the test site must not have one" for f in (sitemap, robots) if f.exists()]
else:
    listed = set(re.findall(r"<loc>(.+?)</loc>", sitemap.read_text(encoding="utf-8"))) if sitemap.is_file() else set()
    problems += [f"sitemap.xml: {u} is missing" for u in sorted(indexed - listed)]
    problems += [f"sitemap.xml: {u} should not be listed" for u in sorted(listed - indexed)]
    text = robots.read_text(encoding="utf-8") if robots.is_file() else ""
    if f"Sitemap: {live}sitemap.xml" not in text or re.search(r"^Disallow: */ *$", text, re.M):
        problems.append("robots.txt: must welcome crawlers and name the sitemap")

print(f"{'test' if staging else 'live'} site: {len(pages)} pages, {checked} local links checked, {len(problems)} problems")
for p in problems:
    print("  -", p)
sys.exit(1 if problems else 0)
