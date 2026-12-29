# Design decisions

Short records of the choices behind the website, so they can be revisited deliberately.

## D1. A static site, not an application (2026-10-26)

**Context.** The first version was a FastAPI microservice pipeline (gateway, five workers, PostgreSQL) on GKE
Autopilot, kept in git history under the tag `pipeline-v1`. The goal turned out to be a company website.
**Decision.** Plain HTML and CSS, no backend.
**Why.** Nothing on the site needs a server: content changes by commit, and the contact form can compose an email
in the visitor's own mail app. A cluster would cost about US$110-150 a month and need upkeep for no benefit.
**Revisit when.** The site needs logins, stored submissions or dynamic data. *(Revisited: superseded by D12 and D13.)*

## D2. GitHub Pages, not Cloud Run or GKE (2026-10-26)

**Options.** GKE Autopilot (~US$110-150/month), Cloud Run with domain mapping (~US$0 but needs a GCP project,
service accounts and Workload Identity Federation), GitHub Pages (US$0, no cloud account).
**Decision.** GitHub Pages, published by GitHub Actions.
**Why.** Lowest cost and fewest moving parts; HTTPS, CDN and deploys are built in; the code and the hosting live in
one place. Trade-off: the repository must be public on a free GitHub account, which is fine for a public website.
**Revisit when.** The site needs server-side code (Cloud Run is the next step up; the setup is in git history at
commit `0717764`). *(Revisited: superseded by D13.)*

## D3. DNS stays at Squarespace (2026-10-26)

**Decision.** Keep Squarespace as registrar and DNS host; replace only the website records.
**Why.** The domain is registered there until 2027-07-28 and Google Workspace email depends on records already in
place there. Moving DNS would add risk to email for no gain.

## D4. No third-party resources on the pages (2026-10-26)

**Decision.** No external fonts, scripts, analytics or embeds; system font stacks; images served from the repo.
**Why.** Faster pages, no tracking of visitors, nothing that can break or change outside our control.

## D5. Content mirrors the company architecture (2026-10-26)

**Decision.** ML Wildfire Detection is presented as the application on top of the Technology Stack, which the
Digital Twin models; the three pages cross-link and the home page draws the same structure.
**Why.** That is how the work is actually built: the twin and the stack are designed as a pair, and detection
depends on both.

## D6. Biography only from verified sources (2026-10-26)

**Decision.** The About page states only what Shahin's own documents show (role, programme, areas of work).
**Why.** A public biography must be accurate. Degrees, prior roles, a photo or a LinkedIn link are added when
Shahin provides them.
**Update (2026-11-08).** Shahin provided his PhD, his prior roles (NVIDIA technologies at Nutrien, Architect of
Data Systems at Invest in Canada, satellite, risk management, Ericsson, Telus, Google Cloud Platform) and his
LinkedIn URL (linkedin.com/in/vakilinia). The About page uses those plus what the public profile shows (Concordia
University 2011-2015 and thesis topic, Telesat, GCP support as a Telus vendor, ETS). Exact titles and dates for the
other roles are still to be added from Shahin.
**Update (2026-11-08, later).** Shahin added: about three years with NVIDIA edge GPUs at Nutrien, Risk Model
Architect at EQ Bank, public-sector data architect (Invest in Canada), 5G and cloud data centre automation at
Ericsson, PwC, a bachelor's and master's in electrical and computer engineering, many published papers, the Frank
Gehry dream and being a proud Canadian. No public Google Scholar profile was found, so the page links a Scholar
search and ORCID 0000-0002-6281-9543 (the ID publication databases list for his papers).
**Update (2026-12-28).** The founder biography was replaced with a supplied text. New facts in it: self-funded company,
a 40-person team at Telesat, credit risk at EQ Bank, mining sites at Nutrien, about 25 peer-reviewed papers, teaching
cloud computing at the University of Toronto, and working in English and French.

## D7. Cache busting at deploy time, not in the source (2026-11-07)

**Context.** GitHub Pages serves every file with `Cache-Control: max-age=600`, and the headers can't be changed.
After the design refresh, visitors who reloaded saw the new pages with the old cached stylesheet until they did a
hard reload.
**Decision.** The deploy workflow runs `tools/fingerprint_assets.sh`, which appends a content hash to every
`assets/...` URL (`style.css?v=3f9a1c02be`) in the published copy. Source files keep plain URLs.
**Why.** A changed file gets a new URL, so browsers fetch it at once; an unchanged file keeps its URL and stays
cached. No manual version bumps to forget, and local preview is unaffected.
**Revisit when.** The site moves to a host that allows custom cache headers, or gains a build step.

## D8. Metatron Guardian: honest readiness, Aurora stays conceptual (2026-11-08)

**Context.** The wildfire work became a product family, Metatron Guardian (`guardian.html`), with Guardian Uriel
(wildfire intelligence, the former ML Wildfire Detection page at the same URL) and Guardian Aurora (Arctic early
warning). Brand language and diagrams: `docs/METATRON_GUARDIAN.md`.
**Decision.** Every capability on the Guardian pages carries a readiness label: Designed (written down in the
research), Prototype (running in the digital twin on synthetic data) or Research target (not yet built). Guardian
Aurora is presented only as a conceptual, non-operational research module: no target tracking, interception
guidance, launch-location estimation or engagement functionality, no realistic trajectories in the twin, synthetic
data only, and no detection-performance claims without verified evidence. The spiritual names are described as a
posture (a constant watch), never as a technological capability.
**Why.** The pages are read by agencies, operators and investors. Overstating readiness or implying an operational
defence capability would damage credibility and could carry regulatory consequences.
**Revisit when.** Flight data or an approved programme changes a label or Aurora's status; change the page and this
record together.

## D10. Seraphim renamed Metatron (2026-11-16)

**Context.** Shahin renamed the platform: the space data centre and its technology stack, the Guardian product family,
the digital twin and the 2027 summit are now called Metatron (Metatron Guardian, Metatron Summit 2027).
**Decision.** Every page, document and file name in this repository uses Metatron. Page URLs did not contain the
name, so no links changed. The word inside the two SDC-IO diagrams on `exhibitions.html` was repainted in Segoe UI
to match; redraw them from their source if one exists. The Space Data Centre repository keeps its own names
(`Seraphim_Guardian/`).
**Revisit when.** Text on outside platforms (Luma, LinkedIn, Stripe product descriptions) is updated by hand.

## D11. FDI map generated from one data file (2026-11-25)

*(Withdrawn 2026-12-27: the page, its data, tools and CI check were removed. They remain in git history.)*

**Context.** The FDI map (`fdi-map.html`) shows foreign investors and partners and the Canadian space, defence-tech
and AI companies they back. It is refreshed every quarter, and its figures must never drift from the data or be
typed by hand. The site has no build step (D1) and no third-party scripts (D4).
**Decision.** `web/public/data/fdi-map.json` is the single source of truth and is published for download.
`tools/fdi_map.py` (Python standard library) validates it and writes the map (inline SVG), the table, the counts and
the three headline figures into marked blocks of the page, the same pattern as the ticket cards. CI runs it with
`--check`, so invalid data or a stale page stops the deploy. A short inline script adds highlighting, the details
panel, the filters and the map/table switch; without it the page still shows both. No charting library.
`tools/fdi_map_png.mjs` makes the share images with the browser already installed, so it adds no dependency. The
validator also rejects private research fields and an excluded name, because the map is public.
**Revisit when.** The data outgrows a single page (hundreds of links), or a French version is added: the visible
strings are in `tools/fdi_map.py` and the page.


## D12. Tickets: Stripe for payments, Firestore for attendees (2026-12-15)

*(Narrowed by D14: two events, paid passes only, receipts instead of invoices, printed badges.)*

**Context.** From 1 January 2027 Summit passes are paid (from CA$2,499), with several tiers, promo codes, free tiers
for partner agencies, students and the hackathon, and a review of each registration.
**Options.** Shopify (a retail store: tickets need a third-party app, a monthly plan and a second storefront);
Luma (tiers, coupons, approval and check-in built in; 5% platform fee on the free plan, or US$59/month for Luma Plus;
the buyer leaves our site and the data lives at Luma); Stripe alone (payments, promo codes, tax, invoices, but no
attendee records, free tiers, review or check-in); Stripe plus our own small backend.
**Decision.** Stripe Checkout for payments, promo codes, receipts and invoices; a small API on Cloud Run with
Firestore for orders, tickets, seat counts and check-in; email from tickets@archangx.com through the Gmail API.
Stripe stays the source of truth for money, Firestore for attendees; webhooks keep them in step. For 1 January,
before the API is live, Stripe Payment Links sell the passes (Phase 0). Fixed tax rates per city, because event
admission is taxed where the event is held. Details: `docs/TICKETING.md`.
**Why.** No platform fee, purchase on our own domain, our own attendee data, automatic domain-based free tiers, and
the same system serves later events. Google Cloud keeps attendee data in Canada (Montréal) for about US$0-5 a month.
**Trade-off.** We build and maintain check-in, emails and the admin page that Luma would provide; Luma Plus remains
the fallback.
**D4 still holds.** Stripe Checkout is a redirect to Stripe's page, not a script on ours. The only third-party code
on our pages is Firebase Auth on `admin.html`, which only staff open.
**Revisit when.** Ticketing needs seating plans, multi-currency, or an event-platform audience (then compare with
Luma or Eventbrite again).

## D13. Astro on Firebase Hosting, replacing hand-copied HTML on GitHub Pages (2026-12-15)

**Context.** Tickets need server code (D1 and D2 said: revisit then). Copying the header and footer into every page
had become error-prone.
**Decision.** The site is an Astro project in `web/`, built to static HTML with the same URLs (`about.html`; build
format "file"). A shared layout (`web/src/layouts/Base.astro`) and one nav list (`web/src/data/nav.ts`) replace the
copied header and footer. React is used only for the interactive parts (ticket picker, ticket page, admin page),
as Astro islands; every other page ships no JavaScript beyond what it had. Hosting moves to Firebase Hosting, which
forwards `/api/**` to Cloud Run on the same domain. Until the cutover, GitHub Pages keeps publishing the same build
without the API (Phase 0), and a nightly rebuild keeps date-dependent text current. Supersedes D1 and D2.
**Why.** One build serves both phases. The pages stay static and fast, and their output is identical to the old
HTML (verified page by page). The site, API and data all live in one Google Cloud project, deployed with keyless
GitHub sign-in (Workload Identity Federation).
**Revisit when.** The site needs server-rendered pages, or a French version (Astro i18n routing).

## D14. Two events, paid passes only, receipts, printed badges (2026-12-15)

**Context.** After D12 the business narrowed the scope: only the two Summit events (Toronto and Montreal 2027); no
free passes (the partner-agency, hackathon and online tiers go); discounts only through promo codes; a receipt is
enough, no company invoices; and printed badges for every attendee. Eventbrite (about CA$90 more per CA$2,499
pass), Luma Plus (same fees, ready-made check-in) and Payment Links alone (no QR or badge data) were compared again.
**Decision.** Keep the custom system (D12), narrowed: two paid tiers in `tiers.json`; Checkout without
`invoice_creation` or tax-ID collection (Stripe's receipt email, linked from our order confirmation); the
purchase-order invoice path removed. Badges are printed from `admin.html` (4 × 3 in, a Letter sheet of 6 or one per
label) with the ticket's QR code; attendees set the name on their badge on their ticket page by a badge deadline
(14 days before their event), with reminders; staff create speaker, staff, sponsor, press and volunteer tickets.
The free-until-31-December registration stays, as the live site promises. The review machinery stays in the code
(`review` per tier) but no tier uses it.
**Why.** Badges need clean per-attendee details and one QR for badge and check-in: the custom system already holds
both, so badges cost a page, not a new tool. It keeps the lowest fees and the purchase on our own site.
**Revisit when.** More events are planned, or companies ask for invoices (turn `invoice_creation` back on).

## D15. Nine passes per city, with price steps (2026-12-17)

**Context.** The pricing recommendation of 16 December 2026 replaces the placeholder early bird and standard passes: VIP
Executive, Investor, Professional, Government, Startup, Academic, Workshops, Student and Student online, in each city.
**Decision.** One tier per pass and city, holding its own price steps (`prices` in `tiers.json`), so that all steps share
the same seats; one Stripe product per pass with one price per step. Free passes return, narrowing D14: investors and
online students, each approved by staff. The student price is a deposit, refunded automatically at check-in. The free
passes for Telesat and MDA Space staff end; public agencies pay a reduced price, and invited officials come free.
**Why.** Separate tiers per price step would split the seats (40 VIP seats in total, not 40 per step).
**Revisit when.** Early bird ends (31 March 2027): the recommendation asks to review sales then.

## D16. Staff check reduced prices; group offer and both-cities bundle (2026-12-17)

**Context.** Anyone with a work or university email could buy a startup, academic, government or student pass. The
pricing recommendation also keeps "buy 4, get the 5th free" and adds 20% off the two Professional passes.
**Decision.** Buyers of a reduced price say how they qualify and pay; staff approve or reject each ticket, and rejecting
always refunds. The group offer covers the passes open to everyone, not the reduced ones. Offers do not combine with each
other or with promo codes. Both are settings in `tiers.json`.
**Why.** Paying first keeps one flow for every pass and holds the seat; holding a card payment without taking it lasts
only about 7 days. The API prices the offers itself, so there are no coupons to keep in step with the price steps.
**Trade-off.** Stripe keeps its fee on each rejected purchase, and staff must review within a few days.
**Revisit when.** Reviews take too long, or many purchases are rejected: then apply first and pay after approval.

## D17. Errors in Google Cloud Logging, messages to Slack from our own API (2026-12-17)

**Context.** Errors were only plain text in the Cloud Run log, errors in visitors' browsers were invisible, and nobody was
told about a new application or sale.
**Decision.** The API writes structured logs, which Error Reporting groups, and takes error reports from our own pages. It
posts sales, applications and errors to Slack itself, through incoming webhooks, and emails contact@archangx.com what needs a
review. Google only checks from outside that the API answers.
**Why.** It is free, needs no other company's script on the pages (D4), and staging and production stay apart because each
has its own project. Google's alert policies will be charged from September 2027 at the earliest, except on uptime checks.
**Trade-off.** Slack receives names and organizations (not emails or phone numbers), so the privacy policy names it.

## D18. A small digital twin on the website, copied from the twin's own code (2026-12-17)

**Context.** The digital twin (repository ArchangX/digital-twin) is a separate Three.js application, not published.
**Decision.** `digital-twin.html` shows a small live view: the globe, one orbit, the three illustrative ground stations and
the link. Its code is in `web/src/twin/`, apart from the site's. The orbit model, its tests and the drawing helpers are
copied unchanged from the twin; only the small scene and the page widget are new. Three.js loads only when a visitor
scrolls to the view.
**Why.** The orbit model is already checked against the engine's published values, and copying it keeps the two in
agreement; a link to the full application needs it to be published first.
**Trade-off.** Two copies to keep in step: fix the twin first, then copy (README.md in that folder).
**Revisit when.** The full twin is published on its own address: then link to it from the page.

## D19. Three passes, automatic group discount, promo codes checked by our API (2026-12-21)

**Context.** The ticketing specs of 21 December 2026 replace the nine passes (D15), the reduced prices, and the "5th free" and
both-cities offers (D16).
**Decision.** Discovery, Explorer and Pioneer in each city, on sale from 5 January 2027. The API takes the group discount off.
Promo codes are typed on our site; Stripe holds them, and conditions that Stripe can't check (pass, city, dates, university
email, attendees of the other city) are in the promotion code's metadata, checked by the API.
**Why.** Stripe's own code field would accept a code whatever the pass, email or date. Keeping the conditions with the code
means that new codes need no deploy, and that no code is in this public repository.
**Trade-off.** Phase 0 Payment Links can't apply the group discount or these conditions: do not hand out such codes there.
The checks for reviewed, deposit, free and online passes stay in the API, unused.

## D20. New design, "Version G" (2026-12-21)

**Decision.** The whole site is dark, with wide Archivo headings, IBM Plex Mono labels, hairlines and square corners, after the
design files "Version G_3". New pages: `how-it-works`, `solutions`, `sponsor` and `tickets`. Every earlier page and address
stays, in the same style and linked from the footer. The fonts are served from our own site, so D4 holds.
**Differences from the design files.** Its placeholders are left out (photos, speakers, venues, the founder's note, PDF
downloads). Forms open the visitor's email app, because there is no service behind them (changed by D24); the newsletter field is left out for the same reason. The city
pass pages keep their addresses (`summit-2027-toronto.html`). Seat numbers come from `tiers.json`. Claims stay within D8.

## D21. The site in French, next to the English one (2026-12-22)

**Decision.** Every public page has a French twin at the same name under `/fr/`. A link in the header (FR / EN) opens the
same page in the other language. The language is in the address only: no cookie, and no redirect by browser language.
Pages are written twice (`web/src/pages/fr/`); what components and forms say is in `web/src/i18n/`. English addresses are unchanged.
**Why.** Plain static pages, each with its own address that search engines can index, no translation service or script (D4),
and nothing stored about visitors (as the privacy policy says). A page of text is easier to translate well as a page than as
hundreds of separate strings.
**Trade-off.** A change has to be made twice. `tools/check_site.py` compares the two versions of each page (sections, links,
number of headings and list items) and fails the deploy when they differ; it cannot see a changed sentence.
A buyer on a French page gets Stripe's page in French and comes back to `/fr/`. Emails, calendar files, badges, share
images and the admin page are still English. Values sent to the API stay in English, so staff lists are the same for all.
Firebase's `trailingSlash: false` was removed: `/fr` must become `/fr/` for its relative links to work.
**Revisit when.** Ticket emails are translated, or a third language is added.
**Update (2026-12-28).** French wording follows Gabrielle's "French content (Version G_3)" of 28 December 2026. Fixed names: Gardien Uriel,
Gardien Aurora, Sommet Metatron 2027, laissez-passer Découverte / Explorateur / Pionnier, tarif lève-tôt / régulier / final, PDG,
opérateurs de satellites, salle d'exposition, dîner (lunch) and souper; Metatron Guardian and ArchAngX stay as they are. Prices are
written `295 $`, without CA. Where the English page has changed since G_3 (for example "is designed to"), the French follows the page.
Not taken from it: French page addresses, which need redirects; its bracketed placeholders and the texts for sections the site does not have; the
student code ETUDIANT, until it exists in Stripe next to STUDENT; and the space before ? and ;, which Canadian French leaves out.
**Update (2026-12-28, emails).** Someone who buys or applies on a French page gets every email about it in French, with the calendar file and
a link to the French ticket page; so do the attendees they name. The language is kept on the order and on each ticket (`lang`), and the French
names are shared by the API and the site in `api/src/french.ts`. For a ticket that staff create, they choose the language.
Emails and Slack messages to the team, badges, share images, the admin page and the pass names in Stripe are still English.

## D22. Production on Google Cloud; GitHub Pages switched off (2026-12-23)

**Context.** Passes go on sale on 5 January 2027 and need the API. D13 had chosen Firebase Hosting; staging had proved it.
**Decision.** `staging` replaced `main`, and production runs in its own Google Cloud project, `archangx-website`, with its own
database, logs, secrets and live Stripe account, set up by the same script as staging and on the same billing account. `www` and
the bare domain moved to Firebase Hosting on 23 December 2026, and GitHub Pages was unpublished the same evening. The repository
stays public.
**Why.** One way of deploying for both environments, and nothing a test does can reach real buyers. The repository stays public
because GitHub's Free plan does not give private repositories the environments that hold the deploy settings.
**Trade-off.** The old site is no longer a fallback: a bad release is rolled back in Firebase and Cloud Run.
**Revisit when.** The repository has to be private: move to GitHub Team first, or rework the deploy to do without environments.

## D23. Visit statistics with Google Tag Manager, only with consent (2026-12-27)

**Decision.** An exception to D4: the live site loads Google Tag Manager, container `GTM-N34CSDGX`, once the visitor accepts in a
banner (`web/src/components/CookieBanner.astro`). Accept and Decline look the same; "Cookie choices" in the footer changes the
answer, and declining deletes the Google Analytics cookies. Consent mode allows statistics and denies advertising.
The tag is the first thing in the `<head>` (`web/src/components/TagManager.astro`), but contacts Google only after consent, so Google's
tag checkers find it only once "Accept" is clicked.
**Why.** To know which pages are useful. Quebec's Law 25 expects tracking to be off until the visitor agrees.
**Limits.** `PUBLIC_GTM_ID` is set for `main` only (`deploy-gcp.yml`), so staging and local builds have no banner. It never loads on
`ticket.html`, `admin.html` or the "not found" page, nor on the address a buyer returns to from Stripe, which holds the order number:
so purchases are not measured.
**Trade-off.** Whoever can publish in the container can run scripts on the live site without a pull request: keep that access small.
The privacy policy covers Google Analytics only, kept 14 months at most: any other tag needs a new policy text first.
**Revisit when.** Advertising tags or purchase tracking are wanted.

## D24. Forms send through our own API (2026-12-29)

**Decision.** The contact, sponsor and special request forms no longer open the visitor's email app. They post to `/api/contact`,
which emails contact@archangx.com through Gmail, with the visitor's address as Reply-To. The email address is required; personal ones
are accepted.
**Why.** Many visitors have no email app set up, and the API could already send email. A form service (Web3Forms, Formspree,
FormSubmit) would give the messages to one more company and need an exception to D4.
**Limits.** Nothing is stored: if Gmail refuses a message, the visitor is told to write to us and keeps their text. Spam: a hidden
field, 5 messages a minute per visitor and 60 an hour in total per running copy of the API, because messages share Gmail's daily limit with the tickets.
A build without the API cannot send, and says so.
**Revisit when.** Spam gets through: add a CAPTCHA, which needs a new privacy text.
