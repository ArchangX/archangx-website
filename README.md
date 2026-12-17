# archangx.com

The ArchangX website: an Astro site built to static pages, and a small tickets API for Metatron Summit 2027
(Stripe, Cloud Run, Firestore). Published by GitHub Actions on every push: to GitHub Pages until the move to Google
Cloud, then to Firebase Hosting. No third-party scripts or fonts on the public pages.

| Page | File |
|---|---|
| Home: how it fits together (Metatron Guardian on top of the Technology Stack ⇄ Digital Twin) | `web/src/pages/index.astro` |
| Metatron Guardian: The Eternal Watch (product family landing page) | `web/src/pages/guardian.astro` |
| Guardian Uriel: wildfire intelligence | `web/src/pages/wildfire.astro` |
| Guardian Aurora: conceptual Arctic early-warning research module | `web/src/pages/guardian-aurora.astro` |
| Technology Stack of Space Data Centres | `web/src/pages/technology-stack.astro` |
| Digital Twin | `web/src/pages/digital-twin.astro` |
| Exhibitions | `web/src/pages/exhibitions.astro` |
| Metatron Summit 2027: programme, tickets and registration | `web/src/pages/summit-2027.astro` |
| Metatron Summit in Toronto, and in Montreal (one page per city) | `web/src/pages/summit-2027-[city].astro` |
| FDI map: who backs Canadian space, defence tech and AI from abroad (generated from `web/public/data/fdi-map.json`) | `web/src/pages/fdi-map.astro` |
| About (Shahin Vakilinia) | `web/src/pages/about.astro` |
| Contact | `web/src/pages/contact.astro` |
| Privacy policy (footer link only) | `web/src/pages/privacy.astro` |
| Your ticket (from the ticket email; not in the nav, not indexed) | `web/src/pages/ticket.astro` |
| Tickets admin (staff; not in the nav, not indexed) | `web/src/pages/admin.astro` |

Documentation: [architecture and diagrams](docs/ARCHITECTURE.md) · [deployment, DNS and HTTPS](docs/DEPLOYMENT.md) ·
[operations: update, roll back, troubleshoot](docs/OPERATIONS.md) ·
[tickets: Stripe, Google Cloud setup, deploy](docs/TICKETING.md) · [design decisions](docs/DECISIONS.md) ·
[Metatron Guardian product family](docs/METATRON_GUARDIAN.md) · [FDI map: data, rules, quarterly update](docs/fdi-map.md)

## Edit the site
- Text: `web/src/pages/<page>.astro` · header, footer, nav: `web/src/layouts/Base.astro`, `web/src/data/nav.ts`
- Styles for every page: `web/public/assets/style.css` · ticket tiers: `api/src/tiers.json`
- Logos and icons: `web/public/assets/`
- Preview locally: `cd web && npm ci && npm run dev`, then open http://localhost:4321
- Build and check links: `cd web && npm run build`, then `python tools/check_site.py`
- Tickets API tests: `cd api && npm ci && npm test`
- FDI map: edit `web/public/data/fdi-map.json`, then `python tools/fdi_map.py` (see [docs/fdi-map.md](docs/fdi-map.md))

## Publish
Commit and push to `main`. GitHub Actions (`.github/workflows/deploy.yml`) builds `web/`, checks it and publishes
`web/dist` to GitHub Pages; the change is live on https://www.archangx.com in 2-3 minutes. After the cutover
(repository variable `HOSTING=firebase`), `.github/workflows/deploy-gcp.yml` deploys to Firebase Hosting and Cloud Run
instead: see [docs/TICKETING.md](docs/TICKETING.md).

## Domain
`web/public/CNAME` holds `www.archangx.com`. DNS stays at Squarespace: `www` is a CNAME to `archangx.github.io`,
and the bare `archangx.com` forwards to `https://www.archangx.com`. HTTPS is issued by GitHub automatically.

## Cost
US$0 on GitHub Pages. On Google Cloud with the tickets API: about US$0-5 a month within the free quotas, plus
Stripe's fees per sale.

Earlier versions (microservice pipeline on GKE, Cloud Run setup) are in the git history; the pipeline is tagged `pipeline-v1`.
