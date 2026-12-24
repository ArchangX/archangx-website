# Handoff: status on 24 December 2026

For whoever continues this work, person or Claude session. Then read [TICKETING.md](TICKETING.md) (setup, deploy and ticket
operations), [DEPLOYMENT.md](DEPLOYMENT.md) (domain and HTTPS) and [DECISIONS.md](DECISIONS.md). How the project got here is in the
git history of this file.

## Where things stand
- **Live:** www.archangx.com and the tickets API run on Google Cloud, project `archangx-website`, since 23 December 2026 (D22).
  GitHub Pages is switched off. The repository stays public for now.
- **Tickets:** three passes per city, a group discount and promo codes with conditions (D19). **On sale from 5 January 2027.**
- **Live Stripe account:** activated; the 6 passes with their 18 prices, the tax rates (HST, GST, QST; confirmed) and the webhook are set up.
  Sponsor invoices: numbers start with `ARCHANGX`, payable in 30 days.
- **Emails:** through Gmail, `MAIL_USER=sharabiani@archangx.com`, in both environments; staging only emails @archangx.com.
- **Alerts:** Slack is on in both environments, and Google emails contact@archangx.com when an API stops answering (TICKETING.md §8).
- **Staging:** https://staging.archangx.com, project `archangx-staging`, Stripe sandbox. It pretends it is 6 January 2027, so passes can
  be bought with a test card.
- **Languages:** English and French (D21). **Design:** "Version G" (D20).

## Next steps
1. **Before 5 January:** a complete test purchase on staging, and a staff ticket in production (TICKETING.md §5, "Test an order", 1 and 2).
2. **Before 5 January:** create the promo codes in live Stripe (TICKETING.md §1).
3. **On 5 January:** check that the nightly rebuild opened the sales, then one small real order per city (the same section, 3).
4. Remove what the live Stripe key no longer needs: *Webhook Endpoints* to none, *Products* and *Prices* to read (TICKETING.md §4).
5. Set `updated` in `web/src/pages/privacy.astro` and its French twin to the real date: the live page says 1 January 2027.
6. Add the live site to Google Search Console and Bing Webmaster Tools (SEO.md). It needs the user's accounts.
7. Put the texts of `docs/events/` with the new prices on Luma, without paid ticket types there: link to the site.
8. Before each event: after the badge deadline, print the badges (TICKETING.md §6), and bookmark `admin.html#checkin` on the door laptop.
9. When convenient: remove what GitHub Pages left (`deploy.yml`, `web/public/CNAME`, `web/public/.nojekyll`).

## Decisions taken with the user

| Topic | Decision |
|---|---|
| Payments | Stripe, not Shopify |
| Database | Firestore (Stripe = money, Firestore = attendees), all on Google Cloud in Montréal |
| Frontend | Astro + React islands (not a full React or Next.js app) |
| Scope | Two events only: Summit Toronto and Summit Montréal 2027. No free passes, no online tier; the hackathon is included |
| Receipts | A receipt is enough for ticket buyers; no company invoices |
| Badges | Printed by us (TICKETING.md §1 and §6) |
| Tax | Fixed tax rates per event city (Ontario HST 13%; Quebec GST 5% + QST 9.975%), not Stripe Tax. Confirmed December 2026 |
| Billing | One Google Cloud billing account for staging and production, separate projects (December 2026) |
| Repository | Stays public for now. Private needs GitHub Team, or a deploy without GitHub environments (D22) |

## Still open: questions for the business
Ask about these before building anything that depends on them. When one is answered, act on it, move it to "Decisions
taken with the user" and remove it here.

**Tickets**
1. **Refund, transfer and cancellation policy.** None is written, and buyers look for it. Once there is one, add it to "Before you
   book" on the city pages (`summit-2027-[city].astro`, both languages) and to the checkout. Stripe keeps its fee on refunds.
2. Must receipts show the GST/HST and QST numbers? It is off now (live Stripe → Settings →
   Business → Customer emails → *Include Tax IDs on receipt emails*).

**Design and content**
3. **Ask for the visit details during the purchase?** Today days, evening celebration and dietary needs are asked on
   the ticket page after paying, which the user questioned. Recommended, not yet approved:
   - a "Plan your visit" step for a buyer who attends (days already ticked, evening, optional needs), reusing the
     phone number already given;
   - guests still answer for themselves from their ticket email;
   - the ticket page shows the ticket and QR code first, with the form behind "Change my details".
   The API already accepts these fields at checkout (`readDetails` in `api/src/service.ts`).
4. **Spelling: "ArchangX" or "ArchAngX"?** The site mixes them. Search engines are told "ArchangX" is the name and
   "ArchAngX Corp." the legal name (`web/src/data/seo.ts`).
5. **Venues** for Toronto and Montréal. When known, set `venue`, `venueName` and `streetAddress` in `tiers.json`.
6. For the design: photos, speakers and the founder's note, and a service behind the forms if they should not open an email app.
7. French: a French speaker reads the pages, and the privacy policy is checked legally in French.
8. **contact@archangx.com** is the only address on the site and gets the alerts: who reads it?

**Search engines (SEO.md)**
9. Which goal comes first: Summit tickets (recommended), investors and partners, or being known for space data centres?
10. Can Shahin write or review one or two expert articles a month? Original articles and links from other sites matter
    most for ranking.
11. May AI companies use the pages for training? `robots.txt` allows it now; AI search works either way.

**Settings**
12. **Branch protection** on `main` and `staging` (pull requests only, passing checks): not set up.
13. **Klarna and Affirm** appear as payment options in Stripe: keep them or turn them off?
14. **Lock staging to employees, later.** The user suggested a VPN. Alternative: serve the staging pages from Cloud Run
    behind Google's sign-in (Identity-Aware Proxy), keeping the Stripe webhook reachable. First confirm the cost and
    that access can be limited to @archangx.com.
15. **Badge paper:** ready-made perforated 4 × 3 in sheets (6 per Letter page) and holders, or a 4 × 3 in label printer.
    Both layouts are built.

**Nice to have, later:** Google Wallet passes; a waitlist when a tier sells out; French ticket emails, calendar files and badges (the
pages are in French, these are not; orders record `lang: "fr"`).

## Run it locally (demo mode: no accounts needed)
Needs Node 22.23.4 or newer (Astro refuses older versions) and Python 3.
```bash
cd api && npm ci && cp .env.example .env     # STORE=memory, no Stripe key -> demo mode
# set NOW=2027-01-06 in api/.env: passes go on sale on 5 January
npm run dev                                   # API on http://localhost:8080; emails are printed in this terminal

cd web && npm ci
PUBLIC_API_BASE=http://localhost:8080/api PUBLIC_DEV_ADMIN_TOKEN=local-demo npm run dev
# PowerShell: $env:PUBLIC_API_BASE="http://localhost:8080/api"; $env:PUBLIC_DEV_ADMIN_TOKEN="local-demo"; npm run dev
```
Open these pages:
- http://localhost:4321/summit-2027.html: the passes. **Choose …** opens the purchase, then a demo checkout page (promo code
  `PARTNER10` takes 10% off); the ticket emails (with their links) print in the API terminal.
- http://localhost:4321/admin.html: the staff page with no sign-in. *Add speaker or staff ticket*; the **Badges**
  tab shows the badges and prints them (Letter sheet or one per label); the Check-in tab can print a badge per scan.
- `ticket.html#<token>`: open the link printed in an email: the ticket, the QR code and a badge preview.

Data is in memory and resets when the API restarts. Demo mode switches itself off when there is a Stripe key or
`STORE=firestore`.

Without the variables, `npm run dev` shows the site as it is without the API: a registration form, no ticket sales.

## Checks before any push
```bash
cd api && npm run typecheck && npm test
cd web && npm run build && npx astro check
python tools/check_site.py && python tools/fdi_map.py --check
```

## Notes for a Claude session picking this up
- Read `CLAUDE.md`, then this file, then `docs/TICKETING.md`.
- In this repository, use only the GitHub account `sharabiani-archangx` for git, pushes and pull requests (the repo-local
  `user.name` is `sharabiani-archangx` and `user.email` is `353878582+sharabiani-archangx@users.noreply.github.com`). On a computer
  with several accounts, set `GH_TOKEN=$(gh auth token --user sharabiani-archangx)` for a command instead of switching accounts.
  Never credit Claude in commits or pull requests.
- A push to `main` deploys to production: work on a feature branch and merge through pull requests, `staging` first.
- `api/src/tiers.json` is the single source for tiers, used by both the API and the page. The charged price is
  the Stripe Price found by `lookupKey`.
- Libraries in use: Astro 7, React 19, Hono 5, Stripe SDK 23 (API version 2026-11-18), firebase-admin 14,
  TypeScript 7.
