"""Fails if any page links to a file or page that does not exist (run in CI before every deploy).

Checks the built site (web/dist by default; build it first with `npm run build` in web/): local src/href targets
(pages, images, styles, Astro's /_astro/ bundles) in every *.html (English pages at the root, French ones in fr/), url(...) in the stylesheet, and #anchors. External links and mailto: are skipped.

It also checks what search engines are told. The live site: every page has its own title and description, a canonical
address, a share image and valid structured data, and the sitemap lists exactly the pages that may be indexed.
Every page exists in both languages, with the same sections (ids), links and structure, so a change made in only one
language is caught; the texts themselves are not compared. admin.html (staff) is English only; 404.html has both languages on one page.
The test site (PUBLIC_STAGING=1, as for the build): every page says "noindex", and there is no sitemap or robots.txt.

    python tools/check_site.py              check web/dist
    python tools/check_site.py <dir>        check another built copy
"""
import json
import os
import posixpath
import re
import sys
from collections import Counter
from pathlib import Path

root = Path(__file__).resolve().parent.parent
site = Path(sys.argv[1]).resolve() if len(sys.argv) > 1 else root / "web" / "dist"
if not (site / "index.html").is_file():
    sys.exit(f"{site}: no index.html. Build the site first: cd web && npm ci && npm run build")
problems, checked = [], 0
pages = sorted(site.glob("*.html")) + sorted((site / "fr").glob("*.html"))
name_of = lambda page: page.relative_to(site).as_posix()  # "contact.html", "fr/contact.html"
texts = {name_of(page): page.read_text(encoding="utf-8") for page in pages}
ids_of = {name: set(re.findall(r'\bid="([^"]+)"', html)) for name, html in texts.items()}
for name, html in texts.items():
    for ref in re.findall(r'(?:src|href)="([^"]+)"', html):
        if ref.startswith(("http:", "https:", "mailto:", "tel:", "//")):
            continue
        checked += 1
        path, _, anchor = ref.partition("#")
        path = path.partition("?")[0]
        target = name
        if path:
            # as a browser resolves it: from the page's folder, or from the root when it starts with /
            target = posixpath.normpath(path.lstrip("/") if path.startswith("/") else posixpath.join(posixpath.dirname(name), path))
            if path.endswith("/"):
                target = posixpath.normpath(target + "/index.html")
        if target.startswith("..") or not (site / target).is_file():
            problems.append(f"{name}: missing {path}")
        elif anchor and target in ids_of and anchor not in ids_of[target]:
            problems.append(f"{name}: no element with id '{anchor}'" + (f" in {target}" if path else ""))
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
live, hidden, seen = "https://www.archangx.com/", {"admin.html", "ticket.html", "404.html"}, {}
indexed = set()
for name, html in texts.items():
    french, file = name.startswith("fr/"), name.removeprefix("fr/")
    noindex = bool(re.search(r'<meta name="robots" content="[^"]*noindex', html))
    if noindex != (staging or file in hidden):
        problems.append(f"{name}: " + ("hidden from search engines (noindex)" if noindex else "search engines may index it: noindex is missing"))
    for data in re.findall(r'<script type="application/ld\+json"[^>]*>(.*?)</script>', html, re.S):
        try:
            json.loads(data)
        except ValueError as e:
            problems.append(f"{name}: structured data is not valid JSON ({e})")
    if file in hidden:
        continue
    canonical = live + ("fr/" if french else "") + ("" if file == "index.html" else file)
    indexed.add(canonical)
    if f'<link rel="canonical" href="{canonical}"' not in html:
        problems.append(f"{name}: canonical address is not {canonical}")
    for what, pattern in (("title", r"<title>(.+?)</title>"), ("description", r'<meta name="description" content="(.+?)"')):
        m = re.search(pattern, html, re.S)
        if not m:
            problems.append(f"{name}: no {what}")
        elif seen.setdefault((what, m[1]), name) != name:
            problems.append(f"{name}: same {what} as {seen[what, m[1]]}")
    twin = ("" if french else "fr/") + file
    for lang, prefix in (("en-CA", ""), ("fr-CA", "fr/"), ("x-default", "")):
        address = live + prefix + ("" if file == "index.html" else file)
        if twin in texts and not re.search(rf'<link rel="alternate" hreflang="{lang}" href="{re.escape(address)}"', html):
            problems.append(f"{name}: hreflang {lang} is not {address}")
    if len(re.findall(r"<h1[ >]", html)) != 1:
        problems.append(f"{name}: needs exactly one <h1>")
    image = re.search(r'<meta property="og:image" content="' + re.escape(live) + r'([^"]+)"', html)
    if not image or not (site / image[1]).is_file():
        problems.append(f"{name}: share image (og:image) missing")

# both languages
ENGLISH_ONLY = {"admin.html", "404.html"}  # 404.html has both languages on one page


def shape(name):
    """What a page and its translation have in common: ids, links and the number of headings, list items, ..."""
    main = re.sub(r"<script.*?</script>|<header.*?</header>|<footer.*?</footer>", "", texts[name], flags=re.S)
    links = Counter()
    for ref in re.findall(r'<a [^>]*?href="([^"]+)"', main):
        if ref.startswith(("mailto:", "https:")):
            ref = ref.partition("?")[0].replace("/fr-ca/", "/")
        links[ref.removeprefix("../")] += 1
    tags = Counter(re.findall(r"<(h1|h2|h3|h4|section|article|li|dt|dd|img|button|input|select|time|tr)\b", main))
    return {"id": Counter(re.findall(r'\bid="([^"]+)"', main)), "link": links, "element": tags}


for name in [n for n in texts if not n.startswith("fr/") and n not in ENGLISH_ONLY]:
    if f"fr/{name}" not in texts:
        problems.append(f"{name}: no French version (web/src/pages/fr/)")
        continue
    if '<html lang="en' not in texts[name] or '<html lang="fr' not in texts[f"fr/{name}"]:
        problems.append(f"{name}: wrong <html lang> in one of the languages")
    en, fr = shape(name), shape(f"fr/{name}")
    for what in en:
        for item in sorted((en[what] | fr[what]).keys()):
            if en[what][item] != fr[what][item]:
                problems.append(f"{name}: {what} '{item}': {en[what][item]} in English, {fr[what][item]} in French")
problems += [f"{n}: no English version" for n in texts if n.startswith("fr/") and n.removeprefix("fr/") not in texts]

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
