// The ticketing rules: selling, registering, issuing and cancelling tickets, and the emails that go with them.
// HTTP lives in app.ts; storage in store*.ts; Stripe in payments.ts.
import { randomUUID } from "node:crypto";
import type Stripe from "stripe";
import { slackText, type Alerts } from "./alerts.js";
import type { Config } from "./config.js";
import type { Mailer } from "./email/mailer.js";
import * as T from "./email/templates.js";
import { nth, type Lang } from "./french.js";
import { CHECKOUT_MINUTES, type Line, type Payments } from "./payments.js";
import { coversTier, isCanadianUniversityEmail, promoRules, promoSaving, type Promo } from "./promos.js";
import type { SheetLog } from "./sheets.js";
import { checkinCode, now, token, type Store } from "./store.js";
import { ics, qrPng, qrSvg } from "./ticket-media.js";
import { cities, currentPrice, dayText, days as dayNames, emailProblem, endOfDay, event, eventStarted, getTier, groupPercent, isEmail, lessPercent, passName, saleMode, staffTier, startOfDay, tierIds, tiers, tierView, type Tier } from "./tiers.js";
import { ACTIVE, BADGE_KINDS, itemsOf, type Attendee, type BadgeKind, type NewTicket, type Order, type Ticket } from "./types.js";

export class HttpError extends Error {
  constructor(public status: 400 | 401 | 403 | 404 | 409 | 410 | 429 | 502, message: string, cause?: unknown) { super(message, { cause }); }
}

export interface Deps { config: Config; alerts: Alerts; store: Store; payments: Payments; mailer: Mailer; sheet: SheetLog; clock?: () => Date }

const EVENING = ["No", "Yes", "Yes, with family"];
const PHONE = /^[0-9 +.()/-]{7,25}$/;
const LINKEDIN = /^https?:\/\/([a-z]{2,3}\.)?linkedin\.com\//i;
const DAY_MS = 86_400_000;

/** Attendees complete their badge details by this date: `badgeDeadlineDays` before their city's event. */
export function badgeDeadline(city: string): Date {
  const c = cities[city as keyof typeof cities];
  return new Date(new Date(c.start).getTime() - (event.badgeDeadlineDays ?? 14) * DAY_MS);
}
const longDate = (d: Date, lang: Lang = "en") => d.toLocaleDateString(lang === "fr" ? "fr-CA" : "en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: event.timezone })
  .replace(/^1 /, lang === "fr" ? `${nth(1)} ` : "1 ");
/** What to store on an order or a ticket: nothing for English. */
const langOf = (v: unknown): { lang?: "fr" } => (v === "fr" ? { lang: "fr" } : {});

/** The large first line of a badge. */
export const badgeFirstLine = (a: Attendee) => (a.badgeName || a.name.split(/\s+/)[0] || "").trim();

function str(v: unknown, max: number): string {
  return typeof v === "string" ? v.trim().slice(0, max) : "";
}

/** Reads and checks attendee fields. `full` = everything the free registration form asks for. */
export function readAttendee(raw: unknown, tier: Tier, full: boolean): Attendee {
  const r = (raw ?? {}) as Record<string, unknown>;
  const a: Attendee = {
    name: str(r.name, 120), email: str(r.email, 254).toLowerCase(), organization: str(r.organization, 160),
    role: str(r.role, 120),
  };
  if (!a.name) throw new HttpError(400, "Please enter the attendee's full name.");
  const problem = emailProblem(tier, a.email);
  if (problem) throw new HttpError(400, problem);
  if (!a.organization) throw new HttpError(400, "Please enter the organization.");
  if (!a.role) throw new HttpError(400, "Please enter the job title or role.");
  Object.assign(a, readDetails(r, tier, full));
  return a;
}

/** The details an attendee can add or change later from their ticket page. */
export function readDetails(r: Record<string, unknown>, tier: Tier, required: boolean): Partial<Attendee> {
  const out: Partial<Attendee> = {};
  const phone = str(r.phone, 25), linkedin = str(r.linkedin, 200), notes = str(r.notes, 1000);
  if (phone && !PHONE.test(phone)) throw new HttpError(400, "Phone number: digits, spaces and + ( ) - . / only.");
  if (required && !phone) throw new HttpError(400, "Please enter a phone number.");
  if (linkedin && !LINKEDIN.test(linkedin)) throw new HttpError(400, "Please enter a LinkedIn link (https://www.linkedin.com/in/…) or leave it empty.");
  const d = Array.isArray(r.days) ? r.days.filter((x): x is string => typeof x === "string") : [];
  const chosen = d.filter(x => (tier.days as string[]).includes(x));
  if (required && !chosen.length) throw new HttpError(400, "Please choose at least one day.");
  const badgeName = str(r.badgeName, 30);
  const evening = str(r.evening, 40);
  if (evening && !EVENING.includes(evening)) throw new HttpError(400, "Please choose an evening option.");
  if ("phone" in r) out.phone = phone;
  if ("linkedin" in r) out.linkedin = linkedin;
  if ("notes" in r) out.notes = notes;
  if ("badgeName" in r) out.badgeName = badgeName;
  if ("days" in r) out.days = chosen;
  if ("evening" in r) out.evening = evening || "No";
  return out;
}

/** The answer that shows someone qualifies for the pass; null when the pass asks for none. */
function readProof(body: Record<string, unknown>, tier: Tier): string | null {
  if (!tier.proof) return null;
  const proof = str(body.proof, 600);
  if (!proof) throw new HttpError(400, "Please tell us how you qualify for this pass.");
  return proof;
}

export class TicketService {
  constructor(private d: Deps) {}
  get payments() { return this.d.payments; }
  private get now() { return this.d.clock?.() ?? new Date(); }

  // ---- public: tiers, checkout, registration -------------------------------------------------------------

  async listTiers() {
    const keys = tiers.flatMap(t => currentPrice(t, this.now)?.lookupKey ?? []);
    const prices = await this.d.payments.prices(keys).catch(async e => {
      await this.d.alerts.error("Prices could not be read from Stripe", e);
      return new Map();
    });
    return Promise.all(tiers.map(async t => {
      const inv = await this.d.store.inventory(t.id);
      const price = prices.get(currentPrice(t, this.now)?.lookupKey ?? "");
      return tierView(t, this.now, price ? { amount: price.amount, currency: price.currency } : null, Math.max(0, t.capacity - inv.sold - inv.held));
    }));
  }

  async checkout(body: unknown): Promise<{ url: string; orderId: string }> {
    const b = (body ?? {}) as Record<string, unknown>;
    const tier = getTier(str(b.tierId, 60));
    if (!tier) throw new HttpError(404, "Unknown pass.");
    const mode = saleMode(tier, this.now);
    if (mode === "closed") throw new HttpError(410, "Sales for this pass have closed.");
    if (mode === "soon") throw new HttpError(400, "This pass is not on sale yet.");
    if (mode === "free") throw new HttpError(400, "This pass is free right now: please use the registration form.");
    const quantity = Number(b.quantity);
    const max = tier.maxPerOrder ?? 1;
    if (!Number.isInteger(quantity) || quantity < 1 || quantity > max) throw new HttpError(400, `Choose between 1 and ${max} passes.`);
    const buyerRaw = (b.buyer ?? {}) as Record<string, unknown>;
    const buyer = { name: str(buyerRaw.name, 120), email: str(buyerRaw.email, 254).toLowerCase(), organization: str(buyerRaw.organization, 160),
      phone: str(buyerRaw.phone, 25) };
    if (!buyer.name) throw new HttpError(400, "Please enter your name.");
    const bp = emailProblem({ ...tier, emailDomains: undefined }, buyer.email);
    if (bp) throw new HttpError(400, bp);
    if (!buyer.organization) throw new HttpError(400, "Please enter your organization.");
    if (!PHONE.test(buyer.phone)) throw new HttpError(400, "Please enter a phone number: digits, spaces and + ( ) - . / only.");
    const list = Array.isArray(b.attendees) ? b.attendees : [];
    if (list.length !== quantity) throw new HttpError(400, "Please name one attendee for each pass.");
    const attendees = list.map(a => readAttendee(a, tier, false));
    const emails = new Set(attendees.map(a => a.email));
    if (emails.size !== attendees.length) throw new HttpError(400, "Each attendee needs their own email address.");
    for (const a of attendees) {
      if (await this.hasTicket(tier.city, a.email)) throw new HttpError(409, `${a.email} already has a pass for ${cities[tier.city].name}.`);
    }
    const proof = readProof(b, tier);

    const key = currentPrice(tier, this.now)!.lookupKey;
    const price = (await this.d.payments.prices([key])).get(key);
    if (!price) throw new HttpError(502, "This pass is not available for sale yet. Please contact us.");

    // a group discount or a promo code, whichever saves more: they do not add up
    const code = str(b.code, 100), percent = groupPercent(quantity);
    const promo = code ? (await this.checkPromo(code, tier, quantity, [...emails], price)).promo : null;
    const line: Line = { price, city: tier.city, quantity };
    if (!promo && percent) line.amount = lessPercent(price.amount, percent);
    const saved = line.amount === undefined ? 0 : (price.amount - line.amount) * quantity;

    const ts = now();
    const order: Order = {
      id: "ord_" + randomUUID().replace(/-/g, "").slice(0, 20), tierId: tier.id, quantity, status: "pending", buyer, attendees,
      items: [{ tierId: tier.id, quantity, product: price.product }], proof, promotionCode: promo?.code ?? null,
      offer: saved ? { name: `Group discount, ${percent}% off`, saved } : null,
      ...langOf(b.lang),
      currency: price.currency, createdAt: ts, updatedAt: ts, expiresAt: new Date(Date.now() + CHECKOUT_MINUTES * 60_000).toISOString(),
    };
    if ((await this.d.store.createPendingOrder(order, id => getTier(id)!.capacity)) === "sold_out") {
      throw new HttpError(409, "Sorry, there are not enough passes left.");
    }
    try {
      const session = await this.d.payments.createCheckout(order, [line], promo);
      await this.d.store.updateOrder(order.id, { stripeSessionId: session.id });
      return { url: session.url, orderId: order.id };
    } catch (e) {
      await this.d.store.closeOrder(order.id, "failed");
      // Stripe refuses a code whose own limits are not met, e.g. a minimum amount, or used up a moment ago
      if (promo && (e as { type?: string }).type === "StripeInvalidRequestError") {
        this.d.alerts.warn(`Stripe refused a promo code: ${(e as Error).message}`);
        throw new HttpError(400, "This promo code can't be used for this order.");
      }
      throw new HttpError(502, "The payment page could not be opened. Please try again in a minute.", e);
    }
  }

  /** What a promo code would take off this order, for the buyer to see before paying. Checked again at checkout. */
  async quotePromo(body: unknown): Promise<{ code: string; saved: number }> {
    const b = (body ?? {}) as Record<string, unknown>;
    const tier = getTier(str(b.tierId, 60)), quantity = Number(b.quantity), code = str(b.code, 100);
    if (!tier || saleMode(tier, this.now) !== "paid") throw new HttpError(400, "This pass is not on sale.");
    if (!Number.isInteger(quantity) || quantity < 1 || quantity > (tier.maxPerOrder ?? 1)) throw new HttpError(400, "Please choose the number of passes first.");
    if (!code) throw new HttpError(400, "Please enter a promo code.");
    const key = currentPrice(tier, this.now)!.lookupKey, price = (await this.d.payments.prices([key])).get(key);
    if (!price) throw new HttpError(502, "This pass is not available for sale yet. Please contact us.");
    const emails = Array.isArray(b.emails) ? b.emails.slice(0, quantity).map(e => str(e, 254).toLowerCase()) : [];
    const { promo, saved } = await this.checkPromo(code, tier, quantity, emails, price);
    return { code: promo.code, saved };
  }

  /** The promo code and what it saves, or an error that tells the buyer why it can't be used. */
  private async checkPromo(code: string, tier: Tier, quantity: number, emails: string[], price: { amount: number; product: string }): Promise<{ promo: Promo; saved: number }> {
    const no = (why: string) => new HttpError(400, why);
    const promo = await this.d.payments.promo(code);
    if (!promo) throw no("We don't know this promo code, or it has already been used.");
    let r;
    try { r = promoRules(promo); } catch (e) { throw new HttpError(502, "This promo code can't be used right now. Please contact us.", e); }
    if (r.from && this.now < startOfDay(r.from)) throw no(`This promo code starts on ${dayText(r.from)}.`);
    if (r.until && this.now >= endOfDay(r.until)) throw no("This promo code has expired.");
    if (!coversTier(r, tier) || (promo.products && !promo.products.includes(price.product))) throw no("This promo code is not for this pass.");
    if ((r.one_pass || promo.singleUse) && quantity > 1) throw no("This promo code is for one pass: please buy the others separately.");
    if (r.emails && !(emails.length && emails.every(isCanadianUniversityEmail))) throw no("This promo code is for attendees with a Canadian university email address.");
    if (r.ticket_for) {
      const city = r.ticket_for as keyof typeof cities;
      const all = emails.length && (await Promise.all(emails.map(e => this.hasTicket(city, e)))).every(Boolean);
      if (!all) throw no(`This promo code is for people who have a ${cities[city].name} pass. Please use the same email address as on that pass.`);
    }
    if (r.max_per_city) {
      const used = (await this.d.store.ordersWithCode(promo.code)).filter(o => ["pending", "paid", "partially_refunded"].includes(o.status) && getTier(o.tierId)?.city === tier.city);
      if (used.length >= Number(r.max_per_city)) throw no(`This promo code has been used up for ${cities[tier.city].name}.`);
    }
    const saved = promoSaving(promo, price.amount * quantity), percent = groupPercent(quantity);
    if (percent && saved <= (price.amount - lessPercent(price.amount, percent)) * quantity) throw no(`Your ${percent}% group discount already saves you as much, and the two don't add up.`);
    return { promo, saved };
  }

  async register(body: unknown): Promise<{ number: string; status: string }> {
    const b = (body ?? {}) as Record<string, unknown>;
    const tier = getTier(str(b.tierId, 60));
    if (!tier) throw new HttpError(404, "Unknown pass.");
    const mode = saleMode(tier, this.now);
    if (mode === "closed") throw new HttpError(410, "Registration for this pass has closed.");
    if (mode === "soon") throw new HttpError(400, "This pass is not on sale yet.");
    if (mode === "paid") throw new HttpError(400, "This pass is paid: please use Buy pass.");
    const attendee = readAttendee(b.attendee, tier, true);
    const proof = readProof(b, tier);
    if (await this.hasTicket(tier.city, attendee.email)) {
      throw new HttpError(409, "You are already registered for this pass. Check your email for the confirmation.");
    }
    const created = await this.d.store.createTickets([this.newTicket(tier, attendee, {
      source: "register", orderId: null, buyerEmail: null, amountPaid: 0, currency: event.currency, detailsComplete: true, proof, ...langOf(b.lang),
    })], tier.capacity);
    if (created === "sold_out") throw new HttpError(409, "Sorry, this pass is full. Please contact us to join the waitlist.");
    const t = created[0];
    await this.d.sheet.log("registered", t);
    if (t.status === "approved") await this.sendTicket(t); else await this.send(t, "received", T.registrationReceived(this.d.config.siteUrl, t));
    const a = t.attendee, review = t.status === "pending_review";
    this.d.alerts.info(review ? "application received" : "registration received", { ticket: t.number, tier: t.tierId });
    await this.d.alerts.tickets(`${review ? ":memo: *New application*" : ":ticket: *New registration*"}: ${slackText(tier.name)}\n` +
      `${slackText(`${a.name}, ${a.role}, ${a.organization}`)}${review ? ` · ${this.adminLink("Review it", "#applications")}` : ""}`);
    if (review) await this.askForReview([t]);
    return { number: t.number, status: t.status };
  }

  /** One pass per person and city, whichever type it is. */
  private async hasTicket(city: string, email: string): Promise<boolean> {
    const ids = tiers.filter(t => t.city === city).flatMap(tierIds);
    return (await Promise.all(ids.map(id => this.d.store.findActiveTicket(id, email)))).some(Boolean);
  }

  private newTicket(tier: Tier, attendee: Attendee, rest: Pick<NewTicket, "source" | "orderId" | "buyerEmail" | "amountPaid" | "currency" | "detailsComplete" | "proof" | "lang">): NewTicket {
    return {
      ...rest, tierId: tier.id, city: tier.city, attendee, status: tier.review ? "pending_review" : "approved",
      manageToken: token(), checkinCode: checkinCode(), approvedAt: tier.review ? null : now(), checkedInAt: null, statusReason: null,
    };
  }

  // ---- Stripe webhooks -------------------------------------------------------------------------------------

  /** Local demo: what the fake Stripe page does when the buyer clicks Pay (the same path as a real webhook). */
  async devPay(orderId: string): Promise<string> {
    return this.handleEvent({ id: "evt_dev_" + token(8), type: "checkout.session.completed",
      data: { object: { id: "cs_dev_" + orderId, payment_status: "paid", metadata: { orderId } } } } as unknown as Stripe.Event);
  }

  /** Checks the Stripe-Signature header; throws if the body was not sent by Stripe. */
  verifyWebhook(raw: string, signature: string): Stripe.Event { return this.d.payments.verifyWebhook(raw, signature); }

  async handleEvent(ev: Stripe.Event): Promise<string> {
    if (await this.d.store.seenEvent(ev.id)) return "duplicate";
    let result = "ignored";
    switch (ev.type) {
      case "checkout.session.completed":
      case "checkout.session.async_payment_succeeded": {
        const s = ev.data.object;
        if (s.payment_status === "paid" || s.payment_status === "no_payment_required") result = await this.paid(s.metadata?.orderId, s.id);
        else result = "awaiting payment";
        break;
      }
      case "checkout.session.async_payment_failed":
      case "checkout.session.expired": {
        const id = ev.data.object.metadata?.orderId;
        result = id && (await this.d.store.closeOrder(id, ev.type === "checkout.session.expired" ? "expired" : "failed")) ? "released" : "nothing to release";
        break;
      }
      case "charge.refunded":
        result = await this.refunded(ev.data.object);
        break;
    }
    await this.d.store.markEvent(ev.id, ev.type);
    return result;
  }

  private async paid(orderId: string | undefined, sessionId: string): Promise<string> {
    if (!orderId) return "not our order";
    const { byProduct, ...info } = await this.d.payments.paidInfo(sessionId);
    const res = await this.d.store.completeOrder(orderId, info, o => itemsOf(o).flatMap((item, _, all) => {
      // each ticket carries an equal share of what was paid for its city, which is what a refund gives back
      const total = all.length === 1 ? info.amountTotal : byProduct[item.product] ?? 0;
      const each = Math.floor(total / item.quantity), extra = total - each * item.quantity;
      return o.attendees.map((a, i) => this.newTicket(getTier(item.tierId)!, a, {
        source: "checkout", orderId: o.id, buyerEmail: o.buyer.email, amountPaid: each + (i === 0 ? extra : 0),
        currency: o.currency, detailsComplete: !!a.days?.length, proof: o.proof ?? null, ...langOf(o.lang),
      }));
    }));
    if (!res) return "unknown order";
    if (res.already) return "already paid";
    const { order, tickets } = res;
    await this.sendOrder(order, tickets);
    for (const t of tickets) {
      await this.d.sheet.log("paid", t, order);
      if (t.status === "approved") await this.sendTicket(t);
      else if (t.attendee.email !== order.buyer.email) await this.send(t, "complete-details", T.completeDetails(this.d.config.siteUrl, t, order.buyer.name));
      else await this.send(t, "received", T.registrationReceived(this.d.config.siteUrl, t));
    }
    const review = tickets.filter(t => t.status === "pending_review");
    this.d.alerts.info("order paid", { orderId: order.id, tier: order.tierId, tickets: tickets.length, amount: order.amountTotal });
    await this.d.alerts.tickets(`:ticket: *New purchase*: ${order.quantity} × ${slackText(passName(order.tierId))}, ${T.money(order.amountTotal ?? 0, order.currency)} with tax` +
      `${order.offer ? ` (${slackText(order.offer.name)})` : order.promotionCode ? ` (code ${slackText(order.promotionCode)})` : ""}\n` +
      `${slackText(`${order.buyer.name}, ${order.buyer.organization}`)}${review.length ? ` · ${this.adminLink("Check the reduced price", "#applications")}` : ""}`);
    if (review.length) await this.askForReview(review);
    return `issued ${tickets.length}`;
  }

  private async refunded(charge: Stripe.Charge): Promise<string> {
    const pi = typeof charge.payment_intent === "string" ? charge.payment_intent : charge.payment_intent?.id;
    if (!pi) return "no payment intent";
    const order = await this.d.store.findOrderByPaymentIntent(pi);
    if (!order) return "not our order";
    const full = charge.refunded && charge.amount_refunded >= charge.amount;
    await this.d.store.updateOrder(order.id, { amountRefunded: charge.amount_refunded, status: full ? "refunded" : "partially_refunded" });
    if (!full) return "partial refund recorded";
    // a full refund from the Stripe Dashboard cancels every ticket still active on the order
    let n = 0;
    for (const t of await this.d.store.ticketsForOrder(order.id)) {
      if (t.checkedInAt && getTier(t.tierId)?.deposit) continue; // the deposit went back at the door; the ticket stays valid
      const done = await this.d.store.setTicketStatus(t.id, ACTIVE, "refunded", { statusReason: "Refunded in full" });
      if (done) {
        n++;
        await this.d.sheet.log("refunded", done, order);
        await this.send(done, "cancelled", T.cancellation(this.d.config.siteUrl, done, "", done.amountPaid, done.currency));
      }
    }
    return `refunded ${n}`;
  }

  /**
   * Phase 0 cutover: a paid Checkout Session from a Stripe Payment Link becomes an order and tickets, and the buyer
   * gets one ticket email per pass (to forward to each attendee, who adds their own details). Safe to run twice.
   */
  async importPaymentLinkSession(s: Stripe.Checkout.Session, tier: Tier, quantity: number, dryRun: boolean): Promise<string> {
    const orderId = "pl_" + s.id;
    if (await this.d.store.getOrder(orderId)) return "already imported";
    const field = (key: string) => s.custom_fields?.find(f => f.key === key)?.text?.value ?? "";
    const email = (s.customer_details?.email ?? "").toLowerCase();
    const name = s.customer_details?.name ?? "";
    const organization = field("organization") || s.customer_details?.business_name || "";
    if (dryRun) return `would import ${quantity} × ${tier.id} for ${email}`;
    const ts = now();
    const order: Order = {
      id: orderId, tierId: tier.id, quantity, status: "paid", buyer: { name, email, organization }, attendees: [],
      currency: s.currency ?? event.currency, createdAt: new Date(s.created * 1000).toISOString(), updatedAt: ts,
      stripeSessionId: s.id, paymentIntentId: typeof s.payment_intent === "string" ? s.payment_intent : s.payment_intent?.id ?? null,
      amountSubtotal: s.amount_subtotal ?? 0, amountDiscount: s.total_details?.amount_discount ?? 0,
      amountTax: s.total_details?.amount_tax ?? 0, amountTotal: s.amount_total ?? 0, promotionCode: null,
    };
    await this.d.store.saveOrder(order);
    const each = Math.floor((s.amount_total ?? 0) / quantity);
    const list = Array.from({ length: quantity }, () => ({
      ...this.newTicket(tier, { name, email, organization, role: field("jobtitle") }, {
        source: "backfill", orderId, buyerEmail: email, amountPaid: each, currency: order.currency, detailsComplete: false,
      }), status: "approved" as const, approvedAt: now(),
    }));
    const created = await this.d.store.createTickets(list, Number.MAX_SAFE_INTEGER);
    if (created === "sold_out") return "sold out";
    for (const t of created) { await this.d.sheet.log("imported", t, order); await this.sendTicket(t); }
    return `imported ${created.length}`;
  }

  // ---- attendee's own ticket page ------------------------------------------------------------------------

  private async byToken(tok: string): Promise<Ticket> {
    const t = tok.length >= 16 ? await this.d.store.getTicketByManageToken(tok) : null;
    if (!t) throw new HttpError(404, "Ticket not found. Please use the link in your email.");
    return t;
  }

  publicView(t: Ticket) {
    const tier = getTier(t.tierId)!;
    const city = cities[t.city as keyof typeof cities];
    return {
      number: t.number, status: t.status, tier: tier.name,
      // the code inside the QR, shown under it so staff can type it if a scan fails
      checkinCode: t.status === "approved" && !tier.online ? t.checkinCode : null, city: city.name, dates: city.dates,
      venue: T.venueOf(t), online: !!tier.online,
      attendee: t.attendee, detailsComplete: t.detailsComplete, checkedIn: !!t.checkedInAt,
      days: tier.days.map(id => ({ id, label: dayNames[id] })),
      canEditEmail: (t.source === "backfill" || t.source === "staff") && !t.detailsComplete,
      editable: ACTIVE.includes(t.status) && !eventStarted(tier.city, this.now),
      badge: { kind: t.badgeKind ?? "attendee", firstLine: badgeFirstLine(t.attendee), deadline: longDate(badgeDeadline(t.city)),
        printed: !!t.badgePrintedAt },
    };
  }

  async getOwnTicket(tok: string) { return this.publicView(await this.byToken(tok)); }

  async updateOwnTicket(tok: string, body: unknown) {
    const t = await this.byToken(tok);
    const tier = getTier(t.tierId)!;
    if (!this.publicView(t).editable) throw new HttpError(409, "This ticket can no longer be changed. Please contact us.");
    const r = (body ?? {}) as Record<string, unknown>;
    const attendee: Attendee = { ...t.attendee, ...readDetails(r, tier, true) };
    const name = str(r.name, 120), org = str(r.organization, 160), role = str(r.role, 120);
    if (name) attendee.name = name;
    if (org) attendee.organization = org;
    if (role) attendee.role = role;
    if (this.publicView(t).canEditEmail && str(r.email, 254)) {
      const email = str(r.email, 254).toLowerCase();
      const p = emailProblem(tier, email);
      if (p) throw new HttpError(400, p);
      attendee.email = email;
    }
    // a change to what is printed puts the badge back on the "to print" list
    const onBadge = (a: Attendee) => [badgeFirstLine(a), a.name, a.organization, a.role].join("|");
    const reprint = t.badgePrintedAt && onBadge(attendee) !== onBadge(t.attendee);
    const updated = (await this.d.store.updateTicket(t.id, { attendee, detailsComplete: true, ...(reprint ? { badgePrintedAt: null } : {}) }))!;
    await this.d.sheet.log("details updated", updated);
    return this.publicView(updated);
  }

  async ownQr(tok: string): Promise<Buffer> {
    const t = await this.byToken(tok);
    if (t.status !== "approved") throw new HttpError(409, "The QR code appears once the ticket is confirmed.");
    return qrPng(t);
  }

  async ownIcs(tok: string): Promise<string> {
    const t = await this.byToken(tok);
    return ics(t, T.manageUrl(this.d.config.siteUrl, t));
  }

  // ---- staff ---------------------------------------------------------------------------------------------

  listTickets() { return this.d.store.listTickets(); }
  listOrders() { return this.d.store.listOrders(); }

  async approve(id: string, by: string) {
    const t = await this.d.store.setTicketStatus(id, ["pending_review"], "approved", { approvedAt: now(), statusReason: `Approved by ${by}` });
    if (!t) throw new HttpError(409, "Only a ticket waiting for review can be approved.");
    await this.d.sheet.log("approved", t);
    await this.sendTicket(t);
    await this.tellReviewed(t, ":white_check_mark: *Approved*", by);
    return t;
  }

  /** Rejects a pending ticket, refunding what was paid, or cancels an approved one, refunding its share of the order if asked. */
  async cancel(id: string, by: string, reason: string, refund: boolean) {
    const before = await this.d.store.getTicket(id);
    if (!before) throw new HttpError(404, "Ticket not found.");
    if (!ACTIVE.includes(before.status)) throw new HttpError(409, "This ticket is not active.");
    const rejected = before.status === "pending_review";
    let refunded: number | null = null;
    if ((refund || rejected) && before.amountPaid > 0 && before.orderId) {
      const order = await this.d.store.getOrder(before.orderId);
      if (!order?.paymentIntentId) throw new HttpError(409, "This ticket's payment cannot be refunded here; refund it in the Stripe Dashboard.");
      await this.d.payments.refund(order.paymentIntentId, before.amountPaid, `Ticket ${before.number}: ${reason || "cancelled"} (${by})`);
      refunded = before.amountPaid;
    }
    const to = rejected ? "rejected" : refunded ? "refunded" : "cancelled";
    const t = await this.d.store.setTicketStatus(id, ACTIVE, to, { statusReason: reason || `${to} by ${by}` });
    if (!t) throw new HttpError(409, "The ticket changed meanwhile; reload and try again.");
    await this.d.sheet.log(to, t);
    await this.send(t, "cancelled", T.cancellation(this.d.config.siteUrl, t, reason, refunded, t.currency));
    if (rejected) await this.tellReviewed(t, ":no_entry: *Rejected*", by, refunded);
    return t;
  }

  async resend(id: string) {
    const t = await this.d.store.getTicket(id);
    if (!t) throw new HttpError(404, "Ticket not found.");
    if (t.status === "approved") await this.sendTicket(t);
    else if (t.status === "pending_review") await this.send(t, "received", T.registrationReceived(this.d.config.siteUrl, t));
    else throw new HttpError(409, "Only active tickets can be resent.");
    return (await this.d.store.getTicket(id))!;
  }

  async checkIn(raw: string, city?: string) {
    const code = raw.trim().toUpperCase().replace(new RegExp(`^${event.code}:`), "");
    const found = code ? await this.d.store.getTicketByCheckinCode(code) : null;
    // a ticket for another city is shown but not checked in
    const { ticket, result } = found && city && found.city !== city
      ? { ticket: found, result: "wrong_city" as const }
      : await this.d.store.checkIn(code, now());
    return {
      result, deposit: ticket && result === "ok" ? await this.returnDeposit(ticket) : null,
      ticket: ticket ? { number: ticket.number, name: ticket.attendee.name, organization: ticket.attendee.organization,
        tier: getTier(ticket.tierId)?.name, city: ticket.city, status: ticket.status, checkedInAt: ticket.checkedInAt,
        days: ticket.attendee.days ?? [], notes: ticket.attendee.notes ?? "" } : null,
      badge: ticket && ticket.status === "approved" ? await this.badgeView(ticket) : null,
    };
  }

  /** Refunds a deposit at check-in. The attendee is let in either way; a failed refund is shown to staff. */
  private async returnDeposit(t: Ticket): Promise<"refunded" | "failed" | null> {
    if (!getTier(t.tierId)?.deposit || !t.amountPaid || !t.orderId) return null;
    try {
      const order = await this.d.store.getOrder(t.orderId);
      if (!order?.paymentIntentId) throw new Error("no payment to refund");
      await this.d.payments.refund(order.paymentIntentId, t.amountPaid, `Ticket ${t.number}: deposit returned at check-in`);
    } catch (e) {
      await this.d.alerts.error("A student deposit was not refunded", e, { ticket: t.number });
      return "failed";
    }
    // nothing is left to refund if the ticket is cancelled later
    await this.d.store.updateTicket(t.id, { amountPaid: 0, statusReason: "Deposit returned at check-in" });
    return "refunded";
  }

  /**
   * A ticket staff create without payment: speakers, staff, sponsors, press, volunteers, or a guest. It is confirmed at
   * once, takes a seat but is never refused for capacity, and is emailed only if asked.
   */
  async createStaffTicket(body: unknown, by: string) {
    const b = (body ?? {}) as Record<string, unknown>;
    const city = str(b.city, 20);
    const tier = staffTier(city);
    if (!tier) throw new HttpError(400, "Choose the city.");
    const kind = str(b.badgeKind, 20) as BadgeKind;
    if (!BADGE_KINDS.includes(kind)) throw new HttpError(400, "Choose the badge type.");
    const r = (b.attendee ?? {}) as Record<string, unknown>;
    const attendee: Attendee = { name: str(r.name, 120), email: str(r.email, 254).toLowerCase(), organization: str(r.organization, 160),
      role: str(r.role, 120), badgeName: str(r.badgeName, 30), days: [...tier.days] };
    if (!attendee.name) throw new HttpError(400, "Please enter the full name.");
    if (!isEmail(attendee.email)) throw new HttpError(400, "Please enter a valid email address."); // personal addresses allowed here
    if (await this.hasTicket(tier.city, attendee.email)) throw new HttpError(409, `${attendee.email} already has a ticket for ${cities[tier.city].name}.`);
    const created = await this.d.store.createTickets([{
      ...this.newTicket(tier, attendee, { source: "staff", orderId: null, buyerEmail: null, amountPaid: 0, currency: event.currency,
        detailsComplete: !!(attendee.organization && attendee.role), ...langOf(b.lang) }),
      status: "approved", approvedAt: now(), badgeKind: kind, badgePrintedAt: null, createdBy: by,
    }], Number.MAX_SAFE_INTEGER);
    if (created === "sold_out") throw new HttpError(409, "Could not create the ticket.");
    const t = created[0];
    await this.d.sheet.log(`created by ${by}`, t);
    if (b.sendEmail === true) await this.sendTicket(t);
    return (await this.d.store.getTicket(t.id))!;
  }

  /** Changes the badge band of any ticket (e.g. a paying attendee who is also a speaker). */
  async setBadgeKind(id: string, kind: string) {
    if (!BADGE_KINDS.includes(kind as BadgeKind)) throw new HttpError(400, "Unknown badge type.");
    const t = await this.d.store.getTicket(id);
    if (!t) throw new HttpError(404, "Ticket not found.");
    const reprint = t.badgePrintedAt && (t.badgeKind ?? "attendee") !== kind;
    return (await this.d.store.updateTicket(id, { badgeKind: kind as BadgeKind, ...(reprint ? { badgePrintedAt: null } : {}) }))!;
  }

  private async badgeView(t: Ticket) {
    const city = cities[t.city as keyof typeof cities];
    return {
      id: t.id, number: t.number, city: t.city, cityName: city.name, dates: city.dates, kind: t.badgeKind ?? "attendee",
      firstLine: badgeFirstLine(t.attendee), name: t.attendee.name, organization: t.attendee.organization, role: t.attendee.role,
      qr: await qrSvg(t), printedAt: t.badgePrintedAt ?? null, detailsComplete: t.detailsComplete,
    };
  }

  /** Badges to print: confirmed tickets of one city (or the given ids), sorted by name; `unprinted` = not printed since the last change. */
  async badges(q: { city?: string; ids?: string[]; unprinted?: boolean }) {
    let list = (await this.d.store.listTickets()).filter(t => t.status === "approved" && !getTier(t.tierId)?.online);
    if (q.ids?.length) list = list.filter(t => q.ids!.includes(t.id));
    else {
      if (q.city) list = list.filter(t => t.city === q.city);
      if (q.unprinted) list = list.filter(t => !t.badgePrintedAt);
    }
    list.sort((a, b) => a.attendee.name.localeCompare(b.attendee.name, "en", { sensitivity: "base" }));
    return Promise.all(list.map(t => this.badgeView(t)));
  }

  async markBadgesPrinted(ids: string[]) {
    const at = now();
    let n = 0;
    for (const id of ids.slice(0, 2000)) if (await this.d.store.updateTicket(id, { badgePrintedAt: at })) n++;
    return { marked: n };
  }

  async summary() {
    const [tickets, orders] = await Promise.all([this.d.store.listTickets(), this.d.store.listOrders()]);
    const byTier = await Promise.all(tiers.map(async t => {
      const inv = await this.d.store.inventory(t.id);
      const mine = tickets.filter(x => tierIds(t).includes(x.tierId));
      const count = (s: string) => mine.filter(x => x.status === s).length;
      return { id: t.id, name: t.name, capacity: t.capacity, sold: inv.sold, held: inv.held,
        pending: count("pending_review"), approved: count("approved"), checkedIn: mine.filter(x => x.checkedInAt).length,
        revenue: mine.filter(x => ACTIVE.includes(x.status)).reduce((s, x) => s + x.amountPaid, 0) };
    }));
    const paid = orders.filter(o => o.status === "paid" || o.status === "partially_refunded" || o.status === "refunded");
    const promo = new Map<string, { orders: number; discount: number }>(), offer: typeof promo = new Map();
    const add = (to: typeof promo, key: string, discount: number) => {
      const p = to.get(key) ?? { orders: 0, discount: 0 };
      to.set(key, { orders: p.orders + 1, discount: p.discount + discount });
    };
    for (const o of paid) {
      if (o.promotionCode) add(promo, o.promotionCode, o.amountDiscount ?? 0);
      if (o.offer) add(offer, o.offer.name, o.offer.saved);
    }
    return {
      byTier,
      totals: {
        tickets: tickets.length, active: tickets.filter(t => ACTIVE.includes(t.status)).length,
        gross: paid.reduce((s, o) => s + (o.amountTotal ?? 0), 0), refunded: paid.reduce((s, o) => s + (o.amountRefunded ?? 0), 0),
        tax: paid.reduce((s, o) => s + (o.amountTax ?? 0), 0), currency: event.currency,
      },
      promoCodes: [...promo].map(([code, v]) => ({ code, ...v })),
      offers: [...offer].map(([name, v]) => ({ name, ...v })),
    };
  }

  async csv(): Promise<string> {
    const tickets = await this.d.store.listTickets();
    const head = ["number", "status", "tier", "city", "name", "email", "organization", "role", "phone", "linkedin", "days",
      "evening", "notes", "amount_paid", "currency", "order", "buyer_email", "source", "created", "approved", "checked_in",
      "badge_kind", "badge_name", "badge_printed", "eligibility"];
    const cell = (v: unknown) => {
      let s = String(v ?? "");
      if (/^[=+\-@\t\r]/.test(s)) s = "'" + s; // keeps spreadsheets from running a cell as a formula
      return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
    };
    const rows = tickets.map(t => [t.number, t.status, t.tierId, t.city, t.attendee.name, t.attendee.email, t.attendee.organization,
      t.attendee.role, t.attendee.phone, t.attendee.linkedin, (t.attendee.days ?? []).join("; "), t.attendee.evening, t.attendee.notes,
      (t.amountPaid / 100).toFixed(2), t.currency, t.orderId, t.buyerEmail, t.source, t.createdAt, t.approvedAt, t.checkedInAt,
      t.badgeKind ?? "attendee", badgeFirstLine(t.attendee), t.badgePrintedAt, t.proof]);
    return [head, ...rows].map(r => r.map(cell).join(",")).join("\r\n") + "\r\n";
  }

  /**
   * Called daily by Cloud Scheduler: reminders 7 days and 1 day before each city's event, and to attendees with
   * incomplete details, 7 days and 2 days before the badge deadline.
   */
  async reminders() {
    const at = this.now.getTime();
    let sent = 0;
    for (const t of await this.d.store.listTickets()) {
      if (t.status !== "approved") continue;
      if (!t.detailsComplete) {
        const deadline = badgeDeadline(t.city);
        const toDeadline = (deadline.getTime() - at) / DAY_MS;
        const dk = toDeadline > 0 && toDeadline <= 2 ? "details-2" : toDeadline > 2 && toDeadline <= 7 ? "details-7" : null;
        if (dk && !t.emails.some(e => e.type === dk && e.ok)) {
          await this.send(t, dk, T.detailsReminder(this.d.config.siteUrl, t, longDate(deadline, t.lang)));
          sent++;
        }
      }
      const start = new Date(cities[t.city as keyof typeof cities].start).getTime();
      const daysLeft = (start - at) / DAY_MS;
      const kind = daysLeft > 0 && daysLeft <= 1.5 ? "reminder-1" : daysLeft > 1.5 && daysLeft <= 7 ? "reminder-7" : null;
      if (!kind || t.emails.some(e => e.type === kind && e.ok)) continue;
      await this.sendTicket(t, kind);
      sent++;
    }
    return { sent };
  }

  // ---- messages from the website ---------------------------------------------------------------------------

  /** Emails a message to the team; "Reply" answers the visitor. Nothing is stored, so a failure must reach the visitor. */
  async contact(body: unknown, allowed: () => boolean = () => true): Promise<void> {
    const b = (body ?? {}) as Record<string, unknown>;
    const m: T.ContactMessage = { topic: str(b.topic, 100), name: str(b.name, 120), email: str(b.email, 254), org: str(b.org, 160),
      package: str(b.package, 100), city: str(b.city, 60), message: str(b.message, 5000), french: b.lang === "fr" };
    if (!m.name) throw new HttpError(400, "Please enter your name.");
    // no lists of addresses: this one goes into Reply-To
    if (!isEmail(m.email) || /[,;:<>()"\\]/.test(m.email)) throw new HttpError(400, "Please enter a valid email address.");
    if (!m.message && !m.package) throw new HttpError(400, "Please enter a message.");
    if (!allowed()) throw new HttpError(429, "Your message could not be sent. Please email contact@archangx.com instead.");
    const r = T.contactMessage(m);
    try {
      await this.d.mailer.send({ to: this.team(event.contactEmail), replyTo: m.email, subject: r.subject, text: r.text, html: r.html });
    } catch (e) {
      throw new HttpError(502, "Your message could not be sent. Please email contact@archangx.com instead.", e);
    }
    this.d.alerts.info("contact message sent");
  }

  // ---- email ---------------------------------------------------------------------------------------------

  private async send(t: Ticket, type: string, r: T.Rendered, extra: Partial<Parameters<Mailer["send"]>[0]> = {}) {
    const to = [t.attendee.email];
    const cc = t.buyerEmail && t.buyerEmail !== t.attendee.email && (type.startsWith("ticket") || type === "cancelled") ? [t.buyerEmail] : undefined;
    try {
      await this.d.mailer.send({ to, cc, subject: r.subject, text: r.text, html: r.html, ...extra });
      await this.d.store.addEmailLog(t.id, { type, at: now(), ok: true });
    } catch (e) {
      // the ticket stays valid; staff can resend from the admin page
      await this.d.alerts.error("An email to an attendee failed", e, { ticket: t.number, email: type });
      await this.d.store.addEmailLog(t.id, { type, at: now(), ok: false, error: (e as Error).message.slice(0, 300) });
    }
  }

  private async sendTicket(t: Ticket, kind: "ticket" | "reminder-1" | "reminder-7" = "ticket") {
    const r = T.ticketEmail(this.d.config.siteUrl, t, kind === "ticket" ? "ticket" : "reminder");
    await this.send(t, kind === "ticket" ? "ticket" : kind, r, {
      inline: getTier(t.tierId)?.online ? [] : [{ cid: "qr", filename: `${t.number}.png`, contentType: "image/png", data: await qrPng(t) }],
      attachments: [{ filename: `${event.code}-${t.city}.ics`, contentType: "text/calendar; charset=UTF-8; method=PUBLISH",
        data: Buffer.from(ics(t, T.manageUrl(this.d.config.siteUrl, t)), "utf8") }],
    });
  }

  private async sendOrder(order: Order, tickets: Ticket[]) {
    const r = T.orderConfirmation(this.d.config.siteUrl, order, tickets);
    try {
      await this.d.mailer.send({ to: [order.buyer.email], subject: r.subject, text: r.text, html: r.html });
    } catch (e) {
      await this.d.alerts.error("An order confirmation email failed", e, { orderId: order.id });
    }
  }

  private adminLink = (label: string, hash = "") => `<${this.d.config.siteUrl}/admin.html${hash}|${label}>`;

  /** Tells the tickets channel what staff decided about an application or a reduced price. */
  private async tellReviewed(t: Ticket, what: string, by: string, refunded: number | null = null) {
    this.d.alerts.info(t.status === "approved" ? "ticket approved" : "ticket rejected", { ticket: t.number, tier: t.tierId });
    await this.d.alerts.tickets(`${what} by ${slackText(by.split("@")[0])}: ${slackText(passName(t.tierId))}\n` +
      `${slackText(`${t.attendee.name}, ${t.attendee.organization}`)} · ${t.number}${refunded ? ` · ${T.money(refunded, t.currency)} refunded` : ""}`);
  }

  /**
   * Who gets an email to the team. contact@ is a group, and Gmail keeps what a member sends to their own group out of that
   * member's inbox: the person whose mailbox sends our emails (MAIL_USER) must be addressed directly too.
   */
  private team(address: string): string[] {
    const { mailUser, mailFrom } = this.d.config;
    return mailUser === mailFrom || mailUser === address ? [address] : [address, mailUser];
  }

  /** Emails the team that tickets wait for a review: one email per application or order. */
  private async askForReview(tickets: Ticket[]) {
    if (!this.d.config.reviewEmail) return;
    const r = T.reviewRequest(this.d.config.siteUrl, tickets);
    const test = this.d.config.environment === "production" ? "" : `[${this.d.config.environment}] `;
    try {
      await this.d.mailer.send({ to: this.team(this.d.config.reviewEmail), subject: test + r.subject, text: r.text, html: r.html });
    } catch (e) {
      await this.d.alerts.error("The team was not emailed about an application", e, { ticket: tickets[0].number });
    }
  }
}
