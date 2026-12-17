import Stripe from "stripe";
import { beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../src/app.js";
import type { Verifier } from "../src/auth.js";
import { loadConfig } from "../src/config.js";
import { AllowlistMailer, LogMailer } from "../src/email/mailer.js";
import { buildMime } from "../src/email/mime.js";
import type { Payments } from "../src/payments.js";
import { TicketService } from "../src/service.js";
import { MemoryStore } from "../src/store-memory.js";
import { ics } from "../src/ticket-media.js";
import { displayPrice, endOfDay, saleMode, getTier, tiers as allTiers } from "../src/tiers.js";
import type { PaidInfo } from "../src/types.js";

const SECRET = "whsec_test_secret";
const stripe = new Stripe("sk_test_dummy");
const DEC = new Date("2026-12-15T15:00:00Z");   // registration still free
const FEB = new Date("2027-02-01T15:00:00Z");   // passes are paid

class FakePayments implements Payments {
  stripe = stripe;
  sessions: { orderId: string; priceId: string; quantity: number }[] = [];
  refunds: { pi: string; amount: number }[] = [];
  paid: PaidInfo = { paymentIntentId: "pi_1", receiptUrl: "https://pay.stripe.com/receipts/1",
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

describe("free registration until 31 December", () => {
  let app: ReturnType<typeof createApp>;
  beforeEach(() => { app = setup(DEC); });

  it("issues a pass at once, with a QR code and a calendar file", async () => {
    const r = await post(app, "/api/register", { tierId: "pass-toronto", attendee: person("ada@uni.ca") });
    expect(r.status).toBe(201);
    expect(await r.json()).toEqual({ number: "MS27-TOR-000001", status: "approved" });
    const mail = mailer.sent.at(-1)!;
    expect(mail.subject).toContain("Your ticket");
    expect(mail.inline?.[0].cid).toBe("qr");
    expect(mail.attachments?.[0].filename).toMatch(/\.ics$/);
    expect((await store.inventory("pass-toronto")).sold).toBe(1);
    const [t] = await store.listTickets();
    const qr = await app.request(`/api/ticket/${t.manageToken}/qr.png`);
    expect(qr.headers.get("content-type")).toBe("image/png");
  });

  it("rejects personal emails and duplicates, and refuses checkout while passes are free", async () => {
    let r = await post(app, "/api/register", { tierId: "pass-toronto", attendee: person("ada@gmail.com") });
    expect(r.status).toBe(400);
    await post(app, "/api/register", { tierId: "pass-toronto", attendee: person("ada@uni.ca") });
    r = await post(app, "/api/register", { tierId: "pass-toronto", attendee: person("ADA@uni.ca") });
    expect(r.status).toBe(409);
    r = await post(app, "/api/checkout", { tierId: "pass-montreal", quantity: 1, buyer: { name: "A", email: "a@co.ca", organization: "Co", phone: "+1 416 555 0100" }, attendees: [person("b@co.ca")] });
    expect(r.status).toBe(400);
  });

  it("only the passes are on sale", async () => {
    const r = await app.request("/api/tiers");
    const { tiers } = (await r.json()) as { tiers: { id: string }[] };
    expect(tiers.map(t => t.id)).toEqual(["early-toronto", "pass-toronto", "early-montreal", "pass-montreal"]);
  });

  it("staff can approve a ticket waiting for review", async () => {
    const [t] = (await store.createTickets([{ tierId: "pass-toronto", city: "toronto", status: "pending_review", source: "register",
      orderId: null, buyerEmail: null, attendee: person("ada@uni.ca"), detailsComplete: true, manageToken: "m".repeat(22),
      checkinCode: "ABCDEFGHJKLM", amountPaid: 0, currency: "cad" }], 300)) as { id: string }[];
    expect((await post(app, `/api/admin/tickets/${t.id}/approve`, {})).status).toBe(403);
    expect((await post(app, `/api/admin/tickets/${t.id}/approve`, {}, "Bearer staff")).status).toBe(200);
    expect(mailer.sent.at(-1)!.subject).toContain("Your ticket");
  });
});

describe("paid checkout", () => {
  let app: ReturnType<typeof createApp>;
  const buyer = { name: "Grace Hopper", email: "grace@navy.example", organization: "Navy", phone: "+1 416 555 0100" };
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

  it("asks for the buyer's contact details and keeps them before payment", async () => {
    const r = await post(app, "/api/checkout", { ...order2, buyer: { ...buyer, phone: "" } });
    expect(r.status).toBe(400);
    expect(payments.sessions).toHaveLength(0);
    const { orderId } = await checkout();
    expect(await store.getOrder(orderId)).toMatchObject({ status: "pending", buyer });
  });

  it("sells each pass type separately, but only one pass per person and city", async () => {
    const one = { tierId: "early-toronto", quantity: 1, buyer, attendees: [person("a1@navy.example")] };
    const { orderId } = (await (await post(app, "/api/checkout", one)).json()) as { orderId: string };
    expect(payments.sessions[0].priceId).toBe("price_summit2027-summit-early-bird-toronto");
    expect(await store.inventory("pass-toronto")).toEqual({ sold: 0, held: 0 });
    await webhook(app, "checkout.session.completed", { id: "cs_" + orderId, payment_status: "paid", metadata: { orderId } });
    expect((await post(app, "/api/checkout", { ...one, tierId: "pass-toronto" })).status).toBe(409);
    expect((await post(app, "/api/checkout", { ...one, tierId: "early-montreal" })).status).toBe(200);
  });

  it("lets early bird attendees edit their ticket after early bird sales close", async () => {
    const one = { tierId: "early-toronto", quantity: 1, buyer, attendees: [person("a1@navy.example")] };
    const { orderId } = (await (await post(app, "/api/checkout", one)).json()) as { orderId: string };
    await webhook(app, "checkout.session.completed", { id: "cs_" + orderId, payment_status: "paid", metadata: { orderId } });
    const [t] = await store.ticketsForOrder(orderId);
    clock = new Date("2027-05-01T15:00:00Z");
    expect((await post(app, "/api/checkout", one)).status).toBe(410);
    expect(((await (await app.request(`/api/ticket/${t.manageToken}`)).json()) as { editable: boolean }).editable).toBe(true);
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

  it("emails the receipt link with the order confirmation", async () => {
    const { orderId } = await checkout();
    await webhook(app, "checkout.session.completed", { id: "cs_" + orderId, payment_status: "paid", metadata: { orderId } });
    expect(mailer.sent[0].text).toContain("https://pay.stripe.com/receipts/1");
    expect(mailer.sent[0].text).not.toMatch(/invoice/i);
  });

  it("exports CSV without spreadsheet formulas", async () => {
    await post(app, "/api/admin/tickets", { city: "toronto", badgeKind: "speaker", attendee: { name: "=HYPERLINK(1)", email: "eve@uni.ca" } }, "Bearer staff");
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

describe("tickets file", () => {
  it("is consistent", () => {
    expect(new Set(allTiers.map(t => t.id)).size).toBe(allTiers.length);
    expect(new Set(allTiers.map(t => t.lookupKey)).size).toBe(allTiers.length);
    for (const t of allTiers) {
      expect(Number.isInteger(t.price) && t.price >= 50, `${t.id}: price is in cents`).toBe(true);
      expect(t.capacity).toBeGreaterThan(0);
    }
    for (const city of new Set(allTiers.map(t => t.city))) {
      expect(allTiers.filter(t => t.city === city && t.staffTickets), `${city}: one tier for staff tickets`).toHaveLength(1);
    }
  });

  it("puts early bird on sale from its first to its last day, Toronto time", () => {
    const early = getTier("early-toronto")!;
    expect(saleMode(early, new Date("2027-01-01T04:59:00Z"))).toBe("soon");
    expect(saleMode(early, new Date("2027-01-01T05:00:00Z"))).toBe("paid");
    expect(saleMode(early, new Date("2027-04-01T03:59:00Z"))).toBe("paid"); // summer time by then
    expect(saleMode(early, new Date("2027-04-01T04:00:00Z"))).toBe("closed");
    expect(displayPrice({ ...early, price: 69500 })).toBe("CA$695 + tax");
    expect(displayPrice({ ...early, price: 249950 })).toBe("CA$2,499.50 + tax");
  });
});

describe("staging", () => {
  it("pretends another date only with a Stripe test key", () => {
    expect(loadConfig({ STRIPE_SECRET_KEY: "rk_test_x", TEST_NOW: "2027-01-15" }).testNow).toBe("2027-01-15");
    expect(loadConfig({ STRIPE_SECRET_KEY: "rk_live_x", TEST_NOW: "2027-01-15" }).testNow).toBe("");
    expect(loadConfig({ TEST_NOW: "2027-01-15" }).testNow).toBe("");
  });

  it("signs in as the mailbox when the sending address is an alias", () => {
    expect(loadConfig({ MAIL_USER: "staff@archangx.com" })).toMatchObject({ mailFrom: "tickets@archangx.com", mailUser: "staff@archangx.com" });
    expect(loadConfig({ MAIL_USER: "" }).mailUser).toBe("tickets@archangx.com");
  });

  it("emails only the allowed addresses", async () => {
    const real = new LogMailer(true), other = new LogMailer(true);
    const m = new AllowlistMailer(real, other, ["@archangx.com", "me@partner.ca"]);
    await m.send({ to: ["Staff@archangx.com"], cc: ["x@real-customer.com"], subject: "S", text: "", html: "" });
    await m.send({ to: ["x@real-customer.com"], cc: ["me@partner.ca"], subject: "S", text: "", html: "" });
    await m.send({ to: ["x@notarchangx.com"], subject: "S", text: "", html: "" });
    expect(real.sent).toMatchObject([{ to: ["Staff@archangx.com"], cc: undefined, subject: "[TEST] S" }]);
    expect(other.sent).toHaveLength(2);
  });
});

describe("local demo mode", () => {
  it("is off unless the store is in memory and there is no Stripe key", () => {
    expect(loadConfig({ STORE: "memory" }).dev.on).toBe(true);
    expect(loadConfig({ STORE: "memory", STRIPE_SECRET_KEY: "rk_test_x" }).dev.on).toBe(false);
    expect(loadConfig({ DEV_ADMIN_TOKEN: "x", NOW: "2027-01-02" }).dev).toMatchObject({ on: false, adminToken: "", now: "" });
  });
});

describe("badges", () => {
  let app: ReturnType<typeof createApp>;
  beforeEach(() => { app = setup(FEB); });
  const get = async <T>(path: string) => (await (await app.request(path, { headers: { Authorization: "Bearer staff" } })).json()) as T;
  type Badge = { id: string; kind: string; firstLine: string; name: string; organization: string; qr: string; printedAt: string | null };

  async function speaker(extra: Record<string, unknown> = {}) {
    const r = await post(app, "/api/admin/tickets", { city: "montreal", badgeKind: "speaker", sendEmail: false,
      attendee: { name: "Katherine Johnson", email: "kj@gmail.com", organization: "NASA", role: "Mathematician", badgeName: "Kathy" }, ...extra }, "Bearer staff");
    return { status: r.status, t: (await r.json()) as { id: string; number: string; manageToken: string; checkinCode: string; status: string; source: string } };
  }

  it("staff create speaker tickets (personal emails allowed, no email unless asked, never refused for capacity)", async () => {
    expect((await post(app, "/api/admin/tickets", { city: "montreal", badgeKind: "speaker", attendee: { name: "X", email: "x@y.ca" } })).status).toBe(403);
    const { status, t } = await speaker();
    expect(status).toBe(201);
    expect(t).toMatchObject({ number: "MS27-MTL-000001", status: "approved", source: "staff" });
    expect(mailer.sent).toHaveLength(0);
    expect((await speaker()).status).toBe(409);
    expect((await post(app, "/api/admin/tickets", { city: "online", badgeKind: "speaker", attendee: { name: "X", email: "x@y.ca" } }, "Bearer staff")).status).toBe(400);
    expect((await post(app, "/api/admin/tickets", { city: "toronto", badgeKind: "vip", attendee: { name: "X", email: "x@y.ca" } }, "Bearer staff")).status).toBe(400);
    await store.createPendingOrder({ id: "full", tierId: "pass-toronto", quantity: 300, status: "pending", buyer: { name: "", email: "", organization: "" }, attendees: [], currency: "cad", createdAt: "", updatedAt: "" }, 300);
    const r = await post(app, "/api/admin/tickets", { city: "toronto", badgeKind: "staff", sendEmail: true, attendee: { name: "Sam Staff", email: "sam@archangx.com" } }, "Bearer staff");
    expect(r.status).toBe(201);
    expect(mailer.sent.at(-1)!.subject).toContain("Your ticket");
  });

  it("lists badges with a QR, marks them printed, and lists them again after a change", async () => {
    const { t } = await speaker();
    let { badges } = await get<{ badges: Badge[] }>("/api/admin/badges?city=montreal&unprinted=1");
    expect(badges).toHaveLength(1);
    expect(badges[0]).toMatchObject({ kind: "speaker", firstLine: "Kathy", name: "Katherine Johnson", organization: "NASA", printedAt: null });
    expect(badges[0].qr).toMatch(/^<svg/);
    expect((await get<{ badges: Badge[] }>("/api/admin/badges?city=toronto")).badges).toHaveLength(0);

    expect(((await (await post(app, "/api/admin/badges/printed", { ids: [t.id] }, "Bearer staff")).json()) as { marked: number }).marked).toBe(1);
    expect((await get<{ badges: Badge[] }>("/api/admin/badges?city=montreal&unprinted=1")).badges).toHaveLength(0);
    expect((await get<{ badges: Badge[] }>("/api/admin/badges?city=montreal")).badges[0].printedAt).not.toBeNull();

    // the attendee changes their notes: no reprint; their badge name: reprint
    const put = (b: unknown) => app.request(`/api/ticket/${t.manageToken}`, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(b) });
    const base = { phone: "+1 514 555 0100", days: ["conference"], evening: "No" };
    await put({ ...base, notes: "Vegetarian" });
    expect((await get<{ badges: Badge[] }>("/api/admin/badges?city=montreal&unprinted=1")).badges).toHaveLength(0);
    const v = (await (await put({ ...base, badgeName: "Katherine" })).json()) as { badge: { firstLine: string; printed: boolean; deadline: string } };
    expect(v.badge).toEqual({ kind: "speaker", firstLine: "Katherine", printed: false, deadline: "30 June 2027" });
    expect((await get<{ badges: Badge[] }>("/api/admin/badges?city=montreal&unprinted=1")).badges).toHaveLength(1);

    // staff change the band
    expect((await post(app, `/api/admin/tickets/${t.id}/badge`, { kind: "sponsor" }, "Bearer staff")).status).toBe(200);
    expect((await get<{ badges: Badge[] }>(`/api/admin/badges?ids=${t.id}`)).badges[0].kind).toBe("sponsor");
  });

  it("check-in returns the badge, ready to print at the door", async () => {
    const { t } = await speaker();
    const r = (await (await post(app, "/api/admin/checkin", { code: t.checkinCode, city: "montreal" }, "Bearer staff")).json()) as { result: string; badge: Badge };
    expect(r.result).toBe("ok");
    expect(r.badge).toMatchObject({ id: t.id, firstLine: "Kathy" });
  });

  it("reminds attendees with incomplete details 7 and 2 days before the badge deadline", async () => {
    await post(app, "/api/admin/tickets", { city: "toronto", badgeKind: "attendee", attendee: { name: "No Details", email: "nd@co.ca" } }, "Bearer staff");
    const deadline = new Date("2027-06-07T12:00:00Z"); // Toronto starts 21 June; 14 days before
    const run = async (daysBefore: number) => {
      clock = new Date(deadline.getTime() - daysBefore * 86_400_000);
      return ((await (await post(app, "/api/tasks/reminders", {}, "Bearer scheduler")).json()) as { sent: number }).sent;
    };
    expect(await run(10)).toBe(0);
    expect(await run(5)).toBe(1);
    expect(mailer.sent.at(-1)!.subject).toContain("please check your details by 7 June 2027");
    expect(await run(4)).toBe(0);
    expect(await run(1)).toBe(1);
  });
});
