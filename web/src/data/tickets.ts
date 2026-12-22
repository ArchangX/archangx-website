// The ticket tiers as the website shows them at build time, from the same file the API sells from
// (api/src/tiers.json). The page is rebuilt every night, so the price steps and sale dates change on their own.
import { cities, currentPrice, dayText, event, getTier, groupDiscounts, priceText, saleMode, tiers, tierView, type CityId, type PassId } from "../../../api/src/tiers";
import { apiEnabled, type TierView } from "../lib/api";

export function tierViews(at = new Date()): TierView[] {
  return tiers.map(t => {
    const price = currentPrice(t, at);
    return tierView(t, at, price ? { amount: price.price, currency: event.currency } : null, null);
  });
}

/** The group discount, in words for the pages. It needs the tickets API, so pages sold by Payment Link do not mention it. */
export const groupText = `Group discount: ${groupDiscounts.map(g => `${g.percentOff}% off ${g.min} or more passes`).join(", ")}, taken off automatically.`;

/** The Payment Link for the price of the day, if there is one. */
export const paymentLink = (id: string, at = new Date()) => currentPrice(getTier(id)!, at)?.paymentLink;

/** A pass's price on the day, for page text: priceOf("explorer", "toronto") is "CA$795". */
export const priceOf = (pass: PassId, city: CityId, at = buildDate()) => priceText(currentPrice(tiers.find(t => t.pass === pass && t.city === city)!, at)!.price);

/** What the cheapest pass costs on the day: in one city, or in both. "CA$195" */
export const fromPrice = (city?: CityId, at = buildDate()) =>
  priceText(Math.min(...tiers.filter(t => t.kind === "paid" && (!city || t.city === city)).map(t => currentPrice(t, at)!.price)));

/** The date the site is built for; BUILD_DATE=2027-01-02 previews another day. */
export const buildDate = () => (import.meta.env.BUILD_DATE ? new Date(import.meta.env.BUILD_DATE + "T12:00:00-05:00") : new Date());

const firstDay = tiers.flatMap(t => t.salesStart ?? []).sort()[0];
/** "Tickets go on sale on 5 January 2027." */
export const salesOpenText = firstDay ? `Tickets go on sale on ${dayText(firstDay)} ${firstDay.slice(0, 4)}.` : "";

/** True until the first pass goes on sale. */
export const notYetOnSale = (at = buildDate()) => tiers.every(t => saleMode(t, at) === "soon");

/** A sentence on tickets for page text and descriptions. */
export const ticketsText = (city?: CityId, at = buildDate()) => `${notYetOnSale(at) ? `${salesOpenText} ` : ""}Passes start at ${fromPrice(city, at)} plus tax.`;

/** The group discount, where the site can apply it. */
export const groupNote = apiEnabled ? `${groupText} ` : "";

/** "Early bird until 31 March · standard until 31 May · then the final price"; empty once the final price applies. */
export function priceStepsText(city?: CityId, at = buildDate()): string {
  const of = (id: CityId) => {
    const t = tiers.find(t => t.city === id && t.pass === "explorer")!;
    const from = t.prices!.indexOf(currentPrice(t, at)!);
    return t.prices!.slice(from).filter(p => p.until);
  };
  const all = (city ? [city] : (Object.keys(cities) as CityId[])).map(of);
  const steps = all[0].map((p, i) => {
    const days = [...new Set(all.map(a => a[i]?.until && dayText(a[i].until!)))].filter(Boolean);
    return `${p.name} until ${days.join(" / ")}`;
  });
  return steps.length ? [...steps, "then the final price"].join(" · ") : "Final price";
}
