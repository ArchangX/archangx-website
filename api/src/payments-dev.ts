// Local demo only: stands in for Stripe when STORE=memory and no STRIPE_SECRET_KEY is set. "Checkout" is a page
// served by the API itself (/api/dev/checkout/:orderId) with a Pay button and a promo code box (PARTNER10 = 10% off).
import type Stripe from "stripe";
import type { Config } from "./config.js";
import type { Payments } from "./payments.js";
import type { Tier } from "./tiers.js";
import type { Order, PaidInfo } from "./types.js";

export const DEV_PRICE = 249900;
const TAX: Record<string, number> = { toronto: 0.13, montreal: 0.14975, online: 0 };

export function devPayments(config: Config): Payments & { quote(orderId: string, promo: string): PaidInfo | null } {
  const orders = new Map<string, { quantity: number; city: string; promo: string }>();
  const quote = (orderId: string, promo = ""): PaidInfo | null => {
    const o = orders.get(orderId);
    if (!o) return null;
    const subtotal = DEV_PRICE * o.quantity;
    const discount = promo.toUpperCase() === "PARTNER10" ? Math.round(subtotal * 0.1) : 0;
    const tax = Math.round((subtotal - discount) * (TAX[o.city] ?? 0));
    return { paymentIntentId: "pi_dev_" + orderId, invoiceId: null, invoiceNumber: "DEV-" + orderId.slice(-6).toUpperCase(),
      invoiceUrl: null, amountSubtotal: subtotal, amountDiscount: discount, amountTax: tax, amountTotal: subtotal - discount + tax,
      promotionCode: discount ? promo.toUpperCase() : null };
  };
  return {
    stripe: null as unknown as Stripe,
    quote,
    async prices(keys) { return new Map(keys.map(k => [k, { id: "price_dev_" + k, amount: DEV_PRICE, currency: "cad" }])); },
    async createCheckout(order: Order, tier: Tier) {
      orders.set(order.id, { quantity: order.quantity, city: tier.city, promo: "" });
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
