# Handoff: tickets and the Astro move (status 2026-12-16)

For whoever continues this work, person or Claude session. Read this first, then
[TICKETING.md](TICKETING.md) (the full setup, deployment and operations guide) and decisions D12, D13 and D14 in
[DECISIONS.md](DECISIONS.md).

## Update, 2026-12-16 (replaces anything below that disagrees)
- **Tickets:** early bird (CA$695) and standard (CA$895) per city, all set in `api/src/tiers.json`. **Placeholders**: the
  business will send the final prices and products. How to change them: TICKETING.md §1.
- **Stripe:** the sandbox has the four products, test Payment Links and the codes `TEST20` and `TEST100`. Nothing in live
  mode. The three test tax rates are on for staging (`STRIPE_TAX_RATES`); live mode still needs its own.
- **Branches:** feature → staging → main, by pull request.
- **Search engines:** sitemap, `robots.txt` and structured data on the live site only; staging stays hidden (SEO.md).
- **Google Cloud:** production is project `archangx-website` (it exists; no billing account yet), staging is
  `archangx-staging`, live with ticketing at https://staging.archangx.com (emails go out through Gmail (`MAIL_USER=sharabiani@archangx.com`), only to @archangx.com addresses; staff sign-in has to be turned on in Firebase). `tools/setup_gcp.sh` does the setup; steps in TICKETING.md §3.
- **Database:** Firestore confirmed as the recommendation: free at this size, while Cloud SQL has no free tier.
- **When the prices are final:** also update the Luma texts in `docs/events/` (and on Luma); they still say CA$2,499.
- **Before 31 December:** `main` must be updated, or the live page keeps offering free registration after 1 January.

## Where things stand

- **Branch:** `feature/ticketing-astro-stripe` (pushed to GitHub). **Not merged.** `main` still has the old
  plain-HTML site in `site/`, live on GitHub Pages.
- **Done on the branch, tested locally:**
  - The site moved to Astro in `web/`, with the same URLs. Every page except the Summit page builds to the same
    HTML as before (checked page by page).
  - The Summit page shows ticket tier cards. It is rebuilt every night, so it switches from "free until 31 December"
    to prices on its own.
  - Tickets API in `api/` (Cloud Run, Firestore, Stripe Checkout, Gmail API), with 22 tests passing.
  - `ticket.html` (the attendee's own ticket, where they also set the name on their badge) and `admin.html` (staff).
  - **Scope narrowed (decision D14, done):** two paid passes only (Toronto, Montreal), discounts through promo codes,
    Stripe receipt instead of invoices, printed badges (admin → Badges: a Letter sheet of 6 badges of 4 × 3 in, or
    one per label; print at check-in too), staff-created speaker, staff, sponsor, press and volunteer tickets, and a
    badge deadline 14 days before each event with reminders. Checked in Edge: both paper layouts print at the right
    size.
  - Workflows: `deploy.yml` publishes to GitHub Pages until the cutover; `deploy-gcp.yml` runs the tests and,
    after the cutover, deploys to Cloud Run and Firebase Hosting.
  - Firebase config: `firebase.json`, `.firebaserc` (staging and production projects), `firestore.rules`.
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
| Receipts (2026-12-15) | **A receipt is enough; no company invoices.** Done: no `invoice_creation` or tax-ID collection; the order confirmation links Stripe's receipt; the purchase-order path is removed |
| No free passes (2026-12-15) | Done: only the two paid passes are in `tiers.json`; discounts through Stripe **promo codes**. The hackathon is included in the pass; there is no online tier. Free registration until 31 December stays (`freeUntil`), as the live site promises |
| Approach (2026-12-15) | **The full system on this branch**, with badges (decision D14). Eventbrite, Luma Plus and Payment Links alone were compared and rejected |
| Badges (2026-12-15) | Done: see "Where things stand" and TICKETING.md §1 and §6 |
| Tax | Fixed tax rates per event city (Ontario HST 13%; Quebec GST 5% + QST 9.975%), not Stripe Tax; to be confirmed by the accountant |

## Still open: decisions only the business can make
1. Prices, seats and sale dates (in `api/src/tiers.json`): placeholders, see the update above.
2. **Assumptions made when removing the free passes; confirm or change:**
   - the hackathon is included in the Summit pass, with no separate hackathon ticket and no online participation
     (the hackathon text on the Summit page now says "everyone with a Summit pass, on site");
   - free registration until 31 December stays, as the live site promises. To stop it now, delete `freeUntil` from
     the standard passes in `tiers.json` and adjust the December text in `summit-2027.astro`.
3. Partner promo codes locked to email domains (optional): the API would check the buyer's domain and pass
   `discounts: [{ promotion_code }]` to Checkout instead of `allow_promotion_codes`. Not built.
4. Refund and cancellation policy text (none written yet). Stripe keeps its fee on refunds.
5. Tax registrations (GST/HST, QST) and whether the receipt must show the tax numbers: ask the accountant.
6. The sending mailbox `tickets@archangx.com`: create it, or choose another address.
7. Badge paper: ready-made perforated 4 × 3 in badge sheets (6 per Letter page) and holders, or a 4 × 3 in label
   printer for printing at the door. Both layouts are built.

## Steps left, in order

### A. Before 1 January (Phase 0, no Google Cloud needed)
1. **Merge the branch** after a review: pull request into `staging`, then from `staging` into `main`. The
   `deploy-gcp.yml` test job runs on the pull request.
   - Merging to `main` deploys the Astro build to GitHub Pages. The site looks the same; the Summit page gets the
     tier cards, with the free form still working.
   - After the merge, check https://www.archangx.com (all pages, the Summit form, the FDI map). Roll back with
     `git revert`.
   - GitHub Pages needs no new settings: the workflow still deploys with `actions/deploy-pages`.
2. **Stripe account**: create it and finish business verification now, since it can take days. Then follow
   TICKETING.md §2:
   - settings and customer emails (the receipt);
   - tax rates;
   - products and prices: `npm run stripe:sync`;
   - promo codes;
   - one Payment Link per pass.
3. Put each Payment Link URL in `paymentLink` in `api/src/tiers.json`, then commit and merge. The cards then show
   **Buy pass** instead of "Contact us to buy".
4. Test in a Stripe sandbox (card 4242 4242 4242 4242), then place one live order with a 100% promo code
   (no card; Stripe does not allow live test purchases with real cards).
5. On 1 January, check that the nightly rebuild flipped the page. It runs at about 00:10 Toronto time; if not, use
   Actions → deploy → Run workflow. To preview locally: `cd web && BUILD_DATE=2027-01-02 npm run build`.
6. Luma: create no paid ticket types; link to the site instead (noted in `docs/events/*.md`).

### B. Google Cloud (Phase 2), about a day of setup plus testing
Every command is in TICKETING.md §3 to §5.
1. to 4. `tools/setup_gcp.sh` (TICKETING.md §3).
5. Firebase Auth: turn on the Google provider, add `www.archangx.com` as an authorized domain, register a web app
   and copy its `apiKey`.
6. Workspace admin: give the `tickets-api` client id domain-wide delegation for the `gmail.send` scope only.
   Create the `tickets@` mailbox.
7. Optional: the staff Google Sheet (tab `Log`), shared with the `tickets-api` service account.
8. GitHub environment variables (TICKETING.md §5 table).
9. First deploy: set `HOSTING=firebase`, run deploy-gcp, and check `https://archangx-website.web.app` and `/api/health`.
   Setting `HOSTING` also stops the GitHub Pages workflow; the old Pages site stays up until DNS moves.
10. Create the Cloud Scheduler reminders job (§5, step 3).
11. DNS at Squarespace: point `www` to Firebase using exactly the records Firebase shows. **Never touch the MX or
    existing TXT records** (Google Workspace email depends on them).
12. Set `EMAIL_MODE=gmail` and send yourself a ticket. Run `cd api && npm run backfill`, then `-- --write`, to
    import Phase 0 Payment Link sales. Then deactivate the Payment Links and clear `paymentLink`.
13. Update the date in `web/src/pages/privacy.astro` (`updated`) to the real go-live date.
14. Live test: buy with a 100% code, receive the emails, set a badge name on the ticket page, print the badge
    (admin → Badges), check in with the badge's QR code, refund.
15. Before each event: after the badge deadline, print the badges (TICKETING.md §6); bookmark `admin.html#checkin`
    on the door laptop.

### C. Nice to have, later
- Google Wallet passes for tickets.
- Waitlist when a tier sells out.
- A French version of the pages.

## Run it locally (demo mode: no accounts needed)
Needs Node 22.23.4 or newer (Astro refuses older versions) and Python 3.
```bash
cd api && npm ci && cp .env.example .env     # STORE=memory, no Stripe key -> demo mode
# optional: set NOW=2027-01-02 in api/.env to see paid passes (otherwise passes are free until 31 December)
npm run dev                                   # API on http://localhost:8080; emails are printed in this terminal

cd web && npm ci
PUBLIC_API_BASE=http://localhost:8080/api PUBLIC_DEV_ADMIN_TOKEN=local-demo npm run dev
# PowerShell: $env:PUBLIC_API_BASE="http://localhost:8080/api"; $env:PUBLIC_DEV_ADMIN_TOKEN="local-demo"; npm run dev
```
Open these pages:
- http://localhost:4321/summit-2027.html: the two passes. **Buy passes** opens a demo checkout page (promo code
  `PARTNER10` takes 10% off); the ticket emails (with their links) print in the API terminal. Without `NOW`,
  **Register** issues a free pass, as until 31 December.
- http://localhost:4321/admin.html: the staff page with no sign-in. *Add speaker or staff ticket*; the **Badges**
  tab shows the badges and prints them (Letter sheet or one per label); the Check-in tab can print a badge per scan.
- `ticket.html#<token>`: open the link printed in an email: the ticket, the QR code and a badge preview.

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
