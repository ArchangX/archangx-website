import { afterEach, expect, it, vi } from "vitest";
import { loadConfig } from "../src/config.js";
import { stripePayments } from "../src/payments.js";

afterEach(() => vi.useRealTimers());

it("a checkout for one pass does not hide the prices of the others", async () => {
  vi.useFakeTimers();
  const payments = stripePayments(loadConfig({ STRIPE_SECRET_KEY: "sk_test_fake" }));
  const list = vi.spyOn(payments.stripe.prices, "list").mockImplementation(((q: { lookup_keys: string[] }) =>
    Promise.resolve({ data: q.lookup_keys.map(k => ({ id: "price_" + k, lookup_key: k, unit_amount: 100, currency: "cad" })) })) as never);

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
    Promise.resolve({ data: q.lookup_keys.map(k => ({ id: "price_" + k, lookup_key: k, unit_amount: 100, currency: "cad" })) })) as never);
  expect((await payments.prices(Array.from({ length: 14 }, (_, i) => "k" + i))).size).toBe(14);
  expect(list.mock.calls.map(c => (c[0] as { lookup_keys: string[] }).lookup_keys.length)).toEqual([10, 4]);
});
