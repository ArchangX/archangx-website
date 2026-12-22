import { afterEach, expect, it, vi } from "vitest";
import { loadConfig } from "../src/config.js";
import { stripePayments } from "../src/payments.js";
import type { Promo } from "../src/promos.js";
import type { Order } from "../src/types.js";

afterEach(() => vi.useRealTimers());

it("a checkout for one pass does not hide the prices of the others", async () => {
  vi.useFakeTimers();
  const payments = stripePayments(loadConfig({ STRIPE_SECRET_KEY: "sk_test_fake" }));
  const list = vi.spyOn(payments.stripe.prices, "list").mockImplementation(((q: { lookup_keys: string[] }) =>
    Promise.resolve({ data: q.lookup_keys.map(k => ({ id: "price_" + k, lookup_key: k, product: "prod_" + k, unit_amount: 100, currency: "cad" })) })) as never);

  expect((await payments.prices(["a"])).has("a")).toBe(true);
  const both = await payments.prices(["b"]); // another pass, within the five minutes
  expect([both.has("a"), both.has("b")]).toEqual([true, true]);
  expect(list).toHaveBeenCalledTimes(2);

  await payments.prices(["a", "b"]);
  expect(list).toHaveBeenCalledTimes(2); // both known: no further call to Stripe

  vi.advanceTimersByTime(6 * 60_000);
  expect((await payments.prices(["a"])).has("b")).toBe(true); // refreshed, still with every pass
  expect(list).toHaveBeenCalledTimes(3);
});

it("asks Stripe for at most 10 lookup keys at a time", async () => {
  const payments = stripePayments(loadConfig({ STRIPE_SECRET_KEY: "sk_test_fake" }));
  const list = vi.spyOn(payments.stripe.prices, "list").mockImplementation(((q: { lookup_keys: string[] }) =>
    Promise.resolve({ data: q.lookup_keys.map(k => ({ id: "price_" + k, lookup_key: k, product: "prod_" + k, unit_amount: 100, currency: "cad" })) })) as never);
  expect((await payments.prices(Array.from({ length: 14 }, (_, i) => "k" + i))).size).toBe(14);
  expect(list.mock.calls.map(c => (c[0] as { lookup_keys: string[] }).lookup_keys.length)).toEqual([10, 4]);
});

it("charges the city's own tax, the group price or the promo code, and never takes a code on Stripe's page", async () => {
  const payments = stripePayments(loadConfig({ STRIPE_SECRET_KEY: "sk_test_fake", STRIPE_TAX_RATES: '{"toronto":["hst"],"montreal":["gst","qst"]}' }));
  const create = vi.spyOn(payments.stripe.checkout.sessions, "create").mockResolvedValue({ id: "cs_1", url: "https://checkout.stripe.com/x" } as never);
  const order = { id: "o", tierId: "pass-toronto", quantity: 3, buyer: { email: "a@co.ca" }, offer: { name: "Group", saved: 1 } } as Order;
  const price = (c: string) => ({ id: "price_" + c, product: "prod_" + c, amount: 1000, currency: "cad" });
  await payments.createCheckout(order, [{ price: price("t"), city: "toronto", quantity: 3, amount: 850 }]);
  expect(create.mock.calls[0][0]).toMatchObject({ line_items: [
    { quantity: 3, price_data: { product: "prod_t", unit_amount: 850, currency: "cad", tax_behavior: "exclusive" }, tax_rates: ["hst"] }] });
  await payments.createCheckout({ ...order, offer: null }, [{ price: price("m"), city: "montreal", quantity: 1 }], { id: "promo_1" } as Promo);
  expect(create.mock.calls[1][0]).toMatchObject({ discounts: [{ promotion_code: "promo_1" }], line_items: [{ quantity: 1, price: "price_m", tax_rates: ["gst", "qst"] }] });
  for (const [params] of create.mock.calls) expect(params).not.toHaveProperty("allow_promotion_codes");
});

it("sends a French buyer to Stripe's page in French and back to the French site", async () => {
  const payments = stripePayments(loadConfig({ STRIPE_SECRET_KEY: "sk_test_fake", SITE_URL: "https://site.example" }));
  const create = vi.spyOn(payments.stripe.checkout.sessions, "create").mockResolvedValue({ id: "cs_1", url: "https://checkout.stripe.com/x" } as never);
  const order = { id: "o", tierId: "pass-montreal", quantity: 1, buyer: { email: "a@co.ca" } } as Order;
  const line = { price: { id: "p", product: "prod", amount: 1000, currency: "cad" }, city: "montreal" as const, quantity: 1 };
  await payments.createCheckout({ ...order, lang: "fr" }, [line]);
  await payments.createCheckout(order, [line]);
  expect(create.mock.calls[0][0]).toMatchObject({ locale: "fr-CA", success_url: "https://site.example/fr/summit-2027.html?order=o#register",
    cancel_url: "https://site.example/fr/summit-2027.html?checkout=cancelled#register" });
  expect(create.mock.calls[1][0]).toMatchObject({ success_url: "https://site.example/summit-2027.html?order=o#register" });
  expect(create.mock.calls[1][0]).not.toHaveProperty("locale");
});

it("reads a promo code with its limits, and ignores one kept for a customer or no longer valid", async () => {
  const payments = stripePayments(loadConfig({ STRIPE_SECRET_KEY: "sk_test_fake" }));
  const coupon = { id: "c", valid: true, percent_off: 10, amount_off: null, currency: null, max_redemptions: null, applies_to: { products: ["prod_t"] } };
  const code = { id: "promo_1", code: "SAVE", customer: null, max_redemptions: 1, metadata: { city: "toronto" }, promotion: { type: "coupon", coupon } };
  const list = vi.spyOn(payments.stripe.promotionCodes, "list");
  const reply = (...data: unknown[]) => list.mockResolvedValueOnce({ data } as never);
  reply(code);
  expect(await payments.promo("save")).toEqual({ id: "promo_1", code: "SAVE", percentOff: 10, amountOff: null, products: ["prod_t"], singleUse: true, metadata: { city: "toronto" } });
  reply({ ...code, customer: "cus_1" });
  expect(await payments.promo("save")).toBeNull();
  reply({ ...code, promotion: { type: "coupon", coupon: { ...coupon, valid: false } } });
  expect(await payments.promo("save")).toBeNull();
  expect(await payments.promo("no spaces allowed")).toBeNull();
  expect(list).toHaveBeenCalledTimes(3);
});
