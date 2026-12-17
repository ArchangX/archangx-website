import { afterEach, expect, it, vi } from "vitest";
import { loadConfig } from "../src/config.js";
import { stripePayments } from "../src/payments.js";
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

it("charges each city's own tax, and takes no promo code on top of an offer", async () => {
  const payments = stripePayments(loadConfig({ STRIPE_SECRET_KEY: "sk_test_fake", STRIPE_TAX_RATES: '{"toronto":["hst"],"montreal":["gst","qst"]}' }));
  const create = vi.spyOn(payments.stripe.checkout.sessions, "create").mockResolvedValue({ id: "cs_1", url: "https://checkout.stripe.com/x" } as never);
  const order = { id: "o", tierId: "both-cities", quantity: 1, buyer: { email: "a@co.ca" }, offer: { name: "Both cities", saved: 1 } } as Order;
  const price = (c: string) => ({ id: "price_" + c, product: "prod_" + c, amount: 1000, currency: "cad" });
  await payments.createCheckout(order, [{ price: price("t"), city: "toronto", quantity: 1, amount: 800 }, { price: price("m"), city: "montreal", quantity: 1 }]);
  expect(create.mock.calls[0][0]).toMatchObject({ allow_promotion_codes: false, line_items: [
    { quantity: 1, price_data: { product: "prod_t", unit_amount: 800, currency: "cad", tax_behavior: "exclusive" }, tax_rates: ["hst"] },
    { quantity: 1, price: "price_m", tax_rates: ["gst", "qst"] }] });
  await payments.createCheckout({ ...order, offer: null }, [{ price: price("t"), city: "toronto", quantity: 1 }]);
  expect(create.mock.calls[1][0]).toMatchObject({ allow_promotion_codes: true });
});
