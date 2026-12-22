// What each Summit pass includes, for the pass cards. Prices, seats and sale dates are in api/src/tiers.json.
import { currentPrice, getTier, priceText, tiers, type CityId, type PassId } from "../../../api/src/tiers";
import type { TierView } from "../lib/api";

interface PassText { name: string; audience: string; plus: string; features: string[]; tip?: string }

export const passText: Record<PassId, PassText> = {
  discovery: {
    name: "Discovery", audience: "For students and professionals discovering the field.", plus: "What you get:",
    tip: "with your Canadian university email for 50% off.",
    features: ["Opening keynote and main-stage keynotes", "Exhibition hall", "Tech showcase with the live Uriel wildfire demo", "General networking",
      "Summit community access after the event", "Day 2 hackathon"],
  },
  explorer: {
    name: "Explorer", audience: "For industry teams and delegations who want the full programme.", plus: "Everything in Discovery, plus:",
    features: ["Breakout sessions (10 panels)", "Technical workshops on Day 2", "Lunch and refreshments, both days", "Hands-on time in the digital twin with our engineers",
      "Evening celebration", "Certificate of attendance"],
  },
  pioneer: {
    name: "Pioneer", audience: "For executives, industry leaders and VIP guests.", plus: "Everything in Explorer, plus:",
    features: ["VIP networking reception", "Exclusive speaker interactions", "Priority seating and registration", "VIP lounge access", "Private dinner with the CEO", "1:1 meeting matchmaking"],
  },
};

/** The order of the pass cards. */
export const passOrder: PassId[] = ["discovery", "explorer", "pioneer"];

/** A tier as its card shows it: the pass's text, today's price and the ones that follow. */
export function passCard(t: TierView) {
  const tier = getTier(t.id)!;
  const prices = tier.prices ?? [];
  // by amount, so that the card follows the price the API reports (the test site can pretend to be on another day)
  const now = prices.find(p => p.price === t.price?.amount) ?? currentPrice(tier);
  const later = now ? prices.slice(prices.indexOf(now) + 1) : [];
  return {
    ...passText[tier.pass], pass: tier.pass, number: `Pass 0${passOrder.indexOf(tier.pass) + 1}`,
    price: t.price ? priceText(t.price.amount) : now ? priceText(now.price) : "Free", step: later.length || prices.length > 1 ? now?.name?.toLowerCase() : undefined,
    later: later.map((p, i) => `${i === later.length - 1 ? (later.length > 1 ? "final price " : "Final price ") : "Then "}${priceText(p.price)}`).join(" · "),
    tag: tier.popular ? "Most popular" : tier.pass === "pioneer" ? `Only ${tier.capacity} seats` : tier.pass === "discovery" ? "Students: 50% off" : undefined,
  };
}

/** Seats in one city, all passes together. */
export const seats = (city: CityId) => tiers.filter(t => t.city === city).reduce((n, t) => n + t.capacity, 0);
