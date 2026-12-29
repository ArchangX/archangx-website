# CLAUDE.md

Guidance for Claude Code (and people) working in this repository.

> **Status (24 December 2026):** the site and the tickets API run on Google Cloud since 23 December 2026; passes go on sale on
> 5 January 2027. Open decisions and the remaining steps: `docs/HANDOFF.md`.

## What this is
The ArchAngX company website, https://www.archangx.com: an Astro site (`web/`) built to static HTML with one CSS
file, plus a small tickets API (`api/`, Node/TypeScript on Cloud Run, Firestore, Stripe) for Summit ticket sales.
**Every push to `main` goes live in a few minutes**, on Firebase Hosting (the site) and Cloud Run (the API), in Google Cloud
project `archangx-website`. GitHub Pages is switched off (decision D22). Tickets: `docs/TICKETING.md` (decisions D12, D13).

## Layout
- `web/`: the website (Astro). `web/src/pages/<page>.astro` is one page each (URL `<page>.html`);
  `web/src/layouts/Base.astro` holds the `<head>`, header and footer of every page; `web/src/data/nav.ts` is the nav;
  `web/src/components/*.tsx` are the React islands (TicketPicker with BuyFlow, the step-by-step purchase; TicketView, AdminApp) and `RegisterDialog.astro` the
  registration form shown only in a build without the API; `PassCard`, `Route`, `Faq`, `MailForm` (emails the team through `/api/contact`, decision D24) and `Globe` are shared pieces. `web/src/twin/` is the 3D digital-twin preview on `digital-twin.html`, kept apart from the site's code
  (Three.js; partly copied from the digital-twin repository: read its README.md before changing it). `web/public/` is copied as is: `assets/style.css` (shared by every page), logos and icons in
  `assets/`, and `CNAME` and `.nojekyll` (left from GitHub Pages). Build output: `web/dist/` (not committed).
- French: `web/src/pages/fr/<page>.astro` is the French twin of each page (URL `fr/<page>.html`; `admin` is English only, `404` has both languages on one page).
  Shared texts (nav, forms, error messages): `web/src/i18n/`, and the `fr` fields in `web/src/data/`. Decision D21.
- `api/`: tickets API. `api/src/tiers.json` holds the ticket tiers, shared with the Summit page. Tests: `api/test/`.
- `tools/check_site.py`: link checker for the built site (`web/dist`), run by CI before deploying; also fails when a page
  and its French twin differ in sections, links or structure.
- `web/search-files.mjs`: writes `sitemap.xml` and `robots.txt` for the live site only; `web/src/data/seo.ts`:
  structured data; `tools/og_images.py` (dev-only): share images. The test site stays hidden: `docs/SEO.md`.
- `tools/fingerprint_assets.sh`: CI-only cache busting; adds `?v=<content hash>` to every `assets/...` URL in the
  built copy, so browsers fetch changed CSS and images without a cache clear. It rewrites files in place: run it only
  on `web/dist` in CI.
- `tools/setup_gcp.sh`: one-time Google Cloud setup of staging or production, run in Cloud Shell; `tools/setup_alerts.sh`:
  Slack webhooks and the "API is down" email. Errors, logs and messages: `docs/TICKETING.md` §8, `api/src/alerts.ts`;
  `tools/slack_deploy.sh` (CI only) reports deploys to Slack; `tools/version.sh` gives the version shown at the bottom
  right of every page.
- `.github/workflows/deploy-gcp.yml`: tests every PR and push, checks the branch rule, and deploys `staging` or `main` to
  Cloud Run and Firebase Hosting (`firebase.json`, `firestore.rules`); rebuilds production every night. The repository variables
  `STAGING=on` and `HOSTING=firebase` switch these deploys on: keep both. `.github/workflows/deploy.yml` is the old GitHub Pages
  deploy; `HOSTING=firebase` keeps it off.
- `docs/`: ARCHITECTURE, DEPLOYMENT (DNS/HTTPS), OPERATIONS (update, roll back, troubleshoot), TICKETING (Stripe,
  Google Cloud setup, deploy, ticket operations), DECISIONS (design records), and `docs/events/` (event material,
  e.g. the Luma pack for Summit 2027).

Pages: `index`, `how-it-works`, `solutions`, `sponsor` (packages: `web/src/data/sponsors.ts`), `tickets` (choose a city), `guardian` (Metatron Guardian landing), `wildfire` (Guardian Uriel), `guardian-aurora`, `technology-stack`,
`digital-twin`, `exhibitions`, `summit-2027`, `summit-2027-toronto` and `summit-2027-montreal` (one file, `summit-2027-[city].astro`), `about`, `contact`, `privacy` (privacy policy; footer link only; it must
describe what the site really collects, so update it when a form, payment flow or service provider changes; its
tickets paragraphs switch with `PUBLIC_API_BASE`), and, outside the nav and not indexed, `ticket` (an attendee's
ticket, opened from their email) and `admin` (staff). Product rules for Guardian: `docs/METATRON_GUARDIAN.md`
and decision D8 (Guardian Aurora is conceptual and non-operational; readiness labels; no unverified performance claims).

## Commands
```bash
cd web && npm ci && npm run dev         # preview at http://localhost:4321 (no API: registration form, no ticket sales)
cd web && npm run build                 # build web/dist; BUILD_DATE=2027-01-02 previews a later day
cd web && npm test                      # the digital twin's orbit checks (web/src/twin)
python tools/check_site.py              # checks web/dist: must report 0 problems before pushing
cd api && npm ci && npm test            # tickets API tests; npm run dev runs it locally (in-memory, emails printed)
```
Node 22.23.4 or newer and Python 3. Local API + site together: `docs/TICKETING.md`, "Local development".

## Rules when editing
- **Header and footer come from `web/src/layouts/Base.astro`; the nav from `web/src/data/nav.ts`.** Add or rename a
  page there, once; every page must be in a footer column. A page passes `nav="<page>.html"` to `<Base>` to get `aria-current="page"`. `privacy.html` is in
  the footer only.
- **Every text change is made in both languages**: the page and its twin in `web/src/pages/fr/`. The build check compares
  structure, not wording, so a changed sentence is easy to forget. Text used by components goes through `tr("English text")`,
  with its French in `web/src/i18n/ui.ts` (`npx astro check` fails if it is missing). Canadian French; no-break spaces are
  added by the build. In `fr/`, assets are `../assets/...`, links between pages stay `contact.html`, and `path` has no `fr/`.
- A new page: copy an existing `web/src/pages/*.astro`, then set the `<Base>` props (`title`, `description`, `path`
  for the canonical URL, `ogTitle`/`ogDescription`/`ogImage` if different, `nav`), use `<Crumbs>` for the breadcrumbs, add it to `nav.ts` if it belongs
  in the nav, and add it to the page table in `README.md`.
- Page text in `.astro` files is HTML, except that `{` and `}` start expressions: write them as `{"{"}` in text.
  Keep existing inline scripts as `<script is:inline>` so they run as before.
- Ticket types, prices, seats and sale dates: `api/src/tiers.json` only (the API and the pages read it), then
  `npm run stripe:sync` in `api/` so that Stripe charges the same. Never type a price in a page: use `fromPrice` from
  `web/src/data/tickets.ts`. What a pass includes: `web/src/data/passes.ts`. Promo codes live in Stripe only, never in this
  public repository (`docs/TICKETING.md` §1).
- Styles go in `web/public/assets/style.css`; reuse existing classes (`wrap`, `block`, `head`, `cards`, `card`, `btn`,
  `eyebrow`, `two`, `idea`, `offer`, ...) rather than adding inline styles. The design is dark ("Version G", decision D20);
  `cream` makes a section light. Fonts are self-hosted in `web/public/assets/`.
- No third-party fonts, scripts, analytics or embeds (decision D4). Deliberate exceptions: Google Tag Manager for visit
  statistics, on the live site only and only after the visitor accepts (`TagManager.astro`, first in the `<head>`, started by `CookieBanner.astro`; decision D23: a new tag in the
  container needs a matching privacy policy first); the Summit
  registration form of a build without the API (`RegisterDialog.astro`, not on the live site) POSTs to FormSubmit
  (`formsubmit.co`) and rejects personal email domains;
  payment happens on Stripe's own pages (a redirect, no Stripe script on ours); `admin.html` (staff only) uses
  Firebase Auth. React islands are bundled and self-hosted. The contact, sponsor and request forms go through our own API (D24).
- Never commit Stripe keys, `.env` files or service account keys. Secrets live in Secret Manager; GitHub uses
  Workload Identity Federation (no key). Develop against a Stripe sandbox.
- Biography content on `about.html` must come only from information Shahin has provided (decision D6). Don't
  invent degrees, roles or claims.
- Reference assets as plain relative paths in double quotes (`href="assets/style.css"`, `url(emblem.png)`). Never
  add `?v=` version strings by hand; the deploy adds them.
- Line endings are LF (`.gitattributes`); keep files UTF-8.
- Run `npm run build` (in `web/`) and `python tools/check_site.py` after any change to links, images or page names,
  and `npm test` (in `api/`) after any change to the API or `tiers.json`. A failing check makes the deploy fail and
  the live site stays unchanged.

## Publishing and rollback
- **Branches: feature → staging → main, always by pull request.** Work on `feature/...`, merge into `staging`, test on
  the staging site, then merge `staging` into `main`. Never push to `staging` or `main` directly.
- Push to `main` = deploy to production (Google Cloud project `archangx-website`, live Stripe). Push to `staging` = deploy to
  staging (project `archangx-staging`, Stripe sandbox).
- **Every pull request from `staging` into `main` has a `## Release notes` section** in its description: what changes for visitors,
  buyers and the team, in plain words, one bullet each, then anything to do after the release. CI drafts it from the pull request
  titles (`tools/release_notes.py`); replace that draft, marker line included. It is posted in Slack `#deployments` once the release is
  live, so never put anything confidential in it (the repository is public too).
- Roll back at once in the Firebase console (site) and with Cloud Run revisions (API), then revert the commit through the usual
  pull requests: `docs/OPERATIONS.md`.
- Domain DNS is at Squarespace (`www` CNAME to `archangx-website.web.app`, bare domain A `199.36.158.100`); don't touch
  MX/TXT records, as Google Workspace email depends on them. See `docs/DEPLOYMENT.md`.

## History
The earlier FastAPI/GKE microservice version lives in git history (tag `pipeline-v1`); it's not used any more.
