// Entry point: wires the real dependencies (Firestore, Stripe, Gmail, Sheets) and starts the HTTP server.
// Local run without Google Cloud: STORE=memory EMAIL_MODE=log npm run dev (see .env.example).
import { serve } from "@hono/node-server";
import { initializeApp } from "firebase-admin/app";
import { getFirestore } from "firebase-admin/firestore";
import { createApp } from "./app.js";
import { googleVerifier } from "./auth.js";
import { loadConfig } from "./config.js";
import { makeMailer } from "./email/mailer.js";
import { stripePayments } from "./payments.js";
import { makeSheetLog } from "./sheets.js";
import { TicketService } from "./service.js";
import type { Store } from "./store.js";
import { FirestoreStore } from "./store-firestore.js";
import { MemoryStore } from "./store-memory.js";

const config = loadConfig();
if (!config.stripeSecretKey) console.warn("STRIPE_SECRET_KEY is not set: checkout will fail");
initializeApp();
let store: Store;
if (config.store === "memory") {
  store = new MemoryStore();
} else {
  const db = getFirestore(config.firestoreDatabase);
  db.settings({ ignoreUndefinedProperties: true });
  store = new FirestoreStore(db);
}
const service = new TicketService({
  config, store, payments: stripePayments(config), mailer: makeMailer(config), sheet: makeSheetLog(config),
});
const app = createApp(service, googleVerifier(config), config);
serve({ fetch: app.fetch, port: config.port }, info => console.log(`tickets API on :${info.port} (store: ${config.store}, email: ${config.emailMode})`));
