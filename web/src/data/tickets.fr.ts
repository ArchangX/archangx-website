// The sentences of tickets.ts in French: same names, same numbers and dates (api/src/tiers.json).
import { cities, currentPrice, groupDiscounts, tiers, type CityId, type PassId } from "../../../api/src/tiers";
import { day, price, priceName } from "../i18n/format";
import { frenchSpaces } from "../i18n/spaces.mjs";
import { apiEnabled } from "../lib/api";
import { buildDate, notYetOnSale } from "./tickets";

export { buildDate, notYetOnSale };

export const groupText = frenchSpaces(`Rabais de groupe : ${groupDiscounts.map(g => `${g.percentOff} % dès ${g.min} laissez-passer`).join(", ")}, appliqué automatiquement.`);

/** priceOf("explorer", "toronto") is "795 $ CA". */
export const priceOf = (pass: PassId, city: CityId, at = buildDate()) => price(currentPrice(tiers.find(t => t.pass === pass && t.city === city)!, at)!.price, "fr");

/** What the cheapest pass costs on the day: in one city, or in both. */
export const fromPrice = (city?: CityId, at = buildDate()) =>
  price(Math.min(...tiers.filter(t => t.kind === "paid" && (!city || t.city === city)).map(t => currentPrice(t, at)!.price)), "fr");

const firstDay = tiers.flatMap(t => t.salesStart ?? []).sort()[0];
/** "Les billets seront en vente le 5 janvier 2027." */
export const salesOpenText = firstDay ? `Les billets seront en vente le ${day(firstDay, "fr")} ${firstDay.slice(0, 4)}.` : "";

export const ticketsText = (city?: CityId, at = buildDate()) => `${notYetOnSale(at) ? `${salesOpenText} ` : ""}Laissez-passer à partir de ${fromPrice(city, at)}, taxes en sus.`;

export const groupNote = apiEnabled ? `${groupText} ` : "";

/** "Prévente jusqu’au 31 mars · tarif courant jusqu’au 31 mai · puis tarif final" */
export function priceStepsText(city?: CityId, at = buildDate()): string {
  const of = (id: CityId) => {
    const t = tiers.find(t => t.city === id && t.pass === "explorer")!;
    return t.prices!.slice(t.prices!.indexOf(currentPrice(t, at)!)).filter(p => p.until);
  };
  const all = (city ? [city] : (Object.keys(cities) as CityId[])).map(of);
  const steps = all[0].map((p, i) => {
    const days = [...new Set(all.map(a => a[i]?.until && day(a[i].until!, "fr")))].filter(Boolean);
    return `${priceName(p.name!, "fr")} jusqu’au ${days.join(" / ")}`;
  });
  return steps.length ? [...steps, "puis tarif final"].join(" · ") : "Tarif final";
}
