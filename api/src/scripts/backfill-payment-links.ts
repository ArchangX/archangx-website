// Phase 0 -> Phase 2 cutover: imports every paid Checkout Session of the Payment Links named in tiers.json
// ("paymentLink") into Firestore, issues the tickets and emails them. Safe to run more than once.
//
//   npm run backfill                 dry run: lists what would be imported
//   npm run backfill -- --write      imports and sends the ticket emails
//
// Needs the same environment as the service (STRIPE_SECRET_KEY, EMAIL_MODE, MAIL_FROM, SERVICE_ACCOUNT_EMAIL, ...)
// and Google credentials (gcloud auth application-default login, with permission to use the runtime service account).
import { initializeApp } from "firebase-admin/app";
import { getFirestore } from "firebase-admin/firestore";
import { Alerts } from "../alerts.js";
import { loadConfig } from "../config.js";
import { makeMailer } from "../email/mailer.js";
import { stripePayments } from "../payments.js";
import { makeSheetLog } from "../sheets.js";
import { TicketService } from "../service.js";
import { FirestoreStore } from "../store-firestore.js";
import { MemoryStore } from "../store-memory.js";
import { tiers } from "../tiers.js";

const write = process.argv.includes("--write");
const config = loadConfig();
const payments = stripePayments(config);
initializeApp();
const store = config.store === "memory" ? new MemoryStore() : new FirestoreStore((() => {
  const db = getFirestore(config.firestoreDatabase); db.settings({ ignoreUndefinedProperties: true }); return db;
})());
const alerts = new Alerts(config);
const service = new TicketService({ config, alerts, store, payments, mailer: makeMailer(config), sheet: makeSheetLog(config, alerts) });

const links = new Map<string, string>(); // payment link URL -> id
for await (const pl of payments.stripe.paymentLinks.list({ limit: 100 })) links.set(pl.url, pl.id);

for (const [tier, url] of tiers.flatMap(t => (t.prices ?? []).flatMap(p => (p.paymentLink ? [[t, p.paymentLink] as const] : [])))) {
  const linkId = links.get(url);
  if (!linkId) { console.warn(`${tier.id}: no Stripe Payment Link with URL ${url}`); continue; }
  for await (const s of payments.stripe.checkout.sessions.list({ payment_link: linkId, status: "complete", limit: 100, expand: ["data.payment_intent.latest_charge"] })) {
    if (s.payment_status === "unpaid") continue;
    const pi = s.payment_intent && typeof s.payment_intent !== "string" ? s.payment_intent : null;
    const charge = pi?.latest_charge && typeof pi.latest_charge !== "string" ? pi.latest_charge : null;
    if (charge?.amount_refunded) { console.warn(`${tier.id} ${s.id}: skipped, ${charge.refunded ? "refunded" : "partly refunded: create its tickets by hand"}`); continue; }
    const items = await payments.stripe.checkout.sessions.listLineItems(s.id, { limit: 10 });
    const quantity = items.data.reduce((n, li) => n + (li.quantity ?? 0), 0) || 1;
    console.log(`${tier.id} ${s.id}: ${await service.importPaymentLinkSession(s, tier, quantity, !write)}`);
  }
}
if (!write) console.log("\nDry run. Add --write to import and email the tickets.");
