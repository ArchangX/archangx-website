# archangx.com

The ArchAngX website: an Astro site built to static pages, and a small tickets API for Metatron Summit 2027
(Stripe, Cloud Run, Firestore). Published by GitHub Actions to Firebase Hosting and Cloud Run on every push. No third-party scripts or fonts on the public pages.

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
| Metatron Summit 2027: program, tickets and registration | `web/src/pages/summit-2027.astro` |
| Metatron Summit in Toronto, and in Montréal: passes (one page per city) | `web/src/pages/summit-2027-[city].astro` |
| About: mission, founder and team | `web/src/pages/about.astro` |
| Contact | `web/src/pages/contact.astro` |
| Privacy policy (footer link only) | `web/src/pages/privacy.astro` |
| Your ticket (from the ticket email; not in the nav, not indexed) | `web/src/pages/ticket.astro` |
| Tickets admin (staff; not in the nav, not indexed) | `web/src/pages/admin.astro` |
| Page not found (both languages on one page; not in the nav, not indexed) | `web/src/pages/404.astro` |

Every page except the admin and "not found" ones also exists in French, in `web/src/pages/fr/` (for example
`https://www.archangx.com/fr/contact.html`); the **FR / EN** link in the header switches and stays on the same page.

Documentation: [architecture and diagrams](docs/ARCHITECTURE.md) · [deployment, DNS and HTTPS](docs/DEPLOYMENT.md) ·
[operations: update, roll back, troubleshoot](docs/OPERATIONS.md) ·
[tickets: Stripe, Google Cloud setup, deploy](docs/TICKETING.md) · [design decisions](docs/DECISIONS.md) ·
[Metatron Guardian product family](docs/METATRON_GUARDIAN.md)

## How the project is set up

| Part | What it uses | Where |
|---|---|---|
| Website | Astro, built to static HTML with one CSS file; React islands for buying tickets, the ticket page and admin | `web/` |
| Hosting | Firebase Hosting; it sends `/api/**` to the API | `firebase.json` |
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
| Deploys when | Repository variable `STAGING=on` | Repository variable `HOSTING=firebase` |

Details: [architecture](docs/ARCHITECTURE.md), [tickets, Google Cloud and logs](docs/TICKETING.md) (§8 for errors and logs).

## Edit the site
- Text: `web/src/pages/<page>.astro` · header, footer, nav: `web/src/layouts/Base.astro`, `web/src/data/nav.ts`
- Styles for every page: `web/public/assets/style.css` · ticket tiers: `api/src/tiers.json`
- Logos and icons: `web/public/assets/`
- Preview locally: `cd web && npm ci && npm run dev`, then open http://localhost:4321
- Build and check links: `cd web && npm run build`, then `python tools/check_site.py`
- Tickets API tests: `cd api && npm ci && npm test`

## Run locally for debugging
Needs Node 22.23.4 or newer, and Python 3 for the link checker. No Stripe, Google Cloud or email account is needed: the API
runs in **demo mode**, with data in memory, a fake checkout page, and emails printed in its terminal.

**Only the pages** (no ticket sales; a registration form instead): `cd web`, `npm ci`, `npm run dev`, then open
http://localhost:4321.

**The site with the tickets API**: two terminals, both starting at the root of the repository.

1. The API, on http://localhost:8080:
   ```bash
   cd api
   npm ci
   cp .env.example .env     # first time only; never commit .env
   npm run dev
   ```
   Before 5 January 2027, set `NOW=2027-01-06` in `api/.env` to see passes on sale. It should print `LOCAL DEMO MODE`;
   http://localhost:8080/api/health answers `{"ok":true,"version":"dev"}`.
2. The site, on http://localhost:4321. In PowerShell:
   ```powershell
   cd web
   npm ci
   $env:PUBLIC_API_BASE="http://localhost:8080/api"; $env:PUBLIC_DEV_ADMIN_TOKEN="local-demo"
   $env:BUILD_DATE="2027-01-06"     # only if you set NOW: use the same date
   npm run dev
   ```
   In bash: `PUBLIC_API_BASE=http://localhost:8080/api PUBLIC_DEV_ADMIN_TOKEN=local-demo BUILD_DATE=2027-01-06 npm run dev`

Then try http://localhost:4321/summit-2027.html (buy a pass; promo code `PARTNER10`), the ticket link printed in the API
terminal, and http://localhost:4321/admin.html (staff page, no sign-in). Both servers reload when you save a file;
restarting the API erases its orders and tickets.

**Breakpoints**
- Site: the browser's developer tools (F12), *Sources*. Code at the top of an `.astro` file runs in the terminal, not in
  the browser: use `console.log` there.
- API: in `api/`, run this instead of `npm run dev`, then open `chrome://inspect` in Chrome, or use *Debug: Attach to Node
  Process* in VS Code:
  ```bash
  node --inspect --env-file-if-exists=.env --watch --import tsx src/server.ts
  ```

**If it does not start**
- `EACCES` or `EADDRINUSE`: another program uses the port (on Windows, often IIS). For example, to use 8090 and 4331: in
  `api/.env` set `PORT=8090`, `API_URL=http://localhost:8090`, and `SITE_URL` and `CORS_ORIGINS` to `http://localhost:4331`;
  set `PUBLIC_API_BASE` to `http://localhost:8090/api`, and start the site with `npm run dev -- --port 4331`.
- Calls to the API fail in the browser: `CORS_ORIGINS` must be exactly the address of the site, port included.

With a real Stripe sandbox: [docs/TICKETING.md](docs/TICKETING.md), "Local development". Checks to run before a push:
[docs/HANDOFF.md](docs/HANDOFF.md), "Checks before any push".

## CI/CD
GitHub Actions. Branches move **feature → `staging` → `main`, always by pull request**; a pull request into `main` is
accepted only from `staging`.

| When | What runs |
|---|---|
| Any pull request | `deploy-gcp.yml` tests: API type check and tests, site build, `astro check`, digital-twin tests, link check. No deploy |
| Push to `staging` | Tests, then deploy to staging: API image to Artifact Registry and Cloud Run, site and Firestore rules to Firebase Hosting, then a check that the site, its version and `/api/health` answer and that search engines are kept out |
| Push to `main` | The same steps as staging, to production |
| Every night | Production is rebuilt so that date-dependent text stays current (site only) |
| Every deploy | A message in Slack `#deployments` with the version (for the nightly rebuild, only if it fails) |

GitHub signs in to Google Cloud with Workload Identity Federation (no stored keys), and each GitHub environment
(`staging`, `production`) can deploy only its own project. A failing check stops the deploy and the live site stays
as it was. Roll back: [docs/OPERATIONS.md](docs/OPERATIONS.md) and [docs/TICKETING.md](docs/TICKETING.md).

## Domain
DNS stays at Squarespace: `www` is a CNAME to `archangx-website.web.app`, and the bare `archangx.com` redirects to
`https://www.archangx.com`. Firebase issues and renews the HTTPS certificates. Records: [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md).

## Cost
About US$0-5 a month on Google Cloud within the free quotas, plus Stripe's fees per sale.

Earlier versions (microservice pipeline on GKE, Cloud Run setup) are in the git history; the pipeline is tagged `pipeline-v1`.
