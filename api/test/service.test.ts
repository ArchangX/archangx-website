import Stripe from "stripe";
import { beforeEach, describe, expect, it } from "vitest";
import { Alerts } from "../src/alerts.js";
import { createApp } from "../src/app.js";
import type { Verifier } from "../src/auth.js";
import { loadConfig } from "../src/config.js";
import { AllowlistMailer, LogMailer } from "../src/email/mailer.js";
import { buildMime } from "../src/email/mime.js";
import type { Line, Payments } from "../src/payments.js";
import { isCanadianUniversityEmail, promoRules, type Promo } from "../src/promos.js";
import { TicketService } from "../src/service.js";
import { MemoryStore } from "../src/store-memory.js";
import { ics } from "../src/ticket-media.js";
import { currentPrice, displayPrice, endOfDay, saleMode, getTier, groupPercent, isPersonalEmail, priceNote, tiers as allTiers, type Tier } from "../src/tiers.js";
import type { PaidInfo } from "../src/types.js";

const SECRET = "whsec_test_secret";
const stripe = new Stripe("sk_test_dummy");
const DEC = new Date("2026-12-15T15:00:00Z");   // before sales open
const FEB = new Date("2027-02-01T15:00:00Z");   // early bird

// What is on sale now, then passes of the kinds the API also supports: free by application, reduced price, deposit, online
const onSale = [...allTiers];
const extra = (id: string, more: Partial<Tier>): Tier => ({ ...getTier("pass-toronto")!, id, name: id, formerIds: [], staffTickets: false, popular: false,
  capacity: 40, prices: [{ price: 39500, lookupKey: id }], review: true, proof: "How you qualify", salesEnd: undefined, ...more });
allTiers.push(extra("test-reduced", {}), extra("test-deposit", { deposit: true }), extra("test-free", { kind: "free", prices: undefined }),
  extra("test-online", { kind: "free", prices: undefined, online: true, days: ["conference-online", "hackathon-online"] }),
  extra("test-open", { kind: "free", prices: undefined, review: false, proof: undefined }));

class FakePayments implements Payments {
  stripe = stripe;
  sessions: { orderId: string; priceId: string; quantity: number; lines: Line[]; promo?: string }[] = [];
  promos: Record<string, Partial<Promo>> = {};
  async promo(code: string): Promise<Promo | null> {
    const p = this.promos[code.toUpperCase()];
    return p ? { id: "promo_" + code.toUpperCase(), code: code.toUpperCase(), percentOff: null, amountOff: null, products: null, singleUse: false, metadata: {}, ...p } : null;
  }
  refunds: { pi: string; amount: number }[] = [];
  paid: PaidInfo = { paymentIntentId: "pi_1", receiptUrl: "https://pay.stripe.com/receipts/1",
    amountSubtotal: 499800, amountDiscount: 49980, amountTax: 58474, amountTotal: 508294, promotionCode: "PARTNER10", byProduct: {} };
  async prices(keys: string[]) {
    return new Map(keys.map(k => [k, { id: "price_" + k, product: "prod_" + k, amount: 249900, currency: "cad" }]));
  }
  async createCheckout(order: { id: string; quantity: number }, lines: Line[], promo?: Promo | null) {
    this.sessions.push({ orderId: order.id, priceId: lines[0].price.id, quantity: order.quantity, lines, promo: promo?.id });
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
const ENV = { SITE_URL: "https://www.archangx.com", STRIPE_WEBHOOK_SECRET: SECRET, REVIEW_EMAIL: "" };
let logs: Record<string, unknown>[], slack: { url: string; text: string }[];

function setup(at: Date, config = loadConfig(ENV)) {
  store = new MemoryStore(); payments = new FakePayments(); mailer = new LogMailer(true); clock = at;
  logs = []; slack = [];
  const alerts = new Alerts(config, l => logs.push(JSON.parse(l)), (async (url: string, init: { body: string }) => {
    slack.push({ url, ...JSON.parse(init.body) });
    return new Response("ok");
  }) as unknown as typeof fetch);
  service = new TicketService({ config, alerts, store, payments, mailer, sheet: { async log() {} }, clock: () => clock });
  return createApp(service, staffVerifier, config, alerts);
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
  it("go on sale on 5 January and close after the last day of online sales, Toronto time", () => {
    expect(endOfDay("2026-12-31").toISOString()).toBe("2027-01-01T05:00:00.000Z");
    const mode = (id: string, at: string) => saleMode(getTier(id)!, new Date(at));
    expect(mode("pass-toronto", "2027-01-05T04:59:00Z")).toBe("soon");
    expect(mode("pass-toronto", "2027-01-05T05:00:00Z")).toBe("paid");
    expect(mode("pass-toronto", "2027-06-19T03:59:00Z")).toBe("paid");
    expect(mode("pass-toronto", "2027-06-19T04:00:00Z")).toBe("closed");
    expect(mode("pass-montreal", "2027-07-13T03:59:00Z")).toBe("paid");
    expect(mode("pass-montreal", "2027-07-13T04:00:00Z")).toBe("closed");
  });

  it("refuse personal emails, but not a university's own mail. or live. addresses", () => {
    for (const e of ["a@gmail.com", "a@yahoo.co.uk", "a@live.ca", "a@mail.com", "a@hotmail.fr"]) expect(isPersonalEmail(e), e).toBe(true);
    for (const e of ["a@mail.mcgill.ca", "a@live.concordia.ca", "a@mail.ubc.ca", "a@mail.utoronto.ca"]) expect(isPersonalEmail(e), e).toBe(false);
  });
});

describe("free registration", () => {
  let app: ReturnType<typeof createApp>;
  beforeEach(() => { app = setup(FEB); });

  it("issues a pass at once, with a QR code and a calendar file", async () => {
    const r = await post(app, "/api/register", { tierId: "test-open", attendee: person("ada@uni.ca") });
    expect(r.status).toBe(201);
    expect(await r.json()).toEqual({ number: "MS27-TOR-000001", status: "approved" });
    const mail = mailer.sent.at(-1)!;
    expect(mail.subject).toContain("Your ticket");
    expect(mail.inline?.[0].cid).toBe("qr");
    expect(mail.attachments?.[0].filename).toMatch(/\.ics$/);
    expect((await store.inventory("test-open")).sold).toBe(1);
    const [t] = await store.listTickets();
    const qr = await app.request(`/api/ticket/${t.manageToken}/qr.png`);
    expect(qr.headers.get("content-type")).toBe("image/png");
  });

  it("rejects personal emails and duplicates, and a paid pass", async () => {
    let r = await post(app, "/api/register", { tierId: "test-open", attendee: person("ada@gmail.com") });
    expect(r.status).toBe(400);
    await post(app, "/api/register", { tierId: "test-open", attendee: person("ada@uni.ca") });
    r = await post(app, "/api/register", { tierId: "test-open", attendee: person("ADA@uni.ca") });
    expect(r.status).toBe(409);
    r = await post(app, "/api/register", { tierId: "pass-montreal", attendee: person("ada@uni.ca") });
    expect(r.status).toBe(400);
  });

  it("nothing is sold before sales open", async () => {
    app = setup(DEC);
    const { tiers } = (await (await app.request("/api/tiers")).json()) as { tiers: { mode: string }[] };
    expect(tiers.every(t => t.mode === "soon")).toBe(true);
    const r = await post(app, "/api/checkout", { tierId: "pass-montreal", quantity: 1 });
    expect(r.status).toBe(400);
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
    const one = { tierId: "vip-toronto", quantity: 1, buyer, attendees: [person("a1@navy.example")] };
    const { orderId } = (await (await post(app, "/api/checkout", one)).json()) as { orderId: string };
    expect(payments.sessions[0].priceId).toBe("price_summit2027-vip-early-bird-toronto");
    expect(await store.inventory("pass-toronto")).toEqual({ sold: 0, held: 0 });
    await webhook(app, "checkout.session.completed", { id: "cs_" + orderId, payment_status: "paid", metadata: { orderId } });
    expect((await post(app, "/api/checkout", { ...one, tierId: "pass-toronto" })).status).toBe(409);
    expect((await post(app, "/api/checkout", { ...one, tierId: "vip-montreal" })).status).toBe(200);
  });

  it("charges the price of the day, against the same seats", async () => {
    const buy = async (n: number) => (await post(app, "/api/checkout", { tierId: "pass-toronto", quantity: 1, buyer, attendees: [person(`p${n}@navy.example`)] })).status;
    expect(await buy(1)).toBe(200);
    clock = new Date("2027-04-01T15:00:00Z");
    expect(await buy(2)).toBe(200);
    clock = new Date("2027-06-01T15:00:00Z");
    expect(await buy(3)).toBe(200);
    expect(payments.sessions.map(x => x.priceId)).toEqual(["early-bird", "standard", "final"].map(n => `price_summit2027-professional-${n}-toronto`));
    expect((await store.inventory("pass-toronto")).held).toBe(3);
  });

  it("keeps tickets of the former early bird tier working as Explorer passes", async () => {
    await store.createTickets([{ tierId: "early-toronto", city: "toronto", status: "approved", source: "checkout", orderId: null, buyerEmail: null,
      attendee: person("a1@navy.example"), detailsComplete: true, manageToken: "m".repeat(22), checkinCode: "ABCDEFGHJKLM", amountPaid: 69500, currency: "cad" }], 100);
    expect(await (await app.request(`/api/ticket/${"m".repeat(22)}`)).json()).toMatchObject({ tier: "Explorer pass, Toronto", editable: true });
    expect((await post(app, "/api/checkout", { tierId: "vip-toronto", quantity: 1, buyer, attendees: [person("a1@navy.example")] })).status).toBe(409);
  });

  describe("student deposit", () => {
    async function students() {
      payments.paid = { ...payments.paid, amountSubtotal: 9800, amountDiscount: 0, amountTax: 1274, amountTotal: 11074, promotionCode: null };
      const r = await post(app, "/api/checkout", { tierId: "test-deposit", quantity: 2, buyer, proof: "Uni, CS, 2028", attendees: [person("s1@uni.ca"), person("s2@uni.ca")] });
      const { orderId } = (await r.json()) as { orderId: string };
      await webhook(app, "checkout.session.completed", { id: "cs_" + orderId, payment_status: "paid", metadata: { orderId } });
      for (const t of await store.ticketsForOrder(orderId)) await post(app, `/api/admin/tickets/${t.id}/approve`, {}, "Bearer staff");
      return store.ticketsForOrder(orderId);
    }
    const scan = async (code: string) => (await (await post(app, "/api/admin/checkin", { code, city: "toronto" }, "Bearer staff")).json()) as { result: string; deposit: string | null };

    it("is refunded once, at check-in, and the ticket stays valid", async () => {
      const [a, b] = await students();
      expect(await scan(a.checkinCode)).toMatchObject({ result: "ok", deposit: "refunded" });
      expect(await scan(a.checkinCode)).toMatchObject({ result: "already", deposit: null });
      expect(await scan(b.checkinCode)).toMatchObject({ result: "ok", deposit: "refunded" });
      expect(payments.refunds).toEqual([{ pi: "pi_1", amount: 5537 }, { pi: "pi_1", amount: 5537 }]);
      const before = mailer.sent.length;
      await webhook(app, "charge.refunded", { id: "ch_1", object: "charge", payment_intent: "pi_1", refunded: true, amount: 11074, amount_refunded: 11074 });
      expect((await store.listTickets()).map(t => t.status)).toEqual(["approved", "approved"]);
      expect(mailer.sent).toHaveLength(before); // no cancellation email
      // cancelling later must not refund again
      await post(app, `/api/admin/tickets/${a.id}/cancel`, { refund: true }, "Bearer staff");
      expect(payments.refunds).toHaveLength(2);
    });

    it("lets the student in when the refund fails, and says so", async () => {
      const [a] = await students();
      payments.refund = async () => { throw new Error("Stripe is down"); };
      expect(await scan(a.checkinCode)).toMatchObject({ result: "ok", deposit: "failed" });
      expect((await store.getTicket(a.id))?.amountPaid).toBe(5537);
    });
  });

  describe("reduced prices", () => {
    const startup = { tierId: "test-reduced", quantity: 2, buyer, proof: "rocket.example, 2024, 6 people", attendees: [person(buyer.email), person("b@rocket.example")] };
    async function bought() {
      payments.paid = { ...payments.paid, amountSubtotal: 79000, amountDiscount: 0, amountTax: 10270, amountTotal: 89270, promotionCode: null };
      const { orderId } = (await (await post(app, "/api/checkout", startup)).json()) as { orderId: string };
      await webhook(app, "checkout.session.completed", { id: "cs_" + orderId, payment_status: "paid", metadata: { orderId } });
      return store.ticketsForOrder(orderId);
    }

    it("need an answer that shows the buyer qualifies, before payment", async () => {
      expect((await post(app, "/api/checkout", { ...startup, proof: " " })).status).toBe(400);
      expect(payments.sessions).toHaveLength(0);
    });

    it("wait for staff, who see the answer; the ticket follows approval", async () => {
      const [a, b] = await bought();
      expect([a.status, b.status, a.proof]).toEqual(["pending_review", "pending_review", startup.proof]);
      expect(mailer.sent[0].text).toContain("we refund their pass in full");
      expect(mailer.sent.some(m => m.subject.startsWith("Your ticket"))).toBe(false);
      expect((await (await post(app, "/api/admin/checkin", { code: a.checkinCode, city: "toronto" }, "Bearer staff")).json())).toMatchObject({ result: "not_valid" });
      await post(app, `/api/admin/tickets/${a.id}/approve`, {}, "Bearer staff");
      expect(mailer.sent.at(-1)!.subject).toContain("Your ticket");
    });

    it("are refunded in full when staff reject, even if they do not ask for it", async () => {
      const [, b] = await bought();
      const r = await post(app, `/api/admin/tickets/${b.id}/cancel`, { reason: "Founded in 2015", refund: false }, "Bearer staff");
      expect(r.status).toBe(200);
      expect(payments.refunds).toEqual([{ pi: "pi_1", amount: b.amountPaid }]);
      expect((await store.getTicket(b.id))?.status).toBe("rejected");
      expect((await store.inventory("test-reduced")).sold).toBe(1);
      const mail = mailer.sent.at(-1)!;
      expect(mail.subject).toContain("Registration not confirmed");
      expect(mail.text).toMatch(/Founded in 2015[\s\S]*A refund of/);
      expect(mail.cc).toEqual([buyer.email]); // who paid
    });
  });

  describe("group discount", () => {
    const people = (n: number) => Array.from({ length: n }, (_, i) => person(`p${i}@navy.example`));
    const buy = (n: number, more = {}) => post(app, "/api/checkout", { tierId: "pass-toronto", quantity: n, buyer, attendees: people(n), ...more });
    const unit = () => payments.sessions.at(-1)!.lines.map(l => [l.quantity, l.amount]);

    it("is 15% from 3 passes, 20% from 5 and 25% from 10", async () => {
      expect([1, 2, 3, 4, 5, 9, 10, 20].map(groupPercent)).toEqual([0, 0, 15, 15, 20, 20, 25, 25]);
      await buy(2);
      expect(unit()).toEqual([[2, undefined]]);
      const { orderId } = (await (await buy(3)).json()) as { orderId: string };
      expect(unit()).toEqual([[3, 212415]]);
      expect((await store.getOrder(orderId))?.offer).toEqual({ name: "Group discount, 15% off", saved: 112455 });
      await buy(10);
      expect(unit()).toEqual([[10, 187425]]);
      expect((await buy(21)).status).toBe(400);
    });

    it("is used instead of a promo code that saves less, and the other way round", async () => {
      payments.promos = { TEN: { percentOff: 10 }, HALF: { percentOff: 50 } };
      expect((await buy(3, { code: "TEN" })).status).toBe(400);
      expect((await buy(3, { code: "HALF" })).status).toBe(200);
      expect(unit()).toEqual([[3, undefined]]);
      expect(payments.sessions.at(-1)!.promo).toBe("promo_HALF");
    });
  });

  describe("promo codes", () => {
    const quote = async (code: string, more: Record<string, unknown> = {}) => {
      const r = await post(app, "/api/promo", { code, tierId: "pass-toronto", quantity: 1, emails: ["a@navy.example"], ...more });
      return [r.status, await r.json()] as [number, { error?: string; saved?: number; code?: string }];
    };

    it("shows what a code saves, and refuses an unknown one", async () => {
      payments.promos = { SAVE: { percentOff: 10 }, FIXED: { amountOff: 5000 } };
      expect(await quote("save")).toEqual([200, { code: "SAVE", saved: 24990 }]);
      expect(await quote("FIXED")).toEqual([200, { code: "FIXED", saved: 5000 }]);
      expect((await quote("NOPE"))[0]).toBe(400);
    });

    it("works only between its dates, for its passes and in its city", async () => {
      payments.promos = { WINDOW: { percentOff: 10, metadata: { from: "2027-02-01", until: "2027-02-03", passes: "explorer, pioneer", city: "toronto" } } };
      expect((await quote("WINDOW"))[0]).toBe(200);
      expect((await quote("WINDOW", { tierId: "discovery-toronto" }))[0]).toBe(400);
      expect((await quote("WINDOW", { tierId: "vip-montreal" }))[0]).toBe(400);
      clock = new Date("2027-02-01T04:59:00Z");
      expect((await quote("WINDOW"))[1].error).toContain("starts on 1 February");
      clock = new Date("2027-02-04T04:59:00Z");
      expect((await quote("WINDOW"))[0]).toBe(200);
      clock = new Date("2027-02-04T05:00:00Z");
      expect((await quote("WINDOW"))[1].error).toContain("expired");
    });

    it("checks university emails, one pass per order, and the uses in each city", async () => {
      payments.promos = { STUDY: { percentOff: 50, metadata: { passes: "discovery", emails: "canadian-university", max_per_city: "2", one_pass: "yes" } } };
      const buy = (email: string, city = "toronto") => post(app, "/api/checkout", { tierId: "discovery-" + city, quantity: 1, buyer, attendees: [person(email)], code: "study" });
      expect((await buy("a@company.ca")).status).toBe(400);
      expect((await quote("STUDY", { tierId: "discovery-toronto", quantity: 2, emails: ["a@mcgill.ca", "b@mcgill.ca"] }))[0]).toBe(400);
      const { orderId } = (await (await buy("a@mail.mcgill.ca")).json()) as { orderId: string };
      expect(await store.getOrder(orderId)).toMatchObject({ promotionCode: "STUDY", offer: null });
      expect((await buy("b@utoronto.ca")).status).toBe(200);
      expect((await buy("c@utoronto.ca")).status).toBe(400);
      expect((await buy("c@utoronto.ca", "montreal")).status).toBe(200);
      await webhook(app, "checkout.session.expired", { id: "cs_" + orderId, metadata: { orderId } });
      expect((await buy("c@utoronto.ca")).status).toBe(200); // an unpaid order gives its use back
    });

    it("can be for people who have a pass for the other city", async () => {
      payments.promos = { NEXT: { percentOff: 15, metadata: { city: "montreal", ticket_for: "toronto" } } };
      const at = { tierId: "pass-montreal", emails: ["kj@navy.example"] };
      expect((await quote("NEXT", at))[0]).toBe(400);
      await post(app, "/api/admin/tickets", { city: "toronto", badgeKind: "attendee", attendee: { name: "K", email: "kj@navy.example" } }, "Bearer staff");
      expect((await quote("NEXT", at))[0]).toBe(200);
      expect((await quote("NEXT", { ...at, emails: [] }))[0]).toBe(400);
    });

    it("a single-use code is for one pass", async () => {
      payments.promos = { "VIP-X": { percentOff: 100, singleUse: true } };
      expect((await quote("vip-x"))[0]).toBe(200);
      expect((await quote("vip-x", { quantity: 2 }))[0]).toBe(400);
    });

    it("a mistake in its conditions blocks the code and is reported", async () => {
      payments.promos = { TYPO: { percentOff: 90, metadata: { untill: "2027-01-01" } } };
      expect((await quote("TYPO"))[0]).toBe(502);
      expect(logs[0]).toMatchObject({ severity: "ERROR", message: expect.stringContaining("untill") });
      expect(() => promoRules({ metadata: { until: "3 Feb" } } as never)).toThrow();
    });

    it("knows Canadian university addresses", () => {
      for (const e of ["a@mcgill.ca", "a@mail.utoronto.ca", "A@UQAM.CA"]) expect(isCanadianUniversityEmail(e), e).toBe(true);
      for (const e of ["a@company.ca", "a@mit.edu", "a@notmcgill.ca", "a@mcgill.ca.evil.com"]) expect(isCanadianUniversityEmail(e), e).toBe(false);
    });
  });

  it("investors apply: staff approve them before the ticket is sent", async () => {
    const form = { tierId: "test-free", attendee: person("vc@fund.example", { linkedin: "https://www.linkedin.com/in/vc", notes: "Space" }) };
    expect((await post(app, "/api/register", form)).status).toBe(400); // no answer about the fund
    const r = await post(app, "/api/register", { ...form, proof: "Orbit Fund, orbit.example, deep tech" });
    expect(await r.json()).toMatchObject({ status: "pending_review" });
    expect(mailer.sent.at(-1)!.subject).toContain("Application received");
    // staff see everything the applicant sent
    const seen = (await (await app.request("/api/admin/tickets", { headers: { Authorization: "Bearer staff" } })).json()) as { tickets: unknown[] };
    expect(seen.tickets).toMatchObject([{ status: "pending_review", proof: "Orbit Fund, orbit.example, deep tech", attendee: form.attendee }]);
  });

  it("online students get no QR code and no badge", async () => {
    await post(app, "/api/register", { tierId: "test-online", proof: "Uni, CS, 2028", attendee: person("s@uni.ca", { days: ["conference-online"] }) });
    const [t] = await store.listTickets();
    expect(mailer.sent.at(-1)!.text).not.toContain("QR code");
    expect((await post(app, `/api/admin/tickets/${t.id}/approve`, {}, "Bearer staff")).status).toBe(200);
    const mail = mailer.sent.at(-1)!;
    expect(mail.text).toContain("Online (link sent before the event)");
    expect(mail.text + mail.html).not.toMatch(/QR code|cid:qr/);
    expect(mail.inline).toEqual([]);
    const r = await app.request("/api/admin/badges?city=toronto", { headers: { Authorization: "Bearer staff" } });
    expect(((await r.json()) as { badges: unknown[] }).badges).toHaveLength(0);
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
    await store.createPendingOrder({ id: "x", tierId: "pass-toronto", quantity: 299, status: "pending", buyer, attendees: [], currency: "cad", createdAt: "", updatedAt: "" }, () => 300);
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
    const unique = (list: string[]) => expect(new Set(list).size).toBe(list.length);
    unique(onSale.flatMap(t => [t.id, ...(t.formerIds ?? [])]));
    unique(onSale.flatMap(t => (t.prices ?? []).map(p => p.lookupKey)));
    for (const t of onSale) {
      expect(t.capacity).toBeGreaterThan(0);
      expect(!!t.prices?.length, `${t.id}: paid tiers have prices, free ones none`).toBe(t.kind === "paid");
      const prices = t.prices ?? [];
      for (const p of prices) expect(Number.isInteger(p.price) && p.price >= 50, `${t.id}: price is in cents`).toBe(true);
      // each price ends after the one before; only the last one has no end
      expect(prices.map(p => !!p.until)).toEqual(prices.map((_, i) => i < prices.length - 1));
      const ends = prices.flatMap(p => p.until ?? []);
      expect(ends).toEqual([...ends].sort());
      if (prices.length > 1) expect(prices.every(p => p.name), `${t.id}: prices are named`).toBe(true);
    }
    for (const city of new Set(onSale.map(t => t.city))) {
      expect(onSale.filter(t => t.city === city && t.staffTickets), `${city}: one tier for staff tickets`).toHaveLength(1);
    }
  });

  it("has the passes, prices and seats of the specs of 21 December 2026", () => {
    const passes = (city: string) => Object.fromEntries(onSale.filter(t => t.city === city).map(t => [t.pass, [...t.prices!.map(p => p.price / 100), t.capacity]]));
    expect(passes("toronto")).toEqual({ discovery: [295, 345, 395, 150], explorer: [795, 1095, 1295, 250], pioneer: [1795, 2195, 2495, 100] });
    expect(passes("montreal")).toEqual({ discovery: [195, 225, 245, 45], explorer: [495, 695, 795, 75], pioneer: [1195, 1345, 1495, 30] });
    expect(onSale.every(t => (t.days as string[]).includes("hackathon"))).toBe(true);
  });

  it("changes price at midnight Toronto time", () => {
    const vip = getTier("vip-toronto")!, montreal = getTier("pass-montreal")!;
    const name = (t: typeof vip, at: string) => currentPrice(t, new Date(at))!.name;
    expect(name(vip, "2027-04-01T03:59:00Z")).toBe("Early bird"); // summer time by then
    expect(name(vip, "2027-04-01T04:00:00Z")).toBe("Standard");
    expect(name(vip, "2027-06-01T03:59:00Z")).toBe("Standard");
    expect(name(vip, "2027-06-01T04:00:00Z")).toBe("Final");
    expect(name(montreal, "2027-06-30T12:00:00Z")).toBe("Standard");
    expect(name(montreal, "2027-07-01T12:00:00Z")).toBe("Final");
    expect(saleMode({ ...vip, salesEnd: undefined }, new Date("2027-06-21T12:00:00Z"))).toBe("closed"); // the event has started
  });

  it("says what a pass costs now and later", () => {
    const vip = getTier("vip-toronto")!;
    expect(displayPrice(vip, FEB)).toBe("CA$1,795 + tax");
    expect(priceNote(vip, FEB)).toBe("Early bird until 31 March, then CA$2,195 until 31 May, then CA$2,495");
    expect(priceNote(vip, new Date("2027-06-05T12:00:00Z"))).toBe("");
    expect(displayPrice({ ...vip, prices: [{ price: 249950, lookupKey: "x" }] })).toBe("CA$2,499.50 + tax");
    expect(displayPrice(getTier("test-free")!)).toBe("Free");
    expect(priceNote(getTier("test-reduced")!, FEB)).toBe("");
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
    await store.createPendingOrder({ id: "full", tierId: "pass-toronto", quantity: 300, status: "pending", buyer: { name: "", email: "", organization: "" }, attendees: [], currency: "cad", createdAt: "", updatedAt: "" }, () => 300);
    const r = await post(app, "/api/admin/tickets", { city: "toronto", badgeKind: "staff", sendEmail: true, attendee: { name: "Sam Staff", email: "sam@archangx.com" } }, "Bearer staff");
    expect(r.status).toBe(201);
    expect(mailer.sent.at(-1)!.subject).toContain("Your ticket");
    await post(app, "/api/admin/tickets", { city: "montreal", badgeKind: "press", lang: "fr", sendEmail: true, attendee: { name: "Zoé Roy", email: "zoe@media.ca" } }, "Bearer staff");
    expect(mailer.sent.at(-1)!.subject).toContain("Votre billet");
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

describe("alerts and logs", () => {
  const conf = (environment: string) => loadConfig({ ...ENV, REVIEW_EMAIL: "contact@archangx.com", ENVIRONMENT: environment, SLACK_TICKETS_WEBHOOK: "https://slack/tickets", SLACK_ERRORS_WEBHOOK: "https://slack/errors" });
  const buyer = { name: "Grace <!channel>", email: "grace@navy.example", organization: "Navy", phone: "+1 416 555 0100" };
  async function buy(app: ReturnType<typeof createApp>, tierId: string) {
    const r = await post(app, "/api/checkout", { tierId, quantity: 1, buyer, proof: "navy.example", attendees: [person(buyer.email)] });
    const { orderId } = (await r.json()) as { orderId: string };
    await webhook(app, "checkout.session.completed", { id: "cs_" + orderId, payment_status: "paid", metadata: { orderId } });
  }
  const toTeam = () => mailer.sent.filter(m => m.to[0] === "contact@archangx.com");

  it("an application reaches the team by email and Slack", async () => {
    const app = setup(FEB, conf("staging"));
    await post(app, "/api/register", { tierId: "test-free", proof: "Orbit Fund", attendee: person("vc@fund.example") });
    expect(toTeam()).toHaveLength(1);
    expect(toTeam()[0].subject).toBe("[staging] New application: test-free, Ada Lovelace");
    expect(toTeam()[0].text).toMatch(/Orbit Fund[\s\S]*admin\.html#applications/);
    expect(slack).toHaveLength(1);
    expect(slack[0]).toMatchObject({ url: "https://slack/tickets", text: expect.stringMatching(/^\[staging\] :memo: \*New application\*: test-free/) });
    expect(slack[0].text).not.toContain("vc@fund.example"); // contact details stay out of Slack
  });

  it("what staff decide reaches the tickets channel; cancelling a confirmed ticket does not", async () => {
    const app = setup(FEB, conf("production"));
    for (const n of [1, 2]) await post(app, "/api/register", { tierId: "test-free", proof: "Orbit Fund", attendee: person(`vc${n}@fund.example`) });
    await buy(app, "test-reduced");
    const [a, b, paid] = (await store.listTickets()).sort((x, y) => x.number.localeCompare(y.number));
    slack = [];
    await post(app, `/api/admin/tickets/${a.id}/approve`, {}, "Bearer staff");
    await post(app, `/api/admin/tickets/${b.id}/cancel`, { reason: "Not an investor" }, "Bearer staff");
    await post(app, `/api/admin/tickets/${paid.id}/cancel`, { reason: "Not public sector" }, "Bearer staff");
    await post(app, `/api/admin/tickets/${a.id}/cancel`, { reason: "Asked to cancel" }, "Bearer staff");
    expect(slack.map(m => m.url)).toEqual(Array(3).fill("https://slack/tickets"));
    expect(slack[0].text).toBe(`:white_check_mark: *Approved* by ops: test-free\nAda Lovelace, Analytical Engines Ltd · ${a.number}`);
    expect(slack[1].text).toBe(`:no_entry: *Rejected* by ops: test-free\nAda Lovelace, Analytical Engines Ltd · ${b.number}`);
    expect(slack[2].text).toMatch(/Rejected\* by ops: test-reduced[^\n]*\n.* refunded$/);
  });

  it("a purchase reaches Slack once; only a reduced price is emailed for review", async () => {
    let app = setup(FEB, conf("production"));
    await buy(app, "pass-toronto");
    expect(slack.map(m => m.text)).toEqual([expect.stringContaining(":ticket: *New purchase*: 1 × Explorer pass, Toronto, CA$5,082.94 with tax")]);
    expect(slack[0].text).toContain("Grace &lt;!channel&gt;"); // nobody can ping the channel through a form
    expect(toTeam()).toHaveLength(0);
    app = setup(FEB, conf("production"));
    await buy(app, "test-reduced");
    expect(toTeam().map(m => m.subject)).toEqual(["Reduced price to check: test-reduced, Ada Lovelace"]);
  });

  it("an unexpected error is logged for Error Reporting and told to Slack once an hour, without the ticket link", async () => {
    const app = setup(FEB, conf("production"));
    store.getTicketByManageToken = async () => { throw new Error("Firestore is down"); };
    for (let i = 0; i < 3; i++) expect((await app.request("/api/ticket/secret-token-123456789")).status).toBe(500);
    expect(logs).toHaveLength(3);
    expect(logs[0]).toMatchObject({ serviceContext: { service: "tickets-api", version: "dev" }, severity: "ERROR", message: "GET /api/ticket/:token failed: Firestore is down", stack_trace: expect.stringContaining("Error: Firestore is down"),
      "@type": expect.stringContaining("ReportedErrorEvent"), route: "/api/ticket/:token" });
    expect(JSON.stringify(logs) + JSON.stringify(slack)).not.toContain("secret-token");
    expect(slack.map(m => m.url)).toEqual(["https://slack/errors"]);
  });

  it("a failed checkout is logged with its cause; a visitor's mistake is not", async () => {
    const app = setup(FEB, conf("production"));
    payments.createCheckout = async () => { throw new Error("Stripe is down"); };
    const order = { tierId: "pass-toronto", quantity: 1, buyer, attendees: [person(buyer.email)] };
    expect((await post(app, "/api/checkout", order)).status).toBe(502);
    expect(logs).toMatchObject([{ severity: "ERROR", message: expect.stringContaining("Stripe is down") }]);
    expect((await post(app, "/api/checkout", { ...order, quantity: 0 })).status).toBe(400);
    expect(logs).toHaveLength(1);
  });

  it("errors in visitors' browsers are logged, without what follows # or ?", async () => {
    const app = setup(FEB, conf("production"));
    const r = await post(app, "/api/client-error", { message: "x is undefined", page: "/ticket.html#secret", stack: "TypeError: x\n at f (https://www.archangx.com/ticket.html#secret:1:2)" });
    expect(r.status).toBe(204);
    expect(logs).toMatchObject([{ severity: "ERROR", source: "website", message: "Website error on /ticket.html: x is undefined" }]);
    expect(JSON.stringify(logs)).not.toContain("secret");
    for (let i = 0; i < 15; i++) await post(app, "/api/client-error", { message: "again" + i });
    expect(logs).toHaveLength(10); // a minute's limit per visitor
  });

  it("a sale goes through when Slack is down", async () => {
    const lines: string[] = [];
    const alerts = new Alerts(conf("production"), l => lines.push(l), (async () => { throw new Error("no network"); }) as typeof fetch);
    await alerts.tickets("hello");
    expect(lines.join()).toContain("Slack message not sent: no network");
  });
});

describe("French emails", () => {
  const nb = "\u00a0", ENGLISH = /\b(Hello|Your|Ticket|Thank|Order|Pass|Name|Days|Questions\? Reply|Privacy|Summit|Explorer|Discovery|June|July|badge|please)\b/;
  const buy = async (app: ReturnType<typeof createApp>, lang?: string, tierId = "pass-toronto") => {
    const r = await post(app, "/api/checkout", { tierId, quantity: 1, buyer: { name: "Ada Lovelace", email: "ada@co.ca", organization: "Co", phone: "+1 514 555 0123" },
      attendees: [person("guest@co.ca", { name: "Émile Roy", days: [] })], proof: "x", lang });
    const { orderId } = (await r.json()) as { orderId: string };
    await webhook(app, "checkout.session.completed", { id: "cs_" + orderId, payment_status: "paid", metadata: { orderId } });
    return (await store.ticketsForOrder(orderId))[0]!;
  };

  it("follow the language the buyer used, up to the calendar file and the reminders", async () => {
    const app = setup(FEB), t = await buy(app, "fr");
    expect(t.lang).toBe("fr");
    const [order, ticket] = mailer.sent;
    expect(order!.subject).toBe(`Commande confirmée${nb}: Sommet Metatron 2027 (1 laissez-passer)`);
    expect(order!.text).toContain(`Laissez-passer${nb}: 1 × Explorateur, Toronto`);
    expect(order!.text).toContain(`Total payé${nb}: 5${nb}082,94${nb}$`);
    expect(ticket!.subject).toBe(`Votre billet${nb}: Sommet Metatron 2027, Toronto (${t.number})`);
    expect(ticket!.text).toContain("21 et 22 juin 2027");
    expect(ticket!.text).toContain(`https://www.archangx.com/fr/ticket.html#${t.manageToken}`);
    expect(ticket!.html).toContain('<html lang="fr-CA">');
    const cal = ticket!.attachments![0]!.data.toString("utf8").replace(/\r\n /g, "");
    expect(cal).toContain("SUMMARY:Sommet Metatron 2027\\, Toronto");
    expect(cal).toContain("/fr/ticket.html#");

    const run = async (at: string) => { clock = new Date(at); await post(app, "/api/tasks/reminders", {}, "Bearer scheduler"); return mailer.sent.at(-1)!; };
    expect((await run("2027-06-02T12:00:00Z")).subject).toContain(`au plus tard le 7 juin 2027`);
    expect((await run("2027-06-16T12:00:00Z")).subject).toContain(`Rappel${nb}: Sommet Metatron 2027, Toronto, 21 et 22 juin 2027`);
    await post(app, `/api/admin/tickets/${t.id}/cancel`, { reason: "", refund: true }, "Bearer staff");
    expect(mailer.sent.at(-1)!.subject).toContain(`Billet annulé${nb}:`);
    for (const m of mailer.sent) expect([m.subject, m.text.replace(/https?:\S+/g, "")].join("\n")).not.toMatch(ENGLISH);
  });

  it("are used for reduced prices waiting for review, and for applications", async () => {
    let app = setup(FEB);
    await buy(app, "fr", "test-reduced");
    expect(mailer.sent.at(-1)!.subject).toContain("veuillez ajouter vos renseignements");
    app = setup(FEB);
    await post(app, "/api/register", { tierId: "test-free", attendee: person("a@co.ca"), proof: "x", lang: "fr" });
    expect(mailer.sent.at(-1)!.subject).toBe(`Demande reçue${nb}: Sommet Metatron 2027, Toronto`);
  });

  it("are not sent to anyone else", async () => {
    const app = setup(FEB), t = await buy(app, "de");
    expect(t).not.toHaveProperty("lang");
    expect(mailer.sent.map(m => m.subject)).toEqual(["Order confirmed: Metatron Summit 2027 (1 pass)", `Your ticket: Metatron Summit 2027, Toronto (${t.number})`]);
  });
});

describe("messages from the website", () => {
  const message = { topic: "Press", name: "Zoé Roy", email: "zoe@gmail.com", org: "Le Média", message: "Hello <b>there</b>\nSecond line", lang: "fr" };

  it("emails the team, and a reply goes to the visitor", async () => {
    const r = await post(setup(DEC), "/api/contact", message);
    expect([r.status, await r.json()]).toEqual([200, { ok: true }]);
    expect(mailer.sent).toHaveLength(1);
    const m = mailer.sent[0];
    expect(m).toMatchObject({ to: ["contact@archangx.com"], replyTo: "zoe@gmail.com", subject: "[Press] Zoé Roy, Le Média" });
    expect(m.text).toContain("Email: zoe@gmail.com");
    expect(m.text).toContain("Hello <b>there</b>\nSecond line");
    expect(m.html).toContain("&lt;b&gt;there");
    expect(JSON.stringify(logs)).not.toContain("zoe"); // no personal details in the log
  });

  it("also addresses the mailbox that sends, or Gmail keeps the message out of its inbox", async () => {
    const env = { ...ENV, MAIL_USER: "ops@archangx.com", REVIEW_EMAIL: "contact@archangx.com" };
    const app = setup(FEB, loadConfig(env)), both = ["contact@archangx.com", "ops@archangx.com"];
    await post(app, "/api/contact", message);
    expect(mailer.sent.map(m => m.to)).toEqual([both]);
    await post(app, "/api/register", { tierId: "test-free", proof: "Orbit Fund", attendee: person("vc@fund.example") });
    expect(mailer.sent.slice(1).map(m => m.to)).toEqual([["vc@fund.example"], both]); // the applicant's own email is unchanged
    await post(setup(FEB, loadConfig({ ...env, MAIL_USER: "contact@archangx.com" })), "/api/contact", message);
    expect(mailer.sent[0].to).toEqual(["contact@archangx.com"]); // never twice
  });

  it("refuses a missing name, email or message; a sponsor may leave the notes empty", async () => {
    for (const bad of [{ name: " " }, { email: "" }, { email: "zoe@media" }, { email: "a,b@media.ca" }, { message: "" }]) {
      expect((await post(setup(DEC), "/api/contact", { ...message, ...bad })).status).toBe(400);
      expect(mailer.sent).toHaveLength(0);
    }
    expect((await post(setup(DEC), "/api/contact", { ...message, message: "", package: "Gold", city: "Toronto" })).status).toBe(200);
    expect(mailer.sent[0].text).toContain("Package: Gold");
  });

  it("keeps line breaks out of the email's headers", async () => {
    await post(setup(DEC), "/api/contact", { ...message, name: "Zoe\r\nBcc: x@evil.example", org: "" });
    expect(buildMime({ ...mailer.sent[0], from: "a@archangx.com" }).split("\r\n\r\n")[0]).not.toMatch(/^Bcc:/m);
  });

  it("drops bots, and stops a flood from one visitor or from many", async () => {
    let app = setup(DEC);
    expect((await post(app, "/api/contact", { ...message, _honey: "x" })).status).toBe(200);
    expect(mailer.sent).toHaveLength(0);
    for (let i = 0; i < 4; i++) expect((await post(app, "/api/contact", message)).status).toBe(200);
    expect((await post(app, "/api/contact", message)).status).toBe(429);
    app = setup(DEC);
    const from = (ip: string) => app.request("/api/contact", { method: "POST", headers: { "Content-Type": "application/json", "x-forwarded-for": ip }, body: JSON.stringify(message) });
    for (let i = 0; i < 60; i++) expect((await from(`10.0.0.${i}`)).status).toBe(200);
    expect((await from("10.0.1.1")).status).toBe(429);
    expect(mailer.sent).toHaveLength(60);
  });

  it("tells the visitor and the team when the email fails", async () => {
    const app = setup(DEC);
    mailer.send = async () => { throw new Error("Gmail send 500"); };
    const r = await post(app, "/api/contact", message);
    expect([r.status, await r.json()]).toEqual([502, { error: "Your message could not be sent. Please email contact@archangx.com instead." }]);
    expect(logs.some(l => l.severity === "ERROR")).toBe(true);
  });
});
