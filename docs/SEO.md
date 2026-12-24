# Search engines and AI search

**Live site visible, test site hidden.** One switch decides: `PUBLIC_STAGING=1` at build time, which `deploy-gcp.yml`
sets for everything except `main`.

| | Live (www.archangx.com) | Test (staging.archangx.com) |
|---|---|---|
| Pages | may be indexed, except `ticket.html` and `admin.html` | all say `noindex` (`Base.astro`) |
| Images, data files | normal | `X-Robots-Tag: noindex` header, added in `deploy-gcp.yml` |
| `sitemap.xml`, `robots.txt` | generated after the build (`web/search-files.mjs`) | not generated |

The test site has no `robots.txt` on purpose: one that blocks crawlers would stop them from reading `noindex`, and a
blocked address can still be listed. `tools/check_site.py` fails the deploy if either site is the wrong way round.

**What each page has**
- Its own title and description, canonical address and share image (1200 × 630; `python tools/og_images.py`).
- Its address in the other language (`hreflang`: en-CA, fr-CA, and English as the default). French pages have their own
  title, description and canonical address, and are in the sitemap; the share images are the English ones.
- Structured data from `web/src/data/seo.ts`: company and website (home), breadcrumbs (`Crumbs.astro`), the Summit
  event (`summit-2027-<city>.html`) and Shahin's profile (`about.html`). Only facts that are visible on the site.
- The Summit has one page per city, because Google lists events from pages about a single event. When a venue is
  confirmed, update `venue` and add `venueName` and `streetAddress` to the city in `api/src/tiers.json`.

**AI search.** Google says its AI answers need no special files or markup, so there is no `llms.txt`. `robots.txt`
allows every crawler, including those that collect training data (GPTBot, ClaudeBot). To refuse training but stay in AI
search, add `User-agent: GPTBot`, `User-agent: ClaudeBot` and `Disallow: /` as a separate group.

**When the live site is up:** add it to Google Search Console and Bing Webmaster Tools, submit
`https://www.archangx.com/sitemap.xml`, and test a city page at https://search.google.com/test/rich-results.
