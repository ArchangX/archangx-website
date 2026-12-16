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
  V -->|pays, enters promo code| S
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

**Scope (decided 2026-12-15).** Two events only (Toronto and Montreal), paid passes only (discounts through Stripe
promo codes; no free tiers), a Stripe receipt for buyers (no company invoices), and printed badges.

**A ticket's life.** Stripe confirms payment (webhook) → one ticket per attendee is created, numbered
`MS27-TOR-000123`, confirmed at once and emailed. Until the end of 31 December 2026 passes are free (`freeUntil`):
registering issues the ticket the same way. Speakers, staff, sponsors, press and volunteers get tickets that staff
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

**Tiers** are in [`api/src/tiers.json`](../api/src/tiers.json), shared by the API and the Summit page: city,
capacity, `review` (staff approval before the ticket is issued; off for the passes), `freeUntil` (passes stay free until the end of 31 December 2026, Toronto time), and `lookupKey`, the Stripe Price
that is charged. `displayPrice` is only what the page shows: keep it equal to the Stripe price.

**Tax.** Admission to an event is taxed where the event takes place: 13% HST for Toronto; 5% GST + 9.975% QST for
Montreal. The API therefore applies fixed Stripe Tax Rates per city (`STRIPE_TAX_RATES`), not Stripe Tax, which
uses the buyer's address. **Confirm the GST/HST and QST registrations, rates and receipt wording with the
accountant before 1 January.**

## 2. Phase 0, for 1 January 2027: Stripe Payment Links (no backend)

The site still runs on GitHub Pages. The Summit page shows the two passes. Until 31 December they open the existing FormSubmit
form; from 1 January they link to a Stripe Payment Link. The page is rebuilt every night, so on 1 January it switches from
"free until 31 December" to prices on its own (preview: `BUILD_DATE=2027-01-02 npm run build` in `web/`).

1. **Stripe account**: create it at dashboard.stripe.com (Canada, CAD), complete business verification and add the
   bank account for payouts. Start today: verification can take days.
2. **Settings → Business**: legal name, address, support email `contact@archangx.com`. **Settings → Customer
   emails**: turn on *Successful payments* and *Refunds* (this is the buyer's receipt). Add the GST/HST and QST
   numbers to the receipt if the accountant asks for them (Settings → Business → Tax details).
3. **Tax Rates** (Product catalogue → Tax rates, or *More → Tax rates*): `HST ON 13%`, `GST 5%`, `QST 9.975%`,
   **exclusive**, jurisdiction Ontario / Canada / Quebec. Note their ids (`txr_…`).
4. **Products** (Product catalogue → Add product): *Summit Pass, Toronto* and *Summit Pass, Montreal*, one-off
   price CA$2,499, tax behaviour *exclusive*. On each price set the **lookup key** `ms27_pass_toronto` /
   `ms27_pass_montreal` (Edit price → Advanced): the API charges by lookup key.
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
   receipt, tax line and redirect. Then make one live purchase and refund it.

Sales are visible in the Stripe Dashboard (Payments, Payment Links, Coupons). Attendee details arrive by email
from FormSubmit, as today. When Phase 2 goes live, `npm run backfill` (§6) imports every Payment Link purchase into
Firestore and emails those buyers their QR tickets.

## 3. Google Cloud setup (one time, about an hour)

Project id below: `archangx-web` (change it in `.firebaserc` if you choose another). Region: `northamerica-northeast1`
(Montréal), so attendee data stays in Canada. Run in Cloud Shell or with the gcloud CLI.

```bash
PROJECT=archangx-web; REGION=northamerica-northeast1; REPO=ArchangX/archangx-website
gcloud projects create $PROJECT --name="ArchangX website"
gcloud billing projects link $PROJECT --billing-account=<BILLING_ACCOUNT_ID>   # gcloud billing accounts list
gcloud config set project $PROJECT
gcloud services enable run.googleapis.com cloudbuild.googleapis.com artifactregistry.googleapis.com \
  firestore.googleapis.com secretmanager.googleapis.com iamcredentials.googleapis.com sts.googleapis.com \
  gmail.googleapis.com sheets.googleapis.com cloudscheduler.googleapis.com firebase.googleapis.com \
  firebasehosting.googleapis.com identitytoolkit.googleapis.com
```

1. **Budget alert**: Billing → Budgets & alerts → US$20/month, alerts at 50/90/100% to the team.
2. **Firebase**: console.firebase.google.com → *Add project* → choose `archangx-web` → plan **Blaze** (pay as you go;
   needed for the Cloud Run rewrite; the free quotas still apply).
3. **Firestore**: `gcloud firestore databases create --location=$REGION` (Native mode). The rules in
   `firestore.rules` refuse all browser access; only the API reads and writes.
4. **Service accounts**:
   ```bash
   gcloud iam service-accounts create tickets-api --display-name="Tickets API (Cloud Run)"
   gcloud iam service-accounts create github-deployer --display-name="GitHub Actions deployer"
   gcloud iam service-accounts create tickets-scheduler --display-name="Cloud Scheduler for tickets"
   RUNTIME=tickets-api@$PROJECT.iam.gserviceaccount.com
   DEPLOYER=github-deployer@$PROJECT.iam.gserviceaccount.com
   SCHED=tickets-scheduler@$PROJECT.iam.gserviceaccount.com
   for r in roles/datastore.user roles/firebaseauth.viewer; do
     gcloud projects add-iam-policy-binding $PROJECT --member=serviceAccount:$RUNTIME --role=$r; done
   # lets the API sign its own Gmail delegation token (no key file)
   gcloud iam service-accounts add-iam-policy-binding $RUNTIME --member=serviceAccount:$RUNTIME --role=roles/iam.serviceAccountTokenCreator
   for r in roles/run.admin roles/cloudbuild.builds.editor roles/artifactregistry.admin roles/storage.admin \
            roles/firebasehosting.admin roles/firebaserules.admin roles/serviceusage.serviceUsageConsumer; do
     gcloud projects add-iam-policy-binding $PROJECT --member=serviceAccount:$DEPLOYER --role=$r; done
   gcloud iam service-accounts add-iam-policy-binding $RUNTIME --member=serviceAccount:$DEPLOYER --role=roles/iam.serviceAccountUser
   ```
5. **Workload Identity Federation** (GitHub signs in without a key):
   ```bash
   gcloud iam workload-identity-pools create github --location=global --display-name=GitHub
   gcloud iam workload-identity-pools providers create-oidc github --location=global --workload-identity-pool=github \
     --issuer-uri=https://token.actions.githubusercontent.com \
     --attribute-mapping=google.subject=assertion.sub,attribute.repository=assertion.repository \
     --attribute-condition="assertion.repository=='$REPO'"
   POOL=$(gcloud iam workload-identity-pools describe github --location=global --format='value(name)')
   gcloud iam service-accounts add-iam-policy-binding $DEPLOYER --role=roles/iam.workloadIdentityUser \
     --member="principalSet://iam.googleapis.com/$POOL/attribute.repository/$REPO"
   gcloud iam workload-identity-pools providers describe github --location=global --workload-identity-pool=github --format='value(name)'
   # ^ this is WIF_PROVIDER for GitHub
   ```
6. **Secrets** (Stripe, §4). Use a **restricted key** (`rk_live_…`), not the full secret key:
   ```bash
   printf '%s' 'rk_live_…' | gcloud secrets create stripe-secret-key --data-file=-
   printf '%s' 'whsec_…'   | gcloud secrets create stripe-webhook-secret --data-file=-
   for s in stripe-secret-key stripe-webhook-secret; do
     gcloud secrets add-iam-policy-binding $s --member=serviceAccount:$RUNTIME --role=roles/secretmanager.secretAccessor; done
   ```
   Rotate: `gcloud secrets versions add stripe-secret-key --data-file=-`, then redeploy (Actions → deploy-gcp → Run).
7. **Firebase Auth** (staff sign-in): Firebase console → Authentication → *Get started* → Sign-in method →
   **Google** → enable. Settings → Authorized domains: add `www.archangx.com`. Project settings → General → *Add
   app* → Web: copy `apiKey` and `authDomain` (use `www.archangx.com` as authDomain once the site is on Firebase
   Hosting, so sign-in stays on our domain). The web API key is not a secret. With `www.archangx.com` as authDomain, also add
   `https://www.archangx.com/__/auth/handler` to the authorized redirect URIs of the OAuth client that Firebase
   created (Google Cloud console → APIs & Services → Credentials).
8. **Staff Sheet** (optional): create a Google Sheet with a first tab named `Log` and the header row from
   `api/src/sheets.ts` (`HEADER`); share it as **Editor** with `tickets-api@archangx-web.iam.gserviceaccount.com`;
   its id (from the URL) is `SHEET_ID`.

### Email from tickets@archangx.com (Google Workspace admin, one time)
1. Create the mailbox or group alias `tickets@archangx.com` (a user, so it can send; replies go to
   contact@archangx.com).
2. Find the client id: `gcloud iam service-accounts describe $RUNTIME --format='value(oauth2ClientId)'`.
3. admin.google.com → Security → Access and data control → API controls → **Manage domain-wide delegation** → Add
   new: that client id, scope `https://www.googleapis.com/auth/gmail.send`. Only this scope: the API can send mail
   as tickets@, nothing else.
4. Set the GitHub variable `EMAIL_MODE=gmail`. Until then the API only logs emails (`EMAIL_MODE=log`).

Gmail sends up to 2,000 messages a day per Workspace user, enough for the Summit.

## 4. Stripe for Phase 2 (in addition to §2)

- **Restricted API key** (Developers → API keys → Create restricted key): *Checkout Sessions* write, *Prices*
  read, *Products* read, *Refunds* write, *Payment Links* read, *Promotion codes* read, *Charges* read (for the receipt
  link). Store it in Secret Manager (§3.6). Never commit keys.
- **Webhook** (Developers → Webhooks → Add endpoint): `https://www.archangx.com/api/stripe/webhook`, events
  `checkout.session.completed`, `checkout.session.async_payment_succeeded`, `checkout.session.async_payment_failed`,
  `checkout.session.expired`, `charge.refunded`. Its signing secret is `stripe-webhook-secret`.
- **Tax Rate ids** go in the GitHub variable `STRIPE_TAX_RATES`, e.g.
  `{"toronto":["txr_HST"],"montreal":["txr_GST","txr_QST"]}`.
- **Develop and test in a Stripe sandbox**, never with live keys.

## 5. Deploy

**GitHub repository variables** (Settings → Secrets and variables → Actions → Variables; none of these is secret):

| Variable | Value |
|---|---|
| `GCP_PROJECT_ID` | `archangx-web` |
| `WIF_PROVIDER` | from §3.5 |
| `DEPLOY_SA` | `github-deployer@archangx-web.iam.gserviceaccount.com` |
| `RUNTIME_SA` | `tickets-api@archangx-web.iam.gserviceaccount.com` |
| `SCHEDULER_SA` | `tickets-scheduler@archangx-web.iam.gserviceaccount.com` |
| `TASKS_AUDIENCE` | `tickets-reminders` |
| `EMAIL_MODE` | `log` at first, then `gmail` (§3, Email) |
| `STRIPE_TAX_RATES` | §4 |
| `SHEET_ID`, `ADMIN_EMAILS` | optional; `ADMIN_EMAILS` adds staff outside @archangx.com |
| `FIREBASE_API_KEY`, `FIREBASE_AUTH_DOMAIN` | §3.7 |
| `HOSTING` | `firebase` **only at cutover** (below) |

**What the workflows do.**
- `deploy.yml` (GitHub Pages) runs on every push to `main` and nightly while `HOSTING` is not `firebase`. It
  builds the site without an API, so the site is Phase 0.
- `deploy-gcp.yml` tests every push and pull request (API tests, type checks, site build, link check).
- When `HOSTING=firebase`, `deploy-gcp.yml` also:
  - on `main`, deploys the API to Cloud Run (`gcloud run deploy --source api`), then the site and Firestore rules to
    Firebase Hosting;
  - nightly, rebuilds the site;
  - on pull requests, deploys a 7-day preview channel. Previews call the live API, so never make test purchases
    there.

**Go live (cutover from GitHub Pages to Firebase Hosting)**
1. Finish §3 and §4 and set the variables, except `HOSTING`.
2. Run *Actions → deploy-gcp → Run workflow* once with `HOSTING=firebase` set *temporarily*, or deploy by hand:
   `gcloud run deploy tickets-api --source api …` (see the workflow) and
   `npx firebase-tools deploy --only hosting,firestore:rules`. Check `https://archangx-web.web.app` and
   `https://archangx-web.web.app/api/health`.
3. **Cloud Scheduler** (reminders):
   ```bash
   URL=$(gcloud run services describe tickets-api --region=$REGION --format='value(status.url)')
   gcloud scheduler jobs create http ticket-reminders --location=$REGION --schedule="0 9 * * *" --time-zone=America/Toronto \
     --uri="$URL/api/tasks/reminders" --http-method=POST --oidc-service-account-email=$SCHED --oidc-token-audience=tickets-reminders
   ```
4. **Domain**: Firebase console → Hosting → *Add custom domain* `www.archangx.com`. Firebase shows the DNS records to
   add. At Squarespace (Domains → archangx.com → DNS), **replace only the `www` record**, adding exactly what
   Firebase shows (and the TXT record it asks for to verify, as a *new* record). **Never change or delete the MX
   records or the existing TXT records: Google Workspace email depends on them.** The certificate is issued
   automatically (minutes to a few hours).
5. Set `HOSTING=firebase`. From now on, pushes to `main` deploy to Google Cloud and the GitHub Pages workflow stops.
   In GitHub → Settings → Pages, you can then unpublish the Pages site.
6. Run `npm run backfill` (§6) to bring in Phase 0 purchases, then deactivate the Payment Links in Stripe and clear
   `paymentLink` in `tiers.json`.
7. Live test: one real purchase with a 100% promo code (or CA$1 test price), check the emails, check in the QR at
   `admin.html`, refund it.

**Roll back.** Site: `npx firebase-tools hosting:rollback` (or Firebase console → Hosting → release history →
Roll back). API: Cloud Run → tickets-api → Revisions → route 100% to the previous revision. Code: `git revert
<commit> && git push`. Back to GitHub Pages entirely: unset `HOSTING` and point `www` back to
`archshahin.github.io` (docs/DEPLOYMENT.md).

## 6. Operations

| Task | Where |
|---|---|
| Speaker, staff, sponsor, press or volunteer ticket | `admin.html` → Tickets → *Add speaker or staff ticket*: city, badge type, name, email (any address), organization, job title; optionally email the ticket. Confirmed at once; takes a seat but is never refused for capacity |
| Change a badge type (e.g. a paying attendee who also speaks) | `admin.html` → Tickets → the *Badge* menu on the ticket's row |
| Print badges in advance | After the badge deadline: `admin.html` → Badges → city → *Not printed yet* → paper (*Letter sheet, 6 badges of 4 × 3 in*, for ready-made perforated badge sheets, or *one per page* for a label printer) → *Print*. In the print dialog: scale 100%, headers and footers off. Then *Mark as printed*. A badge whose details change afterwards comes back on the *Not printed yet* list |
| Print badges at the door | `admin.html` → Check-in → *Print each badge on check-in* (a 4 × 3 in label printer set as the default printer), or *Print badge* after a scan. Bookmark `admin.html#checkin` on the door laptop |
| Cancel a paid ticket, with refund of its share | `admin.html` → Cancel → confirm refund. Refunding a whole order in the Stripe Dashboard cancels all its tickets automatically |
| Resend a ticket | `admin.html` → Resend ("email failed" marks tickets whose email bounced) |
| Promo codes | Stripe Dashboard → Coupons. Use per code is in `admin.html` → Overview |
| Change price or capacity | Price: new Stripe Price with the same lookup key ("transfer lookup key"), and update `displayPrice`. Capacity: `tiers.json`, merge |
| Export attendees | `admin.html` → Export CSV (also the staff Sheet) |
| Door check-in | `admin.html` → Check-in → choose the city → *Scan QR codes* (Chrome on Android or desktop), or type the check-in code printed under the QR |
| Phase 0 import | `cd api && npm run backfill` (dry run), then `npm run backfill -- --write`; needs the same env as the service (`.env` with `STORE=firestore`, live restricted key, `EMAIL_MODE=gmail`) and `gcloud auth application-default login` |
| Logs | Cloud Run → tickets-api → Logs; Stripe → Developers → Webhooks → event deliveries (retry from there) |

**Local development.** Demo mode, with no accounts: see [HANDOFF.md](HANDOFF.md), "Run it locally". It uses
an in-memory store, prints emails, shows a fake checkout page, can pretend another date with `NOW`, and gives staff
access with `DEV_ADMIN_TOKEN`. With real Stripe: put a sandbox key in `api/.env` and run
`stripe listen --forward-to localhost:8080/api/stripe/webhook` for webhooks. Tests: `cd api && npm test`.

## 7. Cost

| Item | Cost |
|---|---|
| Stripe | 2.9% + CA$0.30 per domestic card payment; +0.8% international cards; +2% if currency conversion. No monthly fee. Fees are not returned on refunds |
| Cloud Run, Firestore, Secret Manager, Cloud Scheduler, Firebase Hosting | Within the free quotas at Summit volumes: about US$0–5 a month. Budget alert at US$20 |
| Gmail, Sheets, Firebase Auth | Included (Workspace) / free |

Compared with Luma: Luma Plus is US$59 a month with no platform fee (the free plan takes 5%, about CA$125 per
CA$2,499 pass) and includes check-in and reminders; it is the fallback if this system is not ready in time.
