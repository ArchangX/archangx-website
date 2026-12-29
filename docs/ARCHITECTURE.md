# ArchAngX website: architecture

**What it is.** www.archangx.com is a static website (Astro, in English and French) on Firebase Hosting, plus a small tickets
API on Cloud Run for the Summit, with Firestore and Stripe. GitHub Actions publishes both. DNS stays with Squarespace (the
domain registrar). No third-party script, font or tracker on the public pages. The tickets part in detail: [TICKETING.md](TICKETING.md).

## 1. Request path: a visitor opens the site

```mermaid
flowchart LR
  V[Visitor's browser] -->|1. look up www.archangx.com| DNS[Squarespace DNS<br/>nsb1-4.squarespacedns.com]
  DNS -->|CNAME archangx-website.web.app| FH[(Firebase Hosting CDN)]
  V -->|2. HTTPS request| FH
  FH -->|3. static files:<br/>HTML, CSS, images| V
  FH -->|/api/** only| API[Tickets API<br/>Cloud Run, Montréal]
  API --> FS[(Firestore)]
  API --> S[Stripe]
  B[archangx.com<br/>bare domain] -.->|A 199.36.158.100,<br/>301 redirect to www| FH
```

| Name | DNS record (Squarespace) | Result |
|---|---|---|
| `www.archangx.com` | `CNAME archangx-website.web.app` | serves the site and `/api` |
| `archangx.com` | `A 199.36.158.100` | Firebase redirects to `https://www.archangx.com` |
| `staging.archangx.com` | `CNAME archangx-staging.web.app` | the test site, a separate Google Cloud project |
| `@` MX / TXT | Google Workspace (`smtp.google.com`, SPF, DKIM) | email, unaffected by the website |

## 2. Publishing path: a change goes live

```mermaid
flowchart LR
  E[Feature branch] -->|pull request| ST[staging]
  ST -->|pull request| M[main]
  M --> A[GitHub Actions<br/>.github/workflows/deploy-gcp.yml]
  A --> T{Tests, build and<br/>tools/check_site.py pass?}
  T -- no --> X[Run fails,<br/>live site unchanged]
  T -- yes --> I[API image to<br/>Artifact Registry,<br/>then Cloud Run]
  I --> F[tools/fingerprint_assets.sh<br/>assets/x.css → assets/x.css?v=hash]
  F --> D[Firebase Hosting<br/>and Firestore rules]
  D --> C[Check: the site, its version<br/>and /api/health answer]
```

A push to `staging` does the same for the test site. Production is also rebuilt every night, so date-dependent text (the
Summit's price steps and sale dates) stays current. The tests run before every publish, so a broken link or a missing image
stops the deploy instead of reaching visitors.

**Caching** (`firebase.json`). Pages are cached for 5 minutes, files in `assets/` for a day, and `_astro/` files, whose names
change with their content, for a year; `ticket.html` and `admin.html` are never stored. The fingerprint step adds a content hash
to every `assets/...` URL in the published copy, so a changed file gets a new URL and is fetched at once. Each deploy also clears
Firebase's own cache. Nobody needs to clear their browser cache. The source files keep plain URLs (see [DECISIONS.md](DECISIONS.md), D7).

## 3. Site map

```mermaid
flowchart TB
  H[index.html<br/>Home: how it fits together] --> G[guardian.html<br/>Metatron Guardian]
  G --> W[wildfire.html<br/>Guardian Uriel]
  G --> AU[guardian-aurora.html<br/>Guardian Aurora]
  H --> S[technology-stack.html<br/>Technology Stack]
  H --> T[digital-twin.html<br/>Digital Twin]
  H --> X[exhibitions.html<br/>Exhibitions]
  H --> AB[about.html<br/>About]
  H --> CO[contact.html<br/>Contact]
  H -.->|footer| PR[privacy.html<br/>Privacy policy]
  G <-->|runs on| S
  S <-->|modelled by| T
  T -->|protects the mission of| W
  AU --> T
  X --> SU[summit-2027.html<br/>Metatron Summit 2027]
  X --> CO
  AB --> CO
```

The content model mirrors the company's own architecture: **Metatron Guardian (Guardian Uriel) is the product on top**,
running on the **Technology Stack**, which the **Digital Twin** models. Those three pages cross-link through a
"Connected" strip, and the home page draws the same structure.

## 4. Repository layout

```
web/                       the website (Astro), built to web/dist
  src/pages/*.astro        the pages (HTML in a shared layout); URL = <name>.html
  src/layouts/Base.astro   <head>, header and footer of every page
  src/data/nav.ts          the header and footer navigation
  src/components/          React islands (tickets, ticket page, admin) and the registration form of a build without the API
  public/                  copied as is into the build:
  assets/style.css         one stylesheet for all pages (brand palette and components)
  assets/logo.png          full logo, light backgrounds      (from Logo/Files/logo, 900 px; lettering redrawn as ArchAngX)
  assets/logo-dark.png     full logo with white wordmark, dark backgrounds
  assets/emblem*.png       wings-and-flame emblem (section marks, header, watermarks)
  assets/favicon.ico, apple-touch-icon.png
  assets/sdc-io-*.jpg      SDC-IO architecture diagrams (Exhibitions slideshow)
  CNAME, .nojekyll         left from GitHub Pages; Firebase does not use them
api/                       tickets API (Node/TypeScript, Cloud Run, Firestore, Stripe); src/tiers.json = ticket tiers
firebase.json, firestore.rules   Firebase Hosting (with /api/** to Cloud Run) and Firestore rules
tools/check_site.py        link and file checker for the built site, run locally and in CI
tools/fingerprint_assets.sh   cache busting: adds ?v=<hash> to asset URLs, CI only
.github/workflows/deploy-gcp.yml   tests; deploy to Cloud Run and Firebase Hosting
.github/workflows/deploy.yml   the old GitHub Pages deploy, kept off by HOSTING=firebase
docs/                      this documentation
```

## 5. Components and their responsibilities

| Component | Responsibility | Owner / where to change it |
|---|---|---|
| Pages (`web/src/pages/*.astro`) | Content of each page | edit the HTML, push |
| Layout and nav (`web/src/layouts/Base.astro`, `web/src/data/nav.ts`) | Head, header and footer of every page | edit once, push |
| Tickets API (`api/`) and tiers (`api/src/tiers.json`) | Sales rules, tickets, emails, check-in | [TICKETING.md](TICKETING.md) |
| Stylesheet (`web/public/assets/style.css`) | Look and layout of every page | edit, push |
| Contact, sponsor and special request forms | Sent to our API (`POST /api/contact`), which emails contact@archangx.com; nothing is stored | `web/src/components/MailForm.astro`, `contact()` in `api/src/service.ts` |
| Link checker (`tools/check_site.py`) | Blocks a deploy with a broken link or missing file | Python, no dependencies |
| Asset fingerprinting (`tools/fingerprint_assets.sh`) | Gives changed CSS and images new URLs, so browsers never show stale styles | Bash, runs in CI only |
| GitHub Actions workflow | Test, build and publish on every push to `staging` or `main` | `.github/workflows/deploy-gcp.yml` |
| Firebase Hosting | Hosting, CDN, HTTPS certificates, bare-domain redirect, `/api/**` to Cloud Run | `firebase.json`; Firebase console → Hosting |
| Squarespace DNS | Points the domain at Firebase; keeps the Google Workspace email records | Squarespace → Domains → archangx.com → DNS |

## 6. Security and privacy

- The API on Cloud Run and Firestore hold orders and tickets (in Montréal); browsers cannot reach Firestore (`firestore.rules`),
  staff sign in with ArchAngX Google accounts, Stripe keys sit in Secret Manager, and GitHub deploys with Workload
  Identity Federation (no stored key). Details: [TICKETING.md](TICKETING.md).
- On the public pages: no external fonts or trackers. Visit statistics (Google Tag Manager) load on the live site only, only after
  the visitor accepts, and never on the ticket or admin pages (decision D23).
- The contact, sponsor and request forms go to our own API, which emails them to the team and keeps no copy (decision D24).
- Buying a pass sends the buyer's and attendees' details to our API, and payment happens on Stripe's own page.
- The former registration form (`RegisterDialog.astro`), which posts to FormSubmit (formsubmit.co), appears only in a build
  without the API (`PUBLIC_API_BASE` empty). It is not on the live site.
- `privacy.html` (linked from every footer, and from the registration form) is the public privacy policy. It must
  match what the site really does: update it whenever a form, a payment flow or a service provider is added or changed.
- HTTPS everywhere: certificates for `www.archangx.com` and `archangx.com` are issued and renewed by Firebase; `http://`
  redirects to `https://`.
- The domain stays verified on GitHub (the `_github-pages-challenge-…` TXT records), so nobody else can publish a GitHub Pages
  site under it.
- Publishing requires push access to `ArchangX/archangx-website`. The GitHub environment `production` deploys only from `main`,
  and each Google Cloud project accepts only its own environment.

## 7. Cost

About US$0-5 a month on Google Cloud within the free quotas, plus Stripe's fees per sale (TICKETING.md, Cost) and the domain
registration (Squarespace, renews 2027-07-28).

See also: [DEPLOYMENT.md](DEPLOYMENT.md) (DNS, HTTPS), [OPERATIONS.md](OPERATIONS.md)
(updating content, troubleshooting, rollback), [DECISIONS.md](DECISIONS.md) (why this design).
