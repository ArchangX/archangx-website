// Makes Stripe match tiers.json: one product per paid tier, with each of its prices, found by their lookupKey.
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
const allKeys = paid.flatMap(t => t.prices!.map(p => p.lookupKey));
const found = new Map<string, Stripe.Price>();
for (let i = 0; i < allKeys.length; i += 10) { // Stripe takes at most 10 lookup keys a request
  for (const p of (await stripe.prices.list({ lookup_keys: allKeys.slice(i, i + 10), active: true, expand: ["data.product"], limit: 100 })).data) found.set(p.lookup_key!, p);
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
  let product = t.prices!.map(p => found.get(p.lookupKey)?.product as Stripe.Product | undefined).find(Boolean);
  if (!product) {
    await plan(`create "${name}"`, async () => { product = await stripe.products.create({ name, description: t.summary, metadata: { tierId: t.id } }); });
  } else if (product.name !== name || product.description !== t.summary) {
    const { id, name: was } = product;
    await plan(`rename "${was}" to "${name}"`, () => stripe.products.update(id, { name, description: t.summary, metadata: { tierId: t.id } }));
  }
  for (const [i, p] of t.prices!.entries()) {
    const old = found.get(p.lookupKey), label = p.name ?? "Price";
    if (old && old.unit_amount === p.price && old.currency === event.currency && old.tax_behavior === "exclusive") continue;
    await plan(`${old ? `change "${name}", ${label}: ${priceText(old.unit_amount ?? 0)} to` : `add "${name}", ${label}:`} ${priceText(p.price)}`, async () => {
      const made = await stripe.prices.create({ currency: event.currency, unit_amount: p.price, tax_behavior: "exclusive", nickname: p.name,
        lookup_key: p.lookupKey, transfer_lookup_key: true, product: product!.id });
      if (i === 0) await stripe.products.update(product!.id, { default_price: made.id });
      if (old) await stripe.prices.update(old.id, { active: false });
    });
  }
}
console.log(changes ? (write ? "\nDone." : "\nDry run. Add --write to make these changes.") : "Stripe already matches tiers.json.");
