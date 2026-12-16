// The ticket tiers as the website shows them at build time, from the same file the API sells from
// (api/src/tiers.json). The page is rebuilt every night, so "free until 31 December" turns into prices on its own.
import { cities, days, saleMode, tiers } from "../../../api/src/tiers";
import type { TierView } from "../lib/api";

export function tierViews(at = new Date()): TierView[] {
  return tiers.map(t => ({
    id: t.id, name: t.name, summary: t.summary, city: t.city, cityName: cities[t.city].name, dates: cities[t.city].dates,
    kind: t.kind, mode: saleMode(t, at), displayPrice: t.displayPrice, price: null, freeUntil: t.freeUntil ?? null,
    emailDomains: t.emailDomains ?? [], review: t.review, maxPerOrder: t.maxPerOrder ?? 1,
    days: t.days.map(id => ({ id, label: days[id] })), remaining: null,
  }));
}

export const paymentLinks: Record<string, string> = Object.fromEntries(tiers.filter(t => t.paymentLink).map(t => [t.id, t.paymentLink!]));

/** True while passes are still free (until the end of 31 December 2026, Toronto time). */
export const passesFree = (at = new Date()) => tiers.some(t => t.kind === "paid" && saleMode(t, at) === "free");
