# Handoff: tickets and the Astro move (status 2026-12-15)

For whoever continues this work, person or Claude session. Read this first, then
[TICKETING.md](TICKETING.md) (the full setup, deployment and operations guide) and decisions D12 and D13 in
[DECISIONS.md](DECISIONS.md).

## Where things stand

- **Branch:** `feature/ticketing-astro-stripe` (pushed to GitHub). **Not merged.** `main` still has the old
  plain-HTML site in `site/`, live on GitHub Pages.
- **Done on the branch, tested locally:**
  - The site moved to Astro in `web/`, with the same URLs. Every page except the Summit page builds to the same
    HTML as before (checked page by page).
  - The Summit page shows ticket tier cards. It is rebuilt every night, so it switches from "free until 31 December"
    to prices on its own.
  - Tickets API in `api/` (Cloud Run, Firestore, Stripe Checkout, Gmail API), with 16 tests passing.
  - `ticket.html` (the attendee's own ticket) and `admin.html` (staff).
  - Workflows: `deploy.yml` publishes to GitHub Pages until the cutover; `deploy-gcp.yml` runs the tests and,
    after the cutover, deploys to Cloud Run and Firebase Hosting.
  - Firebase config: `firebase.json`, `.firebaserc` (project id `archangx-web`), `firestore.rules`.
  - Docs, privacy policy and decision records are updated.
- **Not done:** everything that needs accounts. Nothing exists yet in Stripe or Google Cloud. No DNS change. The
  real GitHub Actions runs are untested: they run on the first push or pull request.
- **Deadline:** paid passes start **1 January 2027**. Phase 0 (Stripe Payment Links on the current hosting) is the
  plan for that date. The Google Cloud backend (Phase 2) follows when it is set up.

## Decisions taken with the user

| Topic | Decision |
|---|---|
| Payments | Stripe, not Shopify. Luma Plus (US$59/month) is the fallback if the custom system isn't ready |
| Database | Yes: Firestore (Stripe = money, Firestore = attendees), Cloud Run API, all on Google Cloud in Montréal |
| Frontend | Astro + React islands (not a full React or Next.js app) |
| 1 January | Phase 0: Stripe Payment Links, no backend |
| Scope (2026-12-15) | Only **two events**: Summit Toronto and Summit Montreal 2027. No later events planned for this system |
| Receipts (2026-12-15) | **A receipt is enough; no company invoices.** Stripe's automatic email receipt covers it. To do: drop `invoice_creation` and `tax_id_collection` from Checkout, and the purchase-order (`invoice.paid`) path |
| **No free passes (2026-12-15, later decision)** | All passes will be paid; discounts only through **promo codes**. The free tiers in `tiers.json` (partner agencies, hackathon, online), the free review step and the "free until 31 December" text are to be removed or changed: see "Pending change: no free passes" below. Not implemented yet |
| Tax | Fixed tax rates per event city (Ontario HST 13%; Quebec GST 5% + QST 9.975%), not Stripe Tax; to be confirmed by the accountant |

## Still open: decisions only the business can make
1. Final tiers, prices and capacities (in `api/src/tiers.json`).
   - Placeholders now: CA$2,499 passes, capacity 300 per city, partner passes 80, hackathon 150, online 2,000.
2. Partner email domains: confirm `asc-csa.gc.ca`, `telesat.com`, `mda.space` (in `tiers.json`, `emailDomains`).
3. Review policy:
   - now: paid passes are issued at once (`review: false`) and free registrations wait for staff approval;
   - the site copy says "each registration is reviewed".
4. Refund and cancellation policy text (none written yet). Stripe keeps its fee on refunds.
5. Tax registrations (GST/HST, QST) and invoice wording: ask the accountant.
6. The sending mailbox `tickets@archangx.com`: create it, or choose another address.

## Pending change: no free passes (decided 2026-12-15, not implemented)
Waiting for the user's answers:
1. Does free registration until 31 December stop now or at the end of the month?
2. Are the hackathon and student/online passes paid, at their own price, or dropped?
3. Should partner promo codes be locked to email domains?

4. **Which approach**, now that there are only two events, paid passes only and receipts only (see below)?

5. **Badges** (raised 2026-12-15): the user may want printed attendee badges. They need each attendee's name,
   organization and role before the event. In the full system this is a small addition: a "Print badges" page in
   `admin.html` (printable sheet, QR with the check-in code) and staff-created tickets for speakers and staff. With
   Payment Links or Luma it means a CSV export and a mail merge. Not implemented.

Re-evaluation (2026-12-15). Without free passes, company invoices or future events, the custom system's advantages
shrink to cost, purchase on archangx.com and data ownership. The options:
- **Stripe Payment Links only** (Phase 0, kept for both events): lowest cost and no backend. Stripe sends the receipt
  and handles promo codes and capacity. No QR tickets: check names at the door from a Stripe export; reminders by hand.
- **Luma Plus**: the same Stripe fees plus US$59/month for the months of sales. Ready-made QR tickets, check-in,
  reminders and named attendees; no work.
- **The full system on this branch**: the same Stripe fees, QR tickets and own data, but Google Cloud setup and
  upkeep for two events.
- **Eventbrite**: about CA$90 more per CA$2,499 pass than the others. Only worth it for its discovery.

Then:
- `api/src/tiers.json`: remove the free tiers or turn them into paid tiers with their own `lookupKey` and price; set
  `review: false`; drop `freeUntil` if free registration ends.
- Summit page and home page copy (`web/src/pages/summit-2027.astro`, `index.astro`; meta descriptions): no more
  "free until 31 December" or free passes. Mention promo codes.
- `RegisterDialog.astro` (FormSubmit) is no longer needed for free tiers. Keep it only to collect attendee details
  after a Payment Link purchase (`?paid=1`).
- Emails and privacy policy: remove the wording about reviews and free registrations.
- Luma packs in `docs/events/`.
- Optional: promo codes locked to an email domain. The API would check the buyer's domain and pass
  `discounts: [{ promotion_code }]` to Checkout instead of `allow_promotion_codes`.
- Comparison with this change: Stripe and Luma Plus now cost the same per pass. Stripe + our system still wins on
  company invoices, purchase on archangx.com, data ownership and domain-locked codes; Luma Plus wins on zero work.

## Steps left, in order

### A. Before 1 January (Phase 0, no Google Cloud needed)
1. **Merge the branch** after a review: open a pull request from `feature/ticketing-astro-stripe`. The
   `deploy-gcp.yml` test job runs on the pull request.
   - Merging to `main` deploys the Astro build to GitHub Pages. The site looks the same; the Summit page gets the
     tier cards, with the free form still working.
   - After the merge, check https://www.archangx.com (all pages, the Summit form, the FDI map). Roll back with
     `git revert`.
   - GitHub Pages needs no new settings: the workflow still deploys with `actions/deploy-pages`.
2. **Stripe account**: create it and finish business verification now, since it can take days. Then follow
   TICKETING.md §2:
   - settings, customer emails, invoice settings;
   - tax rates;
   - products with lookup keys `ms27_pass_toronto` and `ms27_pass_montreal`;
   - promo codes;
   - one Payment Link per pass.
3. Put each Payment Link URL in `paymentLink` in `api/src/tiers.json`, then commit and merge. The cards then show
   **Buy pass** instead of "Contact us to buy".
4. Test in a Stripe sandbox (card 4242 4242 4242 4242), then make one live purchase with a 100% promo code and
   refund it.
5. On 1 January, check that the nightly rebuild flipped the page. It runs at about 00:10 Toronto time; if not, use
   Actions → deploy → Run workflow. To preview locally: `cd web && BUILD_DATE=2027-01-02 npm run build`.
6. Luma: create no paid ticket types; link to the site instead (noted in `docs/events/*.md`).

### B. Google Cloud (Phase 2), about a day of setup plus testing
Every command is in TICKETING.md §3 to §5.
1. Create the Google Cloud project `archangx-web` with billing and a budget alert. Add Firebase on the Blaze plan.
2. Enable the APIs. Create the Firestore database in `northamerica-northeast1`.
3. Create the service accounts (`tickets-api`, `github-deployer`, `tickets-scheduler`) with their roles, and set up
   Workload Identity Federation for `ArchangX/archangx-website`.
4. Create a Stripe **restricted** key and the webhook endpoint
   `https://www.archangx.com/api/stripe/webhook` (6 events). Store both secrets in Secret Manager as
   `stripe-secret-key` and `stripe-webhook-secret`.
5. Firebase Auth: turn on the Google provider, add `www.archangx.com` as an authorized domain, register a web app
   and copy its `apiKey`.
6. Workspace admin: give the `tickets-api` client id domain-wide delegation for the `gmail.send` scope only.
   Create the `tickets@` mailbox.
7. Optional: the staff Google Sheet (tab `Log`), shared with the `tickets-api` service account.
8. GitHub repository variables (TICKETING.md §5 table):
   - `GCP_PROJECT_ID`, `WIF_PROVIDER`, `DEPLOY_SA`, `RUNTIME_SA`, `SCHEDULER_SA`, `TASKS_AUDIENCE`;
   - `EMAIL_MODE=log` at first;
   - `STRIPE_TAX_RATES`, `FIREBASE_API_KEY`, `FIREBASE_AUTH_DOMAIN`;
   - optional: `SHEET_ID`, `ADMIN_EMAILS`.
9. First deploy: set `HOSTING=firebase`, run deploy-gcp, and check `https://archangx-web.web.app` and `/api/health`.
   Setting `HOSTING` also stops the GitHub Pages workflow; the old Pages site stays up until DNS moves.
10. Create the Cloud Scheduler reminders job (§5, step 3).
11. DNS at Squarespace: point `www` to Firebase using exactly the records Firebase shows. **Never touch the MX or
    existing TXT records** (Google Workspace email depends on them).
12. Set `EMAIL_MODE=gmail` and send yourself a ticket. Run `cd api && npm run backfill`, then `-- --write`, to
    import Phase 0 Payment Link sales. Then deactivate the Payment Links and clear `paymentLink`.
13. Update the date in `web/src/pages/privacy.astro` (`updated`) to the real go-live date.
14. Live test: buy with a 100% code, receive the emails, check in at `admin.html`, refund.

### C. Nice to have, later
- Google Wallet passes for tickets.
- Waitlist when a tier sells out.
- Purchase-order invoices from the admin page (today: created in the Stripe Dashboard with metadata, TICKETING.md §6).
- A French version of the pages.

## Run it locally (demo mode: no accounts needed)
Needs Node 22+ and Python 3.
```bash
cd api && npm ci && cp .env.example .env     # STORE=memory, no Stripe key -> demo mode
# optional: set NOW=2027-01-02 in api/.env to see paid passes (otherwise passes are free until 31 December)
npm run dev                                   # API on http://localhost:8080; emails are printed in this terminal

cd web && npm ci
PUBLIC_API_BASE=http://localhost:8080/api PUBLIC_DEV_ADMIN_TOKEN=local-demo npm run dev
# PowerShell: $env:PUBLIC_API_BASE="http://localhost:8080/api"; $env:PUBLIC_DEV_ADMIN_TOKEN="local-demo"; npm run dev
```
Open these pages:
- http://localhost:4321/summit-2027.html: tier cards. **Buy passes** opens a demo checkout page (promo code
  `PARTNER10` takes 10% off). **Register** creates a free ticket waiting for review.
- http://localhost:4321/admin.html: the staff page with no sign-in. Approve a registration, and the ticket email
  (with its link) prints in the API terminal.
- `ticket.html#<token>`: open the link printed in an email.

Data is in memory and resets when the API restarts. Demo mode switches itself off when there is a Stripe key or
`STORE=firestore`.

Phase 0 view (no API, as GitHub Pages will serve it): `cd web && npm run dev` without the variables.

## Checks before any push
```bash
cd api && npm run typecheck && npm test
cd web && npm run build && npx astro check
python tools/check_site.py && python tools/fdi_map.py --check
```

## Notes for a Claude session picking this up
- Read `CLAUDE.md`, then this file, then `docs/TICKETING.md`.
- In this repository, use only the GitHub account `sharabiani-archangx` for git, pushes and pull requests
  (`gh auth switch -u sharabiani-archangx`; the repo-local `user.name` is `sharabiani-archangx` and `user.email`
  is `353878582+sharabiani-archangx@users.noreply.github.com`). Never credit Claude in commits or pull requests.
  The first two commits on this branch were authored as `alisha-monark`, before this rule.
- A push to `main` deploys to production: work on the feature branch and merge through a pull request.
- `api/src/tiers.json` is the single source for tiers, used by both the API and the page. The charged price is
  the Stripe Price found by `lookupKey`.
- Libraries in use: Astro 7, React 19, Hono 5, Stripe SDK 23 (API version 2026-11-18), firebase-admin 14,
  TypeScript 7.
