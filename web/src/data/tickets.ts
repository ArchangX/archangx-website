// The ticket tiers as the website shows them at build time, from the same file the API sells from
// (api/src/tiers.json). The page is rebuilt every night, so "free until 31 December" turns into prices on its own.
import { cities, currentPrice, days, displayPrice, event, getTier, priceNote, priceText, saleMode, tiers, type CityId } from "../../../api/src/tiers";
import type { TierView } from "../lib/api";

export function tierViews(at = new Date()): TierView[] {
  return tiers.map(t => {
    const price = currentPrice(t, at);
    return {
    id: t.id, name: t.name, summary: t.summary, city: t.city, cityName: cities[t.city].name, dates: cities[t.city].dates,
    kind: t.kind, mode: saleMode(t, at), displayPrice: displayPrice(t, at),
    priceNote: priceNote(t, at), price: price ? { amount: price.price, currency: event.currency } : null,
    freeUntil: t.freeUntil ?? null, salesEnd: t.salesEnd ?? null,
    emailDomains: t.emailDomains ?? [], review: t.review, online: !!t.online, maxPerOrder: t.maxPerOrder ?? 1,
    days: t.days.map(id => ({ id, label: days[id] })), remaining: null,
    };
  });
}

/** The Payment Link for the price of the day, if there is one. */
export const paymentLink = (id: string, at = new Date()) => currentPrice(getTier(id)!, at)?.paymentLink;

/** A pass's price on the day, for page text: priceOf("student", "toronto") is "CA$49". */
export const priceOf = (pass: string, city: CityId, at = buildDate()) => priceText(currentPrice(getTier(`${pass}-${city}`)!, at)!.price);

/** What the Professional pass, the main one, costs on the day: in one city, or in the cheaper one. "CA$495" */
export const fromPrice = (city?: CityId, at = buildDate()) =>
  priceText(Math.min(...(city ? [city] : (Object.keys(cities) as CityId[])).map(c => currentPrice(getTier(`pass-${c}`)!, at)!.price)));

/** The date the site is built for; BUILD_DATE=2027-01-02 previews another day. */
export const buildDate = () => (import.meta.env.BUILD_DATE ? new Date(import.meta.env.BUILD_DATE + "T12:00:00-05:00") : new Date());

/** True while passes are still free (until the end of 31 December 2026, Toronto time). */
export const passesFree = (at = new Date()) => tiers.some(t => t.kind === "paid" && saleMode(t, at) === "free");
