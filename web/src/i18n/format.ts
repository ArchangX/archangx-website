// Prices, days and the names from api/src/tiers.json in the page's language. The API and tiers.json stay in English.
import { cities, currentPrice, dayText, days, event, getTier, priceText, tiers, type CityId, type DayId, type PassId, type Tier } from "../../../api/src/tiers";
import type { TierView } from "../../../api/src/tiers";
import { frenchSpaces } from "./spaces.mjs";
import type { Lang } from "./lang";

const MONTHS = ["janvier", "février", "mars", "avril", "mai", "juin", "juillet", "août", "septembre", "octobre", "novembre", "décembre"];
const EN_MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const nth = (d: number) => (d === 1 ? "1er" : String(d));

/** "CA$1,095" or "1 095 $"; the French pages say once that prices are in Canadian dollars */
export const price = (cents: number, lang: Lang) => (lang === "en" ? priceText(cents)
  : (cents / 100).toLocaleString("fr-CA", { minimumFractionDigits: cents % 100 ? 2 : 0, maximumFractionDigits: 2 }).replace(/\s/g, "\u00a0") + "\u00a0$");

/** "31 March" or "31 mars", from 2027-03-31 */
export const day = (iso: string, lang: Lang) => (lang === "en" ? dayText(iso) : `${nth(Number(iso.slice(8, 10)))} ${MONTHS[Number(iso.slice(5, 7)) - 1]}`);

/** A city's dates: "21–22 June 2027" or "21 et 22 juin 2027". Both days are in the same month. */
export function cityDates(id: CityId, lang: Lang, year = true): string {
  const c = cities[id];
  if (lang === "en") return year ? c.dates : c.dates.slice(0, -5);
  const [a, b] = [c.start, c.end].map(s => s.slice(0, 10));
  return `${nth(Number(a.slice(8)))} et ${day(b, "fr")}${year ? ` ${b.slice(0, 4)}` : ""}`;
}

/** "Monday 21 June" or "lundi 21 juin" */
export const weekday = (iso: string, lang: Lang) => (lang === "en"
  ? new Date(iso).toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long", timeZone: event.timezone })
  : `${new Date(iso).toLocaleDateString("fr-CA", { weekday: "long", timeZone: event.timezone })} ${day(iso, "fr")}`);

const STEP: Record<string, string> = { "Early bird": "Tarif lève-tôt", Standard: "Tarif régulier", Final: "Tarif final" };
/** The name of a price: "Early bird" or "Tarif lève-tôt". */
export const priceName = (name: string, lang: Lang) => (lang === "en" ? name : STEP[name] ?? name);

/** The event's name on French pages; tickets, emails and Stripe use the English one. */
export const EVENT_FR = "Sommet Metatron 2027";
const PASS: Record<PassId, string> = { discovery: "Découverte", explorer: "Explorateur", pioneer: "Pionnier" };
export const passNameFr = (pass: PassId) => `Laissez-passer ${PASS[pass]}`;
const SUMMARY: Record<PassId, string> = {
  discovery: "Pour les étudiants et les professionnels : les conférences principales, la salle d’exposition et la démonstration de détection de feux le jour 1, et le hackathon le jour 2.",
  explorer: "Pour l’industrie et les délégations : conférence d’ouverture, dix tables rondes et exposition le jour 1, ateliers et hackathon le jour 2, dîner et soirée festive.",
  pioneer: "Pour les dirigeants : tout ce que comprend le laissez-passer Explorateur, plus la réception et le salon VIP, un souper privé avec le PDG et des rencontres individuelles.",
};
const DAYS: Record<DayId, string> = {
  conference: "Jour 1 : conférence", hackathon: "Jour 2 : hackathon sur place", workshops: "Jour 2 : ateliers",
  "conference-online": "Jour 1 : conférence en ligne", "hackathon-online": "Jour 2 : hackathon en ligne",
};
const venueFr = (id: CityId) => (cities[id].venueName ? cities[id].venue : `${cities[id].name} (lieu à confirmer)`);

/** "Tarif lève-tôt jusqu’au 31 mars, puis 1 095 $ jusqu’au 31 mai, puis 1 295 $"; empty when the price stays. */
export function priceNoteFr(tier: Tier, now = new Date()): string {
  const p = currentPrice(tier, now);
  if (!p?.until) return "";
  const later = tier.prices!.slice(tier.prices!.indexOf(p) + 1).map(n => `, puis ${price(n.price, "fr")}${n.until ? ` jusqu’au ${day(n.until, "fr")}` : ""}`);
  return `${priceName(p.name!, "fr")} jusqu’au ${day(p.until, "fr")}${later.join("")}`;
}

/** What tiers.json says in English, in French: names of passes, dates, venues and days, as the API sends them. */
const KNOWN = new Map<string, string>([
  ...tiers.map(t => [t.name, `${passNameFr(t.pass)}, ${cities[t.city].name}`] as const),
  ...(Object.keys(cities) as CityId[]).flatMap(id => [[cities[id].dates, cityDates(id, "fr")], [cities[id].venue, venueFr(id)]] as const),
  ...(Object.keys(days) as DayId[]).map(id => [days[id], DAYS[id]] as const),
].map(([en, fr]) => [en, frenchSpaces(fr)]));

/** A text from the API in the page's language; dates such as "7 June 2027" too. Unknown text stays as it is. */
export function apiText(text: string, lang: Lang): string {
  if (lang === "en") return text;
  const known = KNOWN.get(text);
  if (known) return known;
  return text.replace(/\b(\d{1,2}) ([A-Z][a-z]+)\b/g, (all, d, m) => (EN_MONTHS.includes(m) ? `${nth(Number(d))} ${MONTHS[EN_MONTHS.indexOf(m)]}` : all));
}

/** A tier as the page shows it, in the page's language. */
export function localTier(t: TierView, lang: Lang): TierView {
  if (lang === "en") return t;
  const tier = getTier(t.id)!;
  // by amount, so that the note follows the price the API reports
  const now = tier.prices?.find(p => p.price === t.price?.amount);
  const at = now?.until ? new Date(now.until + "T12:00:00Z") : undefined;
  return { ...t, name: apiText(t.name, lang), summary: frenchSpaces(SUMMARY[tier.pass]), dates: apiText(t.dates, lang),
    displayPrice: t.price ? `${price(t.price.amount, lang)} + taxes` : "Gratuit", priceNote: t.priceNote ? priceNoteFr(tier, at) : "",
    days: t.days.map(d => ({ ...d, label: apiText(d.label, lang) })) };
}
