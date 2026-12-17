// Local demo only: stands in for Stripe when STORE=memory and no STRIPE_SECRET_KEY is set. "Checkout" is a page
// served by the API itself (/api/dev/checkout/:orderId) with a Pay button and a promo code box (PARTNER10 = 10% off).
import type Stripe from "stripe";
import type { Config } from "./config.js";
import type { Line, Payments } from "./payments.js";
import { tiers } from "./tiers.js";
import type { Order, PaidInfo } from "./types.js";

const prices = tiers.flatMap(t => (t.prices ?? []).map(p => ({ ...p, product: "prod_dev_" + t.id })));
const TAX: Record<string, number> = { toronto: 0.13, montreal: 0.14975 };

export function devPayments(config: Config): Payments & { quote(orderId: string, promo: string): PaidInfo | null } {
  const orders = new Map<string, { lines: Line[]; offer: boolean; promo: string }>();
  const quote = (orderId: string, promo = ""): PaidInfo | null => {
    const o = orders.get(orderId);
    if (!o) return null;
    const rate = !o.offer && promo.toUpperCase() === "PARTNER10" ? 0.1 : 0;
    let subtotal = 0, discount = 0, tax = 0;
    const byProduct: Record<string, number> = {};
    for (const l of o.lines) {
      const full = (l.amount ?? l.price.amount) * l.quantity, off = Math.round(full * rate), t = Math.round((full - off) * (TAX[l.city] ?? 0));
      subtotal += full; discount += off; tax += t;
      byProduct[l.price.product] = (byProduct[l.price.product] ?? 0) + full - off + t;
    }
    return { paymentIntentId: "pi_dev_" + orderId, receiptUrl: null, amountSubtotal: subtotal, amountDiscount: discount, amountTax: tax, amountTotal: subtotal - discount + tax,
      promotionCode: discount ? promo.toUpperCase() : null, byProduct };
  };
  return {
    stripe: null as unknown as Stripe,
    quote,
    async prices(keys) { return new Map(prices.filter(p => keys.includes(p.lookupKey)).map(p => [p.lookupKey, { id: "price_dev_" + p.lookupKey, product: p.product, amount: p.price, currency: "cad" }])); },
    async createCheckout(order: Order, lines: Line[]) {
      orders.set(order.id, { lines, offer: !!order.offer, promo: "" });
      return { id: "cs_dev_" + order.id, url: `${config.dev.apiUrl}/api/dev/checkout/${order.id}` };
    },
    async paidInfo(sessionId) {
      const id = sessionId.replace(/^cs_dev_/, "");
      return quote(id, orders.get(id)?.promo)!;
    },
    async refund() { return "re_dev"; },
    verifyWebhook() { throw new Error("no webhooks in the local demo"); },
    // remembers the promo code typed on the fake checkout page
    setPromo(orderId: string, promo: string) { const o = orders.get(orderId); if (o) o.promo = promo; },
  } as Payments & { quote(orderId: string, promo: string): PaidInfo | null; setPromo(orderId: string, promo: string): void };
}
