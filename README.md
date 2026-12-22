# archangx.com

The ArchangX website: an Astro site built to static pages, and a small tickets API for Metatron Summit 2027
(Stripe, Cloud Run, Firestore). Published by GitHub Actions on every push: to GitHub Pages until the move to Google
Cloud, then to Firebase Hosting. No third-party scripts or fonts on the public pages.

| Page | File |
|---|---|
| Home | `web/src/pages/index.astro` |
| How it works: from first spark to signed alert | `web/src/pages/how-it-works.astro` |
| Solutions: the platform, its apps and the digital twin | `web/src/pages/solutions.astro` |
| Sponsor and exhibit (packages: `web/src/data/sponsors.ts`) | `web/src/pages/sponsor.astro` |
| Tickets: choose a city, special requests | `web/src/pages/tickets.astro` |
| Metatron Guardian: The Eternal Watch (product family landing page) | `web/src/pages/guardian.astro` |
| Guardian Uriel: wildfire intelligence | `web/src/pages/wildfire.astro` |
| Guardian Aurora: conceptual Arctic early-warning research module | `web/src/pages/guardian-aurora.astro` |
| Technology Stack of Space Data Centres | `web/src/pages/technology-stack.astro` |
| Digital Twin | `web/src/pages/digital-twin.astro` |
| Exhibitions | `web/src/pages/exhibitions.astro` |
| Metatron Summit 2027: programme, tickets and registration | `web/src/pages/summit-2027.astro` |
| Metatron Summit in Toronto, and in Montréal: passes (one page per city) | `web/src/pages/summit-2027-[city].astro` |
| FDI map: who backs Canadian space, defence tech and AI from abroad (generated from `web/public/data/fdi-map.json`) | `web/src/pages/fdi-map.astro` |
| About: mission, founder and team | `web/src/pages/about.astro` |
| Contact | `web/src/pages/contact.astro` |
| Privacy policy (footer link only) | `web/src/pages/privacy.astro` |
| Your ticket (from the ticket email; not in the nav, not indexed) | `web/src/pages/ticket.astro` |
| Tickets admin (staff; not in the nav, not indexed) | `web/src/pages/admin.astro` |

Every page except the admin one also exists in French, in `web/src/pages/fr/` (for example
`https://www.archangx.com/fr/contact.html`); the **FR / EN** link in the header switches and stays on the same page.

Documentation: [architecture and diagrams](docs/ARCHITECTURE.md) · [deployment, DNS and HTTPS](docs/DEPLOYMENT.md) ·
[operations: update, roll back, troubleshoot](docs/OPERATIONS.md) ·
[tickets: Stripe, Google Cloud setup, deploy](docs/TICKETING.md) · [design decisions](docs/DECISIONS.md) ·
[Metatron Guardian product family](docs/METATRON_GUARDIAN.md) · [FDI map: data, rules, quarterly update](docs/fdi-map.md)

## How the project is set up

| Part | What it uses | Where |
|---|---|---|
| Website | Astro, built to static HTML with one CSS file; React islands for buying tickets, the ticket page and admin | `web/` |
| Hosting | Firebase Hosting; it sends `/api/**` to the API. Production stays on GitHub Pages until the cutover | `firebase.json` |
| Backend | Tickets API: Node 22, TypeScript and Hono, in a Docker container on Cloud Run (`tickets-api`, Montreal region `northamerica-northeast1`) | `api/` |
| Database | Firestore: orders, tickets, attendees, seat counts, check-ins | `api/src/store-firestore.ts`, `firestore.rules` |
| Payments | Stripe Checkout (a redirect to Stripe's pages) and Stripe webhooks; passes and prices only in `tiers.json` | `api/src/payments.ts`, `api/src/tiers.json` |
| Email | Gmail API, sending as tickets@archangx.com (Google Workspace) | `api/src/email/` |
| Staff sign-in | Firebase Auth (Google sign-in) for `admin.html` | `web/src/components/AdminApp.tsx`, `api/src/auth.ts` |
| Daily jobs | Cloud Scheduler calls the API for reminders | `api/src/app.ts` |
| Staff log | A Google Sheet, one row per sale or staff decision | `api/src/sheets.ts` |
| Secrets | Secret Manager (Stripe keys, Slack webhooks); GitHub signs in without keys | `tools/setup_gcp.sh` |
| Logs and errors | Cloud Logging (kept 30 days) and Error Reporting, for API errors and visitors' browser errors | `api/src/alerts.ts` |
| Alerts | Slack (`#summit-tickets`, `#website-errors`, `#deployments`; `#staging-alerts` on staging) and an email from a Cloud Monitoring uptime check if the API stops answering | `tools/setup_alerts.sh` |

| | Staging | Production |
|---|---|---|
| Branch | `staging` | `main` |
| Site | https://staging.archangx.com | https://www.archangx.com |
| Google Cloud project | `archangx-staging` | `archangx-website` |
| Stripe | Sandbox | Live |
| Deploys when | Repository variable `STAGING=on` | `HOSTING=firebase` (until then: GitHub Pages, no tickets API) |

Details: [architecture](docs/ARCHITECTURE.md), [tickets, Google Cloud and logs](docs/TICKETING.md) (§8 for errors and logs).

## Edit the site
- Text: `web/src/pages/<page>.astro` · header, footer, nav: `web/src/layouts/Base.astro`, `web/src/data/nav.ts`
- Styles for every page: `web/public/assets/style.css` · ticket tiers: `api/src/tiers.json`
- Logos and icons: `web/public/assets/`
- Preview locally: `cd web && npm ci && npm run dev`, then open http://localhost:4321
- Build and check links: `cd web && npm run build`, then `python tools/check_site.py`
- Tickets API tests: `cd api && npm ci && npm test`
- FDI map: edit `web/public/data/fdi-map.json`, then `python tools/fdi_map.py` (see [docs/fdi-map.md](docs/fdi-map.md))

## CI/CD
GitHub Actions. Branches move **feature → `staging` → `main`, always by pull request**; a pull request into `main` is
accepted only from `staging`.

| When | What runs |
|---|---|
| Any pull request | `deploy-gcp.yml` tests: API type check and tests, FDI map check, site build, `astro check`, digital-twin tests, link check. No deploy |
| Push to `staging` | Tests, then deploy to staging: API image to Artifact Registry and Cloud Run, site and Firestore rules to Firebase Hosting, then a check that the site, its version and `/api/health` answer and that search engines are kept out |
| Push to `main` | Today: `deploy.yml` builds and checks the site and publishes it to GitHub Pages. After the cutover: the same steps as staging, to production |
| Every night | Production is rebuilt so that date-dependent text stays current (site only) |
| Every deploy | A message in Slack `#deployments` with the version (for the nightly rebuild, only if it fails) |

GitHub signs in to Google Cloud with Workload Identity Federation (no stored keys), and each GitHub environment
(`staging`, `production`) can deploy only its own project. A failing check stops the deploy and the live site stays
as it was. Roll back: [docs/OPERATIONS.md](docs/OPERATIONS.md) and [docs/TICKETING.md](docs/TICKETING.md).

## Domain
`web/public/CNAME` holds `www.archangx.com`. DNS stays at Squarespace: `www` is a CNAME to `archangx.github.io`,
and the bare `archangx.com` forwards to `https://www.archangx.com`. HTTPS is issued by GitHub automatically.

## Cost
US$0 on GitHub Pages. On Google Cloud with the tickets API: about US$0-5 a month within the free quotas, plus
Stripe's fees per sale.

Earlier versions (microservice pipeline on GKE, Cloud Run setup) are in the git history; the pipeline is tagged `pipeline-v1`.
