# Tickets: Stripe, Google Cloud and the website

How Metatron Summit 2027 passes are sold, issued, emailed and checked in; what to set up in Stripe, Google Cloud,
Google Workspace and DNS; how to deploy; and how to run it day to day. Decision records: D12 and D13 in
[DECISIONS.md](DECISIONS.md).

## 1. How it works

```mermaid
flowchart LR
  V[Visitor] -->|www.archangx.com| H[Firebase Hosting<br/>static Astro site]
  H -->|/api/**| R[Cloud Run<br/>tickets-api]
  R --> F[(Firestore<br/>orders, tickets, seats)]
  R -->|Checkout Session| S[Stripe Checkout]
  V -->|pays| S
  R -->|reads promo codes| S
  S -->|webhook| R
  S -->|receipt| B[Buyer]
  R -->|Gmail API as tickets@| A[Attendees: ticket, QR, .ics]
  R --> G[Google Sheet: staff log]
  St[Staff] -->|Google sign-in| AD[admin.html] --> R
  CS[Cloud Scheduler] -->|daily| R
```

| Who | Keeps | Sends |
|---|---|---|
| **Stripe** | Payments, promo-code redemptions, refunds, tax, payouts | Receipt (with the tax lines), refund receipt |
| **Firestore** | Orders, tickets, attendee details, seat counts, check-ins | — |
| **Tickets API** | The sales rules (`api/src/tiers.json`) | Order confirmation, the ticket (QR code + calendar file), badge-details reminders, cancellation, reminders 7 days and 1 day before |

**Scope (D14, D19).** Two events only (Toronto and Montréal), three passes per city, a group discount, Stripe promo codes, a
Stripe receipt for buyers (no company invoices), and printed badges.

**A ticket's life.** Stripe confirms payment (webhook) → one ticket per attendee is created, numbered
`MS27-TOR-000123`, confirmed at once and emailed. Speakers, staff, sponsors, press and volunteers get tickets that staff
create in `admin.html`. Each ticket has two
random codes: a **manage token** (only in the emailed link, `ticket.html#…`, where the attendee sees the ticket and
edits their details) and a **check-in code** (in the QR code and printed under it; it means something only to the
staff check-in page). The QR code holds no personal data.

**Receipts.** Stripe emails the buyer a receipt for every purchase, with the tax lines (Settings → Customer emails →
*Successful payments* must be on), and our order confirmation links to it too. No invoices are created. Refunds
produce Stripe's refund receipt.

**Badges** (4 × 3 in): the large first line is the attendee's *name on badge* (or first name), then the full name,
organization, job title, a colour band (attendee, speaker, staff, sponsor, press, volunteer) and the QR code, the
same one as on the ticket, so the badge works at check-in. Attendees check their badge details on their ticket page
by the **badge deadline**, `badgeDeadlineDays` (14) before their city's event; reminders go to those with
incomplete details 7 and 2 days before it. Staff print badges in `admin.html` → Badges (§6).

**Tiers** are in [`api/src/tiers.json`](../api/src/tiers.json), the only place to change what is sold. The API, every
page that mentions a price, and Stripe (through `npm run stripe:sync`) follow it.

| Field | Meaning |
|---|---|
| `prices` | One or more prices, in order. `price`: cents, before tax. `until`: last day of that price, Toronto time; the last one has none. `lookupKey`: the Stripe Price that is charged. All prices of a pass share its seats |
| `salesStart`, `salesEnd` | First and last day on sale, Toronto time. Without `salesEnd`: until the event starts |
| `pass` | The pass type, the same in both cities: `discovery`, `explorer` or `pioneer`. Promo codes name it |
| `popular` | Marked "Most popular" on the site |
| `capacity`, `maxPerOrder` | Seats for this tier; passes per order |
| `staffTickets` | Tickets staff create for this city use this tier's seats (one tier per city) |
| `review` | Staff approve each ticket before it is issued (`admin.html` → Applications). Not used by the current passes |
| `proof` | With `review`: what the applicant or buyer must tell us; staff see the answer in `admin.html` → Applications |
| `deposit` | The amount paid, tax included, is refunded when the attendee checks in. The ticket stays valid; staff see if a refund fails |
| `online` | Attended online: no QR code, no badge |
| `formerIds` | Ids of older tiers; their tickets count as this pass |

**Passes and prices** (CA$ before tax, ticketing specs of 21 December 2026, decision D19). On sale from Tuesday 5 January 2027.
Early bird until 31 March; standard until 31 May in Toronto and 30 June in Montréal; then final. Online sales close on 18 June
(Toronto) and 12 July (Montréal).

| Pass | For | Toronto | Seats | Montréal | Seats |
|---|---|---|---|---|---|
| Discovery | Students and professionals | 295 → 345 → 395 | 150 | 195 → 225 → 245 | 45 |
| Explorer (most popular) | Industry and delegations | 795 → 1,095 → 1,295 | 250 | 495 → 695 → 795 | 75 |
| Pioneer | VIP, executives | 1,795 → 2,195 → 2,495 | 100 | 1,195 → 1,345 → 1,495 | 30 |

Every pass includes the Day 2 hackathon. What each one includes, as the cards show it: `web/src/data/passes.ts`. Sponsor,
speaker and press passes count toward the seats: tickets that staff create use Explorer's (`staffTickets`), and a private
code uses the seats of the pass it is for. The ids `pass-…` (Explorer) and `vip-…` (Pioneer) are older names; tickets of the
retired passes count toward the pass in `formerIds`.

**Group discount** (`groupDiscounts` in `tiers.json`): 15% off 3 or more passes, 20% off 5 or more, 25% off 10 or more, in one
order of the same pass and city, taken off by the API. Nothing to set up in Stripe.

**Promo codes** are typed on our review step, not on Stripe's page. The API looks the code up in Stripe, checks its
conditions, shows the new total, and passes it to the payment page. A code and the group discount do not add up: a code is
accepted only when it saves more. Make the code in Stripe (Coupons → New, then *Add promotion code*); Stripe itself checks
expiry, maximum redemptions and the products it applies to. Conditions that Stripe can't check go in the **promotion code's
metadata**:

| Key | Value | Meaning |
|---|---|---|
| `passes` | `discovery`, or `explorer,pioneer` | Only these passes |
| `city` | `toronto` or `montreal` | Only this city's passes |
| `from`, `until` | `2027-01-05` | First and last day, Toronto time |
| `emails` | `canadian-university` | The buyer's email must be at a Canadian university (list in `api/src/promos.ts`) |
| `ticket_for` | `toronto` | The buyer's email must already have a ticket for this city |
| `max_per_city` | `30` | Uses in each city |
| `one_pass` | `yes` | One pass per order |

A key or value the API does not know blocks the code, so a typing mistake never gives a discount away. For a **private
single-use code** (VIP-, SPEAKER-, PRESS-, SPONSOR- and a unique ID): one promotion code each, *maximum redemptions* 1, with
the `passes` and `city` it is for. **Never write codes in this repository: it is public.** The one code that the site
announces is the student one.

**Change tickets or prices.** Edit `tiers.json` on a feature branch; run `npm test` in `api/`; put the sandbox key in
`api/.env` and run `npm run stripe:sync` (dry run), then `npm run stripe:sync -- --write`; merge to `staging` and check
the page. Before merging to `main`, run it with the live key and `--write --live`. Adding a ticket type is one more entry
in the file. Never change the `id` or `lookupKey` of a tier that has been sold.

**Contact details first.** The site asks for the buyer's name, work email, organization and phone and each attendee's
details, and saves them as a *pending* order before it opens Stripe. An unfinished checkout stays in Firestore as
*expired*, with the contact details.

**Tax.** Admission to an event is taxed where the event takes place: 13% HST for Toronto; 5% GST + 9.975% QST for
Montreal. The API therefore applies fixed Stripe Tax Rates per city (`STRIPE_TAX_RATES`), not Stripe Tax, which
uses the buyer's address. **Confirm the GST/HST and QST registrations, rates and receipt wording with the
accountant before 1 January.**

## 2. Phase 0, for 1 January 2027: Stripe Payment Links (no backend)

The site still runs on GitHub Pages. The Summit page shows the passes, "On sale 5 January" until then; after that they link to a
Stripe Payment Link. The page is rebuilt every night, so it switches on its own (preview: `BUILD_DATE=2027-01-06 npm run build`
in `web/`). Payment Links know neither the group discount nor the conditions on promo codes, so the pages do not mention groups.

1. **Stripe account**: create it at dashboard.stripe.com (Canada, CAD), complete business verification and add the
   bank account for payouts. Start today: verification can take days.
2. **Settings → Business**: legal name, address, support email `contact@archangx.com`. **Settings → Customer
   emails**: turn on *Successful payments* and *Refunds* (this is the buyer's receipt). Add the GST/HST and QST
   numbers to the receipt if the accountant asks for them (Settings → Business → Tax details).
3. **Tax Rates** (Product catalogue → Tax rates, or *More → Tax rates*): `HST ON 13%`, `GST 5%`, `QST 9.975%`,
   **exclusive**, jurisdiction Ontario / Canada / Quebec. Note their ids (`txr_…`).
4. **Products and prices**: `npm run stripe:sync` creates them from `tiers.json` (§1, "Change tickets or prices").
5. **Promo codes** (Product catalogue → Coupons → New): percentage or amount off, *Apply to specific products*,
   then *Add promotion code*: the code customers type (e.g. `PARTNER20`), with expiry, maximum redemptions and
   first-time-customer limits as needed.
6. **Payment Links** (Payment Links → New), one per product: quantity adjustable (1–10); *Allow promotion codes*;
   *Collect tax*: pick the tax rate(s) for that city; *Collect customers' addresses* (billing); *Require phone
   number*; custom fields with keys `organization` (Organization) and
   `jobtitle` (Job title); *Limit the number of payments* to the capacity; after payment, redirect to
   `https://www.archangx.com/summit-2027.html?paid=1#register` (the form opens to collect each attendee's details,
   including the name on their badge). Leave *Create an invoice* off: the receipt is enough.
7. Put each link's URL in `paymentLink` of its tier in `api/src/tiers.json`, merge, and the page shows **Buy
   pass**. (Without a link the button reads "Contact us to buy".)
8. **Test**: switch to a Stripe *sandbox*, buy with card `4242 4242 4242 4242` and a 100% promo code, check the
   receipt, tax line and redirect. Stripe does not allow test purchases with real cards in live mode: place one
   live order with a 100% promo code (no card), then check the first real sale.

Sales are visible in the Stripe Dashboard (Payments, Payment Links, Coupons). Attendee details arrive by email
from FormSubmit, as today. When Phase 2 goes live, `npm run backfill` (§6) imports every Payment Link purchase into
Firestore and emails those buyers their QR tickets.

## 3. Google Cloud setup (one time per environment)

| Environment | Project | Address | Stripe | Deployed by |
|---|---|---|---|---|
| Staging | `archangx-staging` | https://staging.archangx.com | sandbox | push to `staging` |
| Production | `archangx-website` | https://www.archangx.com | live | push to `main` |

Two projects, so a test can never touch real attendees and each has its own free Firestore quota. Region:
`northamerica-northeast1` (Montréal), so attendee data stays in Canada.

1. **Billing account**: https://console.cloud.google.com/billing → create one for archangx.com. Cloud Run and the
   `/api` forwarding need it even when everything stays within the free quotas.
2. **Run the setup script** in [Cloud Shell](https://shell.cloud.google.com), signed in as an owner:
   ```bash
   git clone -b staging https://github.com/ArchangX/archangx-website.git
   bash archangx-website/tools/setup_gcp.sh staging      # later: production
   ```
   It creates the project, budget alert, Firestore, service accounts, keyless GitHub sign-in, Stripe webhook, secrets
   and Firebase site. It asks for the Stripe key and stores it only in Secret Manager, then prints the GitHub
   variables (§5) and the DNS record. It is safe to run again.
   **No billing account yet?** `bash archangx-website/tools/setup_gcp.sh staging pages-only` publishes only the website,
   without ticketing (`PAGES_ONLY=on`). Once billing exists, run it without `pages-only`, add the new variables and
   delete `PAGES_ONLY`.
3. **Staff sign-in**: Firebase console → Authentication → *Get started* → **Google** → enable; then Settings →
   Authorized domains: add the environment's address.
4. **Staff Sheet** (optional): create a Google Sheet with a first tab named `Log` and the header row from
   `api/src/sheets.ts` (`HEADER`); share it as **Editor** with the `tickets-api@…` service account; its id (from the
   URL) is `SHEET_ID`.

Change a secret: `gcloud secrets versions add stripe-secret-key --data-file=-`, then redeploy (Actions → deploy-gcp → Run).

### Email from tickets@archangx.com (Google Workspace admin, one time)
1. admin.google.com → Directory → Users → the mailbox that will send → *Add alternate emails*: `tickets` (an alias is
   free). In that mailbox's Gmail: Settings → Accounts → *Send mail as* → add `tickets@archangx.com`; otherwise Gmail may
   send from the mailbox's own address.
2. Client id: Google Cloud console → IAM & Admin → Service Accounts → *OAuth 2 Client ID* of `tickets-api@…`. Staging and
   production each have their own.
3. admin.google.com → Security → Access and data control → API controls → **Manage domain-wide delegation** → Add
   new: that client id, scope `https://www.googleapis.com/auth/gmail.send`. Only this scope: the API can then send mail
   as any archangx.com mailbox, but can't read any.
4. GitHub environment variables: `MAIL_USER` = the mailbox (not the alias), `EMAIL_MODE=gmail`, and for staging
   `EMAIL_ALLOWLIST=@archangx.com`. Redeploy. Until then the API only logs emails (`EMAIL_MODE=log`).

Gmail sends up to 2,000 messages a day per Workspace user, enough for the Summit.

## 4. Stripe for Phase 2 (in addition to §2)

- **API key** (Developers → API keys). Staging: the sandbox secret key is fine. Production: a **restricted key** with
  *Checkout Sessions* write, *Prices* and *Products* write (for `stripe:sync`; read is enough afterwards), *Refunds* write, *Payment Links*, *Promotion codes*,
  *PaymentIntents* and *Charges* read, and *Webhook Endpoints* write (only for the setup script; remove it afterwards).
  Never commit keys.
- **Webhook**: the setup script creates it, with the address `https://<project>.web.app/api/stripe/webhook`.
- **Tax Rate ids** go in the GitHub variable `STRIPE_TAX_RATES`, e.g.
  `{"toronto":["txr_HST"],"montreal":["txr_GST","txr_QST"]}`.
- **Develop and test in a Stripe sandbox**, never with live keys.

## 5. Deploy

**Branches: feature → staging → main, always by pull request.** A check fails any pull request into `main` that does
not come from `staging`.

**Switches** (GitHub → Settings → Secrets and variables → Actions → Variables): `STAGING=on` starts staging
deploys; `HOSTING=firebase` starts production deploys on Google Cloud, **only at cutover** (below).

**Variables of each GitHub environment** (Settings → Environments → `staging` / `production`; none is secret). The setup
script prints the first eight.

| Variable | Value |
|---|---|
| `GCP_PROJECT_ID`, `WIF_PROVIDER`, `DEPLOY_SA`, `RUNTIME_SA`, `SCHEDULER_SA`, `FIREBASE_API_KEY`, `FIREBASE_AUTH_DOMAIN` | from the script |
| `PAGES_ONLY` | `on`: deploy only the website, without the API, ticketing or the staff page. Delete it to turn ticketing on |
| `SITE_URL` | the script's value at first; the environment's own address once its DNS works |
| `EMAIL_MODE` | `log` at first, then `gmail` (§3, Email) |
| `MAIL_USER` | the mailbox that has `tickets@archangx.com` as an alias |
| `EMAIL_ALLOWLIST` | staging: who may be emailed, e.g. `@archangx.com`; everyone else is only logged. Empty in production |
| `TEST_NOW` | staging: the date to pretend, e.g. `2027-01-06`, so that paid passes can be tested. Ignored with a live Stripe key; empty in production |
| `STRIPE_TAX_RATES` | §4 (tax rates of the same Stripe account as the key) |
| `TASKS_AUDIENCE` | `tickets-reminders` |
| `REVIEW_EMAIL` | optional: who is emailed about applications and reduced prices; contact@archangx.com if not set |
| `SLACK` | `on`: posts to Slack. Set it only after `tools/setup_alerts.sh` has saved the two webhooks, or the deploy fails (§8) |
| `SHEET_ID`, `ADMIN_EMAILS` | optional; `ADMIN_EMAILS` adds staff outside @archangx.com |

**What the workflows do.**
- `deploy.yml` (GitHub Pages) runs on every push to `main` and nightly while `HOSTING` is not `firebase`. It
  builds the site without an API, so the site is Phase 0.
- `deploy-gcp.yml` tests every pull request and every push to `staging` or `main`, then deploys that branch's
  environment if its switch is on: the API to Cloud Run, the site and Firestore rules to Firebase Hosting.
  Production is also rebuilt every night.
- Staging shows a "test site" bar on every page and is hidden from search engines.

**Go live (cutover from GitHub Pages to Firebase Hosting).** The live site does not change until step 6.
1. In Cloud Shell, as an owner: `bash tools/setup_gcp.sh production`, with the **live** Stripe key. Put the variables it prints
   in the GitHub environment `production`. Turn on staff sign-in and email (§3).
2. Stripe, live mode: create the tax rates (§2) and set `STRIPE_TAX_RATES`; then create the passes, from the repository in Cloud Shell:
   ```bash
   cd api && npm ci
   export STRIPE_SECRET_KEY=$(gcloud secrets versions access latest --secret=stripe-secret-key --project=archangx-website)
   npm run stripe:sync -- --live            # lists what it would do
   npm run stripe:sync -- --write --live
   ```
   Create the promo codes in the Dashboard (§1).
3. Slack and the "API is down" email: `bash tools/setup_alerts.sh production`, then `SLACK=on` (§8).
4. Set the repository variable `HOSTING=firebase`, **then** merge `staging` into `main`. That push deploys to Google Cloud
   and no longer to GitHub Pages; www still shows the old site. Check `https://archangx-website.web.app` and `/api/health`.
5. Run `setup_gcp.sh production` again: it creates the daily reminders job and shows the DNS records. At Squarespace, add
   **only the TXT records** it asks for; run it again until both certificates are `CERT_ACTIVE`.
6. **Switch**: at Squarespace, replace the `www` record and the four GitHub `A` records of the bare domain with the ones shown. **Never change
   or delete the MX records or the existing TXT records: Google Workspace email depends on them.** Then set `SITE_URL` to
   `https://www.archangx.com` and run *Actions → deploy-gcp* on `main`.
7. Live test: one order with a 100% promo code (no card; possible once passes are on sale), check the emails, check in the QR
   at `admin.html`, cancel it. Then check the first real sale. If Payment Links were used, run `npm run backfill` (§6),
   deactivate them in Stripe and clear `paymentLink` in `tiers.json`.
8. After a day or two without problems, unpublish GitHub Pages (Settings → Pages). Never before the DNS has moved.
9. **Making the repository private comes last, and needs the GitHub Team plan.** On the Free plan, a private repository loses its
   environments, which hold the deploy settings of staging and production, and its Pages site is unpublished at once.

**Roll back.** Site: `npx firebase-tools hosting:rollback` (or Firebase console → Hosting → release history →
Roll back). API: Cloud Run → tickets-api → Revisions → route 100% to the previous revision. Code: `git revert
<commit> && git push`. Back to GitHub Pages entirely: unset `HOSTING` and point `www` back to
`archangx.github.io` (docs/DEPLOYMENT.md).

## 6. Operations

| Task | Where |
|---|---|
| Speaker, staff, sponsor, press or volunteer ticket | `admin.html` → Tickets → *Add speaker or staff ticket*: city, badge type, name, email (any address), organization, job title; optionally email the ticket. Confirmed at once; takes a seat but is never refused for capacity |
| Change a badge type (e.g. a paying attendee who also speaks) | `admin.html` → Tickets → the *Badge* menu on the ticket's row |
| Print badges in advance | After the badge deadline: `admin.html` → Badges → city → *Not printed yet* → paper (*Letter sheet, 6 badges of 4 × 3 in*, for ready-made perforated badge sheets, or *one per page* for a label printer) → *Print*. In the print dialog: scale 100%, headers and footers off. Then *Mark as printed*. A badge whose details change afterwards comes back on the *Not printed yet* list |
| Print badges at the door | `admin.html` → Check-in → *Print each badge on check-in* (a 4 × 3 in label printer set as the default printer), or *Print badge* after a scan. Bookmark `admin.html#checkin` on the door laptop |
| Review applications and reduced prices | Each one is emailed to contact@archangx.com (`REVIEW_EMAIL`). `admin.html` → Applications: the number on the tab is what is waiting. *Approve* emails the ticket; *Reject* asks for a reason, refunds what was paid and emails the attendee |
| Log out | `admin.html` → *Log out*, at the top right. Do it on a shared or door laptop |
| Cancel a paid ticket, with refund of its share | `admin.html` → Cancel → confirm refund. Refunding a whole order in the Stripe Dashboard cancels all its tickets automatically |
| Resend a ticket | `admin.html` → Resend ("email failed" marks tickets whose email bounced) |
| Promo codes | Stripe Dashboard → Coupons; conditions in the metadata (§1). Use per code is in `admin.html` → Overview |
| Change prices, seats, dates or ticket types | `tiers.json`, then `npm run stripe:sync` (§1) |
| Read the data as tables | `admin.html` → Export CSV, or the staff Sheet; raw data in the Google Cloud console → Firestore |
| Export attendees | `admin.html` → Export CSV (also the staff Sheet) |
| Door check-in | `admin.html` → Check-in → choose the city → *Scan QR codes* (Chrome on Android or desktop), or type the check-in code printed under the QR |
| Phase 0 import | `cd api && npm run backfill` (dry run), then `npm run backfill -- --write`; needs the same env as the service (`.env` with `STORE=firestore`, live restricted key, `EMAIL_MODE=gmail`) and `gcloud auth application-default login` |
| Errors and logs | §8. Stripe → Developers → Webhooks → event deliveries (retry from there) |

**Local development.** Demo mode, with no accounts: see [HANDOFF.md](HANDOFF.md), "Run it locally". It uses
an in-memory store, prints emails, shows a fake checkout page, can pretend another date with `NOW`, and gives staff
access with `DEV_ADMIN_TOKEN`. With real Stripe: put a sandbox key in `api/.env` and run
`stripe listen --forward-to localhost:8080/api/stripe/webhook` for webhooks. Tests: `cd api && npm test`.

## 7. Cost

| Item | Cost |
|---|---|
| Stripe | 2.9% + CA$0.30 per domestic card payment; +0.8% international cards; +2% if currency conversion. No monthly fee. Fees are not returned on refunds |
| Cloud Run, Firestore, Secret Manager, Cloud Scheduler, Firebase Hosting | Within the free quotas at Summit volumes: about US$0–5 a month. Budget alert at 10 a month (in the billing account's currency) per project |
| Cloud Logging, Error Reporting | Free: 50 GiB of logs a month per project, kept 30 days; the site writes a few MB |
| Slack | Free plan is enough (keeps 90 days of messages, 10 apps) |
| Gmail, Sheets, Firebase Auth | Included (Workspace) / free |

Compared with Luma: Luma Plus is US$59 a month with no platform fee (the free plan takes 5%) and includes check-in and reminders; it is the fallback if this system is not ready in time.

## 8. Errors, logs and messages to the team

| What happens | Email to contact@archangx.com | Slack | Log |
|---|---|---|---|
| New application (investor, online student) | yes | `#summit-tickets` | yes |
| Purchase at a reduced price | yes, to check it | `#summit-tickets` | yes |
| Purchase at the normal price | no | `#summit-tickets` | yes |
| Staff approve or reject one of these | no | `#summit-tickets` | yes |
| Error in the API, or in a visitor's browser | no | `#website-errors`, once an hour per error | yes, every time |
| The API stops answering | yes, from Google | no | no |
| A deploy of staging or production ends | no | `#deployments` (a nightly rebuild only if it fails) | GitHub Actions |

On staging, everything except deploys goes to one channel, `#staging-alerts`.

Staging and production are separate Google Cloud projects, so their logs never mix. Messages from staging start with
`[staging]`. Slack gets names, job titles, organizations, passes and amounts, never emails or phone numbers. A problem with
Slack or email never stops a sale. Code: `api/src/alerts.ts`; browser errors come from a script in `Base.astro`.

**Which version is live.** Bottom right of every page (e.g. `v2026.12.17-2bb70ee`: the day and id of the commit), in
`/api/health`, in each `#deployments` message, and on every error report, which also tells which version of the page
the visitor had (`siteVersion`). `tools/version.sh` computes it; nothing to change by hand.

**Look at errors.** Error Reporting groups the same error together, with its count, first and last time and stack trace:
[staging](https://console.cloud.google.com/errors?project=archangx-staging) ·
[production](https://console.cloud.google.com/errors?project=archangx-website).

**Search the logs** (kept 30 days) in Logs Explorer:
[staging](https://console.cloud.google.com/logs/query?project=archangx-staging) ·
[production](https://console.cloud.google.com/logs/query?project=archangx-website). Paste one of these as the query, and
choose the period at the top:

```
resource.type="cloud_run_revision" severity>=ERROR          all errors
jsonPayload.source="website"                                errors in visitors' browsers
jsonPayload.ticket="MS27-TOR-000123"                        everything logged about one ticket
jsonPayload.message="order paid"                            purchases
jsonPayload.message="application received"                  applications
httpRequest.status>=500                                     requests that failed
```

Or in a terminal: `gcloud logging read 'severity>=ERROR' --project=archangx-staging --freshness=1d --limit=20`.

**Turn on Slack** (once per environment):
1. In Slack, create the channels: `#staging-alerts`, `#summit-tickets`, `#website-errors` and `#deployments`.
2. At https://api.slack.com/apps: *Create New App* → *From scratch* → *Incoming Webhooks* → on → *Add New Webhook to
   Workspace*, once per channel. A webhook address is a secret: anyone who has it can post to the channel.
3. In Cloud Shell: `bash tools/setup_alerts.sh staging` (or `production`). It asks for the addresses, keeps them in
   Secret Manager, and sets up the email for when the API stops answering. To replace them later, put `NEW_WEBHOOKS=1` in
   front of the command, then deploy again.
4. In GitHub, add `SLACK=on` to that environment and run *Actions → deploy-gcp → Run workflow* on its branch.
5. Deployments, once for both: GitHub → *Settings → Secrets and variables → Actions → New repository secret*, name
   `SLACK_DEPLOYMENTS_WEBHOOK`, value the webhook of `#deployments`. The messages come from `tools/slack_deploy.sh`.
