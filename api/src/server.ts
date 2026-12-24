// Entry point: wires the real dependencies (Firestore, Stripe, Gmail, Sheets) and starts the HTTP server.
// Local run without Google Cloud: STORE=memory EMAIL_MODE=log npm run dev (see .env.example).
import { serve } from "@hono/node-server";
import { initializeApp } from "firebase-admin/app";
import { getFirestore } from "firebase-admin/firestore";
import { Alerts } from "./alerts.js";
import { createApp } from "./app.js";
import { googleVerifier } from "./auth.js";
import { loadConfig } from "./config.js";
import { makeMailer } from "./email/mailer.js";
import { stripePayments } from "./payments.js";
import { devPayments } from "./payments-dev.js";
import type { Verifier } from "./auth.js";
import { makeSheetLog } from "./sheets.js";
import { TicketService } from "./service.js";
import type { Store } from "./store.js";
import { FirestoreStore } from "./store-firestore.js";
import { MemoryStore } from "./store-memory.js";

const config = loadConfig();
if (config.dev.on) console.warn("LOCAL DEMO MODE: fake Stripe checkout, in-memory data, emails printed here" + (config.dev.now ? `, pretending it is ${config.dev.now}` : ""));
else if (!config.stripeSecretKey) console.warn("STRIPE_SECRET_KEY is not set: checkout will fail");
initializeApp();
let store: Store;
if (config.store === "memory") {
  store = new MemoryStore();
} else {
  const db = getFirestore(config.firestoreDatabase);
  db.settings({ ignoreUndefinedProperties: true });
  store = new FirestoreStore(db);
}
const pretend = config.dev.now || config.testNow;
if (config.testNow) console.warn(`TEST_NOW: pretending it is ${config.testNow} (Stripe test key)`);
const alerts = new Alerts(config);
const service = new TicketService({
  config, alerts, store, payments: config.dev.on ? devPayments(config) : stripePayments(config), mailer: makeMailer(config), sheet: makeSheetLog(config, alerts),
  clock: pretend ? () => new Date(pretend + "T12:00:00-05:00") : undefined,
});
const google = googleVerifier(config);
// local demo: "Bearer <DEV_ADMIN_TOKEN>" counts as a staff sign-in
const verifier: Verifier = config.dev.adminToken
  ? { staff: async h => (h === `Bearer ${config.dev.adminToken}` ? "demo@archangx.com" : google.staff(h)), scheduler: h => google.scheduler(h) }
  : google;
const app = createApp(service, verifier, config, alerts);
serve({ fetch: app.fetch, port: config.port }, info => console.log(`tickets API on :${info.port} (store: ${config.store}, email: ${config.emailMode})`));
