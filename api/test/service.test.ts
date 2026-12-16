import Stripe from "stripe";
import { beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../src/app.js";
import type { Verifier } from "../src/auth.js";
import { loadConfig } from "../src/config.js";
import { LogMailer } from "../src/email/mailer.js";
import { buildMime } from "../src/email/mime.js";
import type { Payments } from "../src/payments.js";
import { TicketService } from "../src/service.js";
import { MemoryStore } from "../src/store-memory.js";
import { ics } from "../src/ticket-media.js";
import { endOfDay, saleMode, getTier } from "../src/tiers.js";
import type { PaidInfo } from "../src/types.js";

const SECRET = "whsec_test_secret";
const stripe = new Stripe("sk_test_dummy");
const DEC = new Date("2026-12-15T15:00:00Z");   // registration still free
const FEB = new Date("2027-02-01T15:00:00Z");   // passes are paid

class FakePayments implements Payments {
  stripe = stripe;
  sessions: { orderId: string; priceId: string; quantity: number }[] = [];
  refunds: { pi: string; amount: number }[] = [];
  paid: PaidInfo = { paymentIntentId: "pi_1", invoiceId: "in_1", invoiceNumber: "ARCH-0001", invoiceUrl: "https://invoice.stripe.com/i/1",
    amountSubtotal: 499800, amountDiscount: 49980, amountTax: 58474, amountTotal: 508294, promotionCode: "PARTNER10" };
  async prices(keys: string[]) {
    return new Map(keys.map(k => [k, { id: "price_" + k, amount: 249900, currency: "cad" }]));
  }
  async createCheckout(order: { id: string; quantity: number }, _t: unknown, priceId: string) {
    this.sessions.push({ orderId: order.id, priceId, quantity: order.quantity });
    return { id: "cs_" + order.id, url: "https://checkout.stripe.com/c/pay/cs_" + order.id };
  }
  async paidInfo() { return this.paid; }
  async refund(pi: string, amount: number) { this.refunds.push({ pi, amount }); return "re_1"; }
  verifyWebhook(raw: string, sig: string) { return stripe.webhooks.constructEvent(raw, sig, SECRET); }
}

const staffVerifier: Verifier = {
  async staff(h) { return h === "Bearer staff" ? "ops@archangx.com" : null; },
  async scheduler(h) { return h === "Bearer scheduler"; },
};

let store: MemoryStore, payments: FakePayments, mailer: LogMailer, clock: Date, service: TicketService;
const config = loadConfig({ SITE_URL: "https://www.archangx.com", STRIPE_WEBHOOK_SECRET: SECRET });

function setup(at: Date) {
  store = new MemoryStore(); payments = new FakePayments(); mailer = new LogMailer(true); clock = at;
  service = new TicketService({ config, store, payments, mailer, sheet: { async log() {} }, clock: () => clock });
  return createApp(service, staffVerifier, config);
}

const person = (email: string, extra: Record<string, unknown> = {}) => ({
  name: "Ada Lovelace", email, organization: "Analytical Engines Ltd", role: "Engineer", phone: "+1 514 555 0123",
  days: ["conference"], evening: "Yes", ...extra,
});

const post = (app: ReturnType<typeof createApp>, path: string, body: unknown, auth?: string) =>
  app.request(path, { method: "POST", headers: { "Content-Type": "application/json", ...(auth ? { Authorization: auth } : {}) }, body: JSON.stringify(body) });

function webhook(app: ReturnType<typeof createApp>, type: string, object: Record<string, unknown>, id = "evt_" + Math.random().toString(36).slice(2)) {
  const payload = JSON.stringify({ id, object: "event", type, data: { object } });
  const sig = stripe.webhooks.generateTestHeaderString({ payload, secret: SECRET });
  return app.request("/api/stripe/webhook", { method: "POST", headers: { "Stripe-Signature": sig, "Content-Type": "application/json" }, body: payload });
}

describe("tiers", () => {
  it("free registration ends at midnight Toronto time on 31 December", () => {
    expect(endOfDay("2026-12-31").toISOString()).toBe("2027-01-01T05:00:00.000Z");
    const pass = getTier("pass-toronto")!;
    expect(saleMode(pass, new Date("2027-01-01T04:59:00Z"))).toBe("free");
    expect(saleMode(pass, new Date("2027-01-01T05:00:00Z"))).toBe("paid");
    expect(saleMode(pass, new Date("2027-06-21T12:00:00Z"))).toBe("closed");
  });
});

describe("free registration", () => {
  let app: ReturnType<typeof createApp>;
  beforeEach(() => { app = setup(DEC); });

  it("registers a partner-agency email and sends a 'received' email", async () => {
    const r = await post(app, "/api/register", { tierId: "partner-toronto", attendee: person("ada@asc-csa.gc.ca") });
    expect(r.status).toBe(201);
    const j = await r.json() as { number: string; status: string };
    expect(j).toEqual({ number: "MS27-TOR-000001", status: "pending_review" });
    expect(mailer.sent[0].subject).toContain("Registration received");
    expect((await store.inventory("partner-toronto")).sold).toBe(1);
  });

  it("rejects personal emails, other domains and duplicates", async () => {
    let r = await post(app, "/api/register", { tierId: "hackathon-toronto", attendee: person("ada@gmail.com", { days: ["hackathon"] }) });
    expect(r.status).toBe(400);
    r = await post(app, "/api/register", { tierId: "partner-toronto", attendee: person("ada@example.com") });
    expect(r.status).toBe(400);
    expect(((await r.json()) as { error: string }).error).toContain("official email");
    await post(app, "/api/register", { tierId: "hackathon-toronto", attendee: person("ada@uni.ca", { days: ["hackathon"] }) });
    r = await post(app, "/api/register", { tierId: "hackathon-toronto", attendee: person("ADA@uni.ca", { days: ["hackathon"] }) });
    expect(r.status).toBe(409);
  });

  it("passes are free before 1 January, so checkout is refused", async () => {
    let r = await post(app, "/api/register", { tierId: "pass-montreal", attendee: person("ada@uni.ca") });
    expect(r.status).toBe(201);
    r = await post(app, "/api/checkout", { tierId: "pass-montreal", quantity: 1, buyer: { name: "A", email: "a@co.ca", organization: "Co" }, attendees: [person("b@co.ca")] });
    expect(r.status).toBe(400);
  });

  it("staff approval issues the ticket with a QR code and a calendar file", async () => {
    await post(app, "/api/register", { tierId: "partner-toronto", attendee: person("ada@asc-csa.gc.ca") });
    const [t] = await store.listTickets();
    expect((await post(app, `/api/admin/tickets/${t.id}/approve`, {})).status).toBe(403);
    const r = await post(app, `/api/admin/tickets/${t.id}/approve`, {}, "Bearer staff");
    expect(r.status).toBe(200);
    const mail = mailer.sent.at(-1)!;
    expect(mail.subject).toContain("Your ticket");
    expect(mail.inline?.[0].cid).toBe("qr");
    expect(mail.attachments?.[0].filename).toMatch(/\.ics$/);
    const qr = await app.request(`/api/ticket/${t.manageToken}/qr.png`);
    expect(qr.headers.get("content-type")).toBe("image/png");
  });
});

describe("paid checkout", () => {
  let app: ReturnType<typeof createApp>;
  const buyer = { name: "Grace Hopper", email: "grace@navy.example", organization: "Navy" };
  const order2 = { tierId: "pass-toronto", quantity: 2, buyer, attendees: [person("a1@navy.example"), person("a2@navy.example", { days: [] })] };
  beforeEach(() => { app = setup(FEB); });

  async function checkout() {
    const r = await post(app, "/api/checkout", order2);
    expect(r.status).toBe(200);
    return (await r.json()) as { url: string; orderId: string };
  }

  it("holds seats, then issues one ticket per attendee when Stripe confirms payment", async () => {
    const { url, orderId } = await checkout();
    expect(url).toContain("checkout.stripe.com");
    expect(await store.inventory("pass-toronto")).toEqual({ sold: 0, held: 2 });
    const r = await webhook(app, "checkout.session.completed", { id: "cs_" + orderId, object: "checkout.session", payment_status: "paid", metadata: { orderId } }, "evt_paid");
    expect(((await r.json()) as { result: string }).result).toBe("issued 2");
    expect(await store.inventory("pass-toronto")).toEqual({ sold: 2, held: 0 });
    const tickets = await store.ticketsForOrder(orderId);
    expect(tickets.map(t => t.status)).toEqual(["approved", "approved"]);
    expect(tickets.reduce((s, t) => s + t.amountPaid, 0)).toBe(508294);
    const order = await store.getOrder(orderId);
    expect(order?.promotionCode).toBe("PARTNER10");
    const subjects = mailer.sent.map(m => m.subject);
    expect(subjects[0]).toContain("Order confirmed");
    expect(subjects.filter(s => s.startsWith("Your ticket"))).toHaveLength(2);
    expect(mailer.sent[1].cc).toEqual([buyer.email]); // buyer is copied on each ticket

    // the same event again, and a second event for the same session, change nothing
    expect(((await (await webhook(app, "checkout.session.completed", { id: "cs_" + orderId, payment_status: "paid", metadata: { orderId } }, "evt_paid")).json()) as { result: string }).result).toBe("duplicate");
    expect(((await (await webhook(app, "checkout.session.completed", { id: "cs_" + orderId, payment_status: "paid", metadata: { orderId } })).json()) as { result: string }).result).toBe("already paid");
    expect(await store.ticketsForOrder(orderId)).toHaveLength(2);
  });

  it("rejects a bad signature", async () => {
    const r = await app.request("/api/stripe/webhook", { method: "POST", headers: { "Stripe-Signature": "t=1,v1=bad" }, body: "{}" });
    expect(r.status).toBe(400);
  });

  it("releases held seats when the checkout expires", async () => {
    const { orderId } = await checkout();
    await webhook(app, "checkout.session.expired", { id: "cs_" + orderId, metadata: { orderId } });
    expect(await store.inventory("pass-toronto")).toEqual({ sold: 0, held: 0 });
    expect((await store.getOrder(orderId))?.status).toBe("expired");
  });

  it("refuses when there are not enough seats left", async () => {
    await store.createPendingOrder({ id: "x", tierId: "pass-toronto", quantity: 299, status: "pending", buyer, attendees: [], currency: "cad", createdAt: "", updatedAt: "" }, 300);
    const r = await post(app, "/api/checkout", order2);
    expect(r.status).toBe(409);
  });

  it("a full refund in Stripe cancels the tickets and frees the seats", async () => {
    const { orderId } = await checkout();
    await webhook(app, "checkout.session.completed", { id: "cs_" + orderId, payment_status: "paid", metadata: { orderId } });
    const r = await webhook(app, "charge.refunded", { id: "ch_1", object: "charge", payment_intent: "pi_1", refunded: true, amount: 508294, amount_refunded: 508294 });
    expect(((await r.json()) as { result: string }).result).toBe("refunded 2");
    expect((await store.ticketsForOrder(orderId)).every(t => t.status === "refunded")).toBe(true);
    expect((await store.inventory("pass-toronto")).sold).toBe(0);
  });

  it("staff can cancel one ticket with a refund of its share", async () => {
    const { orderId } = await checkout();
    await webhook(app, "checkout.session.completed", { id: "cs_" + orderId, payment_status: "paid", metadata: { orderId } });
    const [t1] = await store.ticketsForOrder(orderId);
    const r = await post(app, `/api/admin/tickets/${t1.id}/cancel`, { reason: "Duplicate", refund: true }, "Bearer staff");
    expect(r.status).toBe(200);
    expect(payments.refunds).toEqual([{ pi: "pi_1", amount: t1.amountPaid }]);
    expect((await store.getTicket(t1.id))?.status).toBe("refunded");
    expect((await store.inventory("pass-toronto")).sold).toBe(1);
  });

  it("checks in once, and only for the right city", async () => {
    const { orderId } = await checkout();
    await webhook(app, "checkout.session.completed", { id: "cs_" + orderId, payment_status: "paid", metadata: { orderId } });
    const [t] = await store.ticketsForOrder(orderId);
    const scan = async (code: string, city?: string) =>
      ((await (await post(app, "/api/admin/checkin", { code, city }, "Bearer staff")).json()) as { result: string }).result;
    expect(await scan("MS27:" + t.checkinCode, "montreal")).toBe("wrong_city");
    expect(await scan("MS27:" + t.checkinCode, "toronto")).toBe("ok");
    expect(await scan(t.checkinCode.toLowerCase(), "toronto")).toBe("already");
    expect(await scan("NOPE")).toBe("unknown");
  });

  it("lets an attendee add their details from the emailed link", async () => {
    const { orderId } = await checkout();
    await webhook(app, "checkout.session.completed", { id: "cs_" + orderId, payment_status: "paid", metadata: { orderId } });
    const t = (await store.ticketsForOrder(orderId))[1];
    expect(t.detailsComplete).toBe(false);
    const r = await app.request(`/api/ticket/${t.manageToken}`, { method: "PUT", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ phone: "+1 416 555 0100", days: ["conference", "workshops", "bogus"], evening: "No", notes: "Vegetarian" }) });
    expect(r.status).toBe(200);
    const v = (await r.json()) as { detailsComplete: boolean; attendee: { days: string[] } };
    expect(v.detailsComplete).toBe(true);
    expect(v.attendee.days).toEqual(["conference", "workshops"]);
    expect((await app.request("/api/ticket/not-a-real-token-123")).status).toBe(404);
  });

  it("exports CSV without spreadsheet formulas", async () => {
    await post(app, "/api/register", { tierId: "hackathon-toronto", attendee: person("eve@uni.ca", { name: "=HYPERLINK(1)", days: ["hackathon"] }) });
    const r = await app.request("/api/admin/export.csv", { headers: { Authorization: "Bearer staff" } });
    const text = await r.text();
    expect(text).toContain("'=HYPERLINK(1)");
  });
});

describe("email files", () => {
  it("builds a MIME message with an inline image and an attachment", () => {
    const mime = buildMime({ from: "a@b.c", to: ["x@y.z"], subject: "Your ticket — Toronto", text: "hi", html: "<p>hi</p>",
      inline: [{ cid: "qr", filename: "q.png", contentType: "image/png", data: Buffer.from([1, 2, 3]) }],
      attachments: [{ filename: "e.ics", contentType: "text/calendar", data: Buffer.from("BEGIN:VCALENDAR") }] });
    expect(mime).toMatch(/^From: a@b\.c\r\n/);
    expect(mime).toContain("Subject: =?UTF-8?B?");
    expect(mime).toContain("multipart/mixed");
    expect(mime).toContain("Content-ID: <qr>");
  });

  it("writes a calendar file with folded lines", () => {
    const t = { id: "t1", number: "MS27-TOR-000001", tierId: "pass-toronto", city: "toronto" } as never;
    const out = ics(t, "https://www.archangx.com/ticket.html#" + "x".repeat(80));
    expect(out).toContain("DTSTART:20270621T120000Z");
    expect(out.split("\r\n").every(l => Buffer.byteLength(l) <= 75)).toBe(true);
  });
});

describe("local demo mode", () => {
  it("is off unless the store is in memory and there is no Stripe key", () => {
    expect(loadConfig({ STORE: "memory" }).dev.on).toBe(true);
    expect(loadConfig({ STORE: "memory", STRIPE_SECRET_KEY: "rk_test_x" }).dev.on).toBe(false);
    expect(loadConfig({ DEV_ADMIN_TOKEN: "x", NOW: "2027-01-02" }).dev).toMatchObject({ on: false, adminToken: "", now: "" });
  });
});
