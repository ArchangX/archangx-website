// The few Stripe calls the API makes, behind an interface so tests can use a fake.
import Stripe from "stripe";
import type { Config } from "./config.js";
import { cities, event, type Tier } from "./tiers.js";
import type { Order, PaidInfo } from "./types.js";

/** How long a buyer has to pay. Stripe refuses less than 30 minutes from when it receives the request, so leave a margin. */
export const CHECKOUT_MINUTES = 35;

export interface Payments {
  /** Current unit price in cents for each lookup key (missing keys are left out). */
  prices(lookupKeys: string[]): Promise<Map<string, { id: string; amount: number; currency: string }>>;
  createCheckout(order: Order, tier: Tier, priceId: string): Promise<{ id: string; url: string }>;
  /** What was paid: amounts, promo code and receipt link, read back from Stripe. */
  paidInfo(sessionId: string): Promise<PaidInfo>;
  refund(paymentIntentId: string, amount: number, reason: string): Promise<string>;
  /** Verifies the Stripe-Signature header and returns the event. Throws if invalid. */
  verifyWebhook(rawBody: string, signature: string): Stripe.Event;
  stripe: Stripe;
}

export function stripePayments(config: Config): Payments {
  const stripe = new Stripe(config.stripeSecretKey);
  let cache: { at: number; keys: Set<string>; map: Map<string, { id: string; amount: number; currency: string }> } | null = null;

  return {
    stripe,

    async prices(keys) {
      const fresh = cache && Date.now() - cache.at < 5 * 60_000 ? cache : null;
      if (fresh && keys.every(k => fresh.keys.has(k))) return fresh.map;
      // Ask for the known keys too: a checkout asks for one pass, and must not hide the others from the next buyer
      keys = [...new Set([...keys, ...(cache?.keys ?? [])])];
      const map = new Map<string, { id: string; amount: number; currency: string }>();
      for (let i = 0; i < keys.length; i += 10) { // Stripe takes at most 10 lookup keys a request
        const res = await stripe.prices.list({ lookup_keys: keys.slice(i, i + 10), active: true, limit: 100 });
        for (const p of res.data) if (p.lookup_key && p.unit_amount != null) {
          map.set(p.lookup_key, { id: p.id, amount: p.unit_amount, currency: p.currency });
        }
      }
      cache = { at: Date.now(), keys: new Set(keys), map };
      return map;
    },

    async createCheckout(order, tier, priceId) {
      const city = cities[tier.city];
      // Admission to an event is taxed where the event is held (Ontario HST; Quebec GST + QST), not where the buyer
      // lives, so fixed Tax Rates per city are the default. Stripe Tax computes tax from the buyer's address instead:
      // use STRIPE_AUTOMATIC_TAX only if the accountant confirms that suits these sales.
      const taxRates = config.stripeAutomaticTax ? undefined : config.stripeTaxRates[tier.city];
      const session = await stripe.checkout.sessions.create({
        mode: "payment",
        // tags these sessions in the Stripe Dashboard, to compare them with the Phase 0 Payment Links
        integration_identifier: "archangx_tickets_qkzrmtwp",
        line_items: [{ price: priceId, quantity: order.quantity, ...(taxRates?.length ? { tax_rates: taxRates } : {}) }],
        allow_promotion_codes: true,
        automatic_tax: { enabled: config.stripeAutomaticTax },
        // a receipt is all buyers need (no invoices): Stripe emails it to this address when "Successful payments"
        // customer emails are on in the Dashboard
        customer_email: order.buyer.email,
        billing_address_collection: "auto",
        payment_intent_data: {
          description: `${event.name}, ${city.name} ${city.dates}: ${order.quantity} × ${tier.name}`,
          receipt_email: order.buyer.email,
          metadata: { orderId: order.id, tierId: tier.id },
        },
        metadata: { orderId: order.id, tierId: tier.id },
        client_reference_id: order.id,
        expires_at: Math.floor(Date.now() / 1000) + CHECKOUT_MINUTES * 60,
        success_url: `${config.siteUrl}/summit-2027.html?order=${encodeURIComponent(order.id)}#register`,
        cancel_url: `${config.siteUrl}/summit-2027.html?checkout=cancelled#register`,
      });
      if (!session.url) throw new Error("Stripe returned no checkout URL");
      return { id: session.id, url: session.url };
    },

    async paidInfo(sessionId) {
      const s = await stripe.checkout.sessions.retrieve(sessionId, { expand: ["discounts.promotion_code", "payment_intent.latest_charge"] });
      const promo = s.discounts?.map(d => d.promotion_code).find(p => p && typeof p !== "string") as Stripe.PromotionCode | undefined;
      const pi = s.payment_intent && typeof s.payment_intent !== "string" ? s.payment_intent : null;
      const charge = pi?.latest_charge && typeof pi.latest_charge !== "string" ? pi.latest_charge : null;
      return {
        paymentIntentId: pi?.id ?? (typeof s.payment_intent === "string" ? s.payment_intent : null),
        receiptUrl: charge?.receipt_url ?? null,
        amountSubtotal: s.amount_subtotal ?? 0,
        amountDiscount: s.total_details?.amount_discount ?? 0,
        amountTax: s.total_details?.amount_tax ?? 0,
        amountTotal: s.amount_total ?? 0,
        promotionCode: promo?.code ?? null,
      };
    },

    async refund(paymentIntentId, amount, reason) {
      const r = await stripe.refunds.create({ payment_intent: paymentIntentId, amount, metadata: { reason: reason.slice(0, 450) } });
      return r.id;
    },

    verifyWebhook(rawBody, signature) {
      return stripe.webhooks.constructEvent(rawBody, signature, config.stripeWebhookSecret);
    },
  };
}
