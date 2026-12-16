// Makes Stripe match tiers.json: one product and one price per paid tier, found by the tier's lookupKey.
// Run it after changing names or prices in tiers.json, against the sandbox first and the live account later.
//
//   npm run stripe:sync                 dry run: lists what would change
//   npm run stripe:sync -- --write      makes the changes
//   npm run stripe:sync -- --write --live   the same on the live account
//
// Needs STRIPE_SECRET_KEY in api/.env (a restricted key with Products and Prices write). A Stripe price can't be edited,
// so a new amount makes a new price, moves the lookup key to it and archives the old one; past orders are not touched.
// Products that are no longer in tiers.json are left alone: archive them in the Dashboard.
import Stripe from "stripe";
import { event, priceText, tiers } from "../tiers.js";

const key = process.env.STRIPE_SECRET_KEY ?? "";
const write = process.argv.includes("--write");
const live = /^(sk|rk)_live_/.test(key);
if (!key) { console.error("STRIPE_SECRET_KEY is not set: put it in api/.env"); process.exit(1); }
if (live !== process.argv.includes("--live")) {
  console.error(live ? "This is a LIVE key: add --live if you mean to change the live account." : "--live needs a live key; this is a test key.");
  process.exit(1);
}

const stripe = new Stripe(key);
const paid = tiers.filter(t => t.kind === "paid");
const found = new Map<string, Stripe.Price>();
for (let i = 0; i < paid.length; i += 10) { // Stripe takes at most 10 lookup keys a request
  const keys = paid.slice(i, i + 10).map(t => t.lookupKey!);
  for (const p of (await stripe.prices.list({ lookup_keys: keys, active: true, expand: ["data.product"], limit: 100 })).data) found.set(p.lookup_key!, p);
}

let changes = 0;
const plan = async (text: string, run: () => Promise<unknown>) => {
  changes++;
  console.log(`${write ? "" : "would "}${text}`);
  if (write) await run();
};

console.log(`${live ? "LIVE ACCOUNT" : "Test mode"}, ${write ? "writing" : "dry run"}\n`);
for (const t of paid) {
  const name = `${event.name}: ${t.name}`;
  const old = found.get(t.lookupKey!);
  const price = { currency: event.currency, unit_amount: t.price, tax_behavior: "exclusive" as const, lookup_key: t.lookupKey!, transfer_lookup_key: true };
  if (!old) {
    await plan(`create "${name}" at ${priceText(t.price)}`, async () => {
      const product = await stripe.products.create({ name, description: t.summary, metadata: { tierId: t.id } });
      const p = await stripe.prices.create({ ...price, product: product.id });
      await stripe.products.update(product.id, { default_price: p.id });
    });
    continue;
  }
  const product = old.product as Stripe.Product;
  if (product.name !== name || product.description !== t.summary) {
    await plan(`rename "${product.name}" to "${name}"`, () => stripe.products.update(product.id, { name, description: t.summary, metadata: { tierId: t.id } }));
  }
  if (old.unit_amount !== t.price || old.currency !== event.currency || old.tax_behavior !== "exclusive") {
    await plan(`change "${name}" from ${priceText(old.unit_amount ?? 0)} to ${priceText(t.price)}`, async () => {
      const p = await stripe.prices.create({ ...price, product: product.id });
      await stripe.products.update(product.id, { default_price: p.id });
      await stripe.prices.update(old.id, { active: false });
    });
  }
}
console.log(changes ? (write ? "\nDone." : "\nDry run. Add --write to make these changes.") : "Stripe already matches tiers.json.");
