// Ticket tiers and the sales rules that depend only on them: which tiers are on sale, free or paid right now,
// and who may register for them. The data is in tiers.json, shared with the website.
import data from "./tiers.json" with { type: "json" };

export type DayId = keyof typeof data.days;
export type CityId = keyof typeof data.cities;

/** One price of a paid tier, e.g. early bird. They follow each other: each one ends on its `until` day. */
export interface Price {
  /** "Early bird", "Standard", "Final"; not set when the tier has a single price. */
  name?: string;
  /** Cents, before tax. What the site shows until it has Stripe's price; `npm run stripe:sync` sets Stripe to match. */
  price: number;
  /** Last day of this price (event time zone); the last price has none. */
  until?: string;
  lookupKey: string;
  /** Phase 0 Stripe Payment Link, shown when the API is not deployed. */
  paymentLink?: string;
}

export interface Tier {
  id: string;
  city: CityId;
  kind: "paid" | "free";
  name: string;
  summary: string;
  /** Paid tiers only, in order. */
  prices?: Price[];
  capacity: number;
  review: boolean;
  days: DayId[];
  /** Tiers no longer sold whose tickets count as this one. */
  formerIds?: string[];
  /** What was paid is refunded when the attendee checks in. */
  deposit?: boolean;
  /** A free pass by application or a reduced price: what people must tell us so that staff can check they qualify (with `review`). */
  proof?: string;
  /** The "buy 4, get the 5th free" offer applies. */
  groupOffer?: boolean;
  /** Attended online: no badge, and no QR code for the door. */
  online?: boolean;
  /** Paid tiers only: registration stays free until the end of this day (event time zone). */
  freeUntil?: string;
  maxPerOrder?: number;
  /** Only emails at these domains (or their subdomains) may register. */
  emailDomains?: string[];
  /** First day on sale; on sale at once if not set. */
  salesStart?: string;
  /** Last day on sale; until the city's event starts if not set. */
  salesEnd?: string;
  /** Tickets staff create for this city count against this tier's seats. */
  staffTickets?: boolean;
}

export const event = data.event;
export const cities = data.cities as Record<CityId, { code: string; name: string; region: string; venueName?: string; streetAddress?: string; dates: string; start: string; end: string; venue: string }>;
export const days = data.days as Record<DayId, string>;
export const tiers = data.tiers as Tier[];
export const offers = data.offers;

/** "CA$695", or "CA$695.50" when there are cents. */
export function priceText(cents: number): string {
  return "CA$" + (cents / 100).toLocaleString("en-CA", { minimumFractionDigits: cents % 100 ? 2 : 0, maximumFractionDigits: 2 });
}

/** The price charged at `now`, or undefined for a free tier. */
export const currentPrice = (tier: Tier, now = new Date()): Price | undefined =>
  tier.prices?.find(p => !p.until || now < endOfDay(p.until)) ?? tier.prices?.at(-1);

export const displayPrice = (tier: Tier, now = new Date()) => {
  const p = currentPrice(tier, now);
  return p ? `${priceText(p.price)} + tax` : "Free";
};

/** "30 March" */
export const dayText = (day: string) => new Date(day + "T12:00:00Z").toLocaleDateString("en-GB", { day: "numeric", month: "long", timeZone: "UTC" });

/** What the pass costs later: "Early bird until 31 March, then CA$1,095 until 31 May, then CA$1,295"; empty when the price stays. */
export function priceNote(tier: Tier, now = new Date()): string {
  const p = currentPrice(tier, now);
  if (!p?.until) return "";
  const later = tier.prices!.slice(tier.prices!.indexOf(p) + 1).map(n => `, then ${priceText(n.price)}${n.until ? ` until ${dayText(n.until)}` : ""}`);
  return `${p.name} until ${dayText(p.until)}${later.join("")}`;
}

/** The tier whose seats staff-created tickets use. */
export const staffTier = (city: string) => tiers.find(t => t.city === city && t.staffTickets) ?? tiers.find(t => t.city === city);

/** The tier's id, and the ids its older tickets may carry. */
export const tierIds = (t: Tier) => [t.id, ...(t.formerIds ?? [])];

export function getTier(id: string): Tier | undefined {
  return tiers.find(t => tierIds(t).includes(id));
}

/** The tiers sold under an id: one pass, or the two of the both-cities bundle. Empty if unknown. */
export function tiersOf(id: string): Tier[] {
  const t = getTier(id);
  return id === offers.bothCities.id ? offers.bothCities.tiers.map(x => getTier(x)!) : t ? [t] : [];
}

/** The name of a pass or of the bundle. */
export const passName = (id: string) => (id === offers.bothCities.id ? offers.bothCities.name : getTier(id)?.name ?? id);

/** How many of `quantity` passes are free under the group offer. */
export const freePasses = (quantity: number) => Math.floor(quantity / (offers.group.buy + offers.group.free)) * offers.group.free;

/** A pass's price, in cents, when it is bought in the both-cities bundle. */
export const bundlePrice = (cents: number) => Math.round((cents * (100 - offers.bothCities.percentOff)) / 100);

/** The instant a date (YYYY-MM-DD) ends in the event's time zone (Toronto: UTC-5 in winter, UTC-4 in summer). */
export function endOfDay(day: string, tz = event.timezone): Date {
  // midnight at the start of the next day, local time, found by checking the zone's offset on that day
  const next = new Date(`${day}T00:00:00Z`);
  next.setUTCDate(next.getUTCDate() + 1);
  const offsetMin = zoneOffsetMinutes(next, tz);
  return new Date(next.getTime() - offsetMin * 60_000);
}

function zoneOffsetMinutes(at: Date, tz: string): number {
  const parts = new Intl.DateTimeFormat("en-US", { timeZone: tz, timeZoneName: "longOffset" }).formatToParts(at);
  const name = parts.find(p => p.type === "timeZoneName")?.value ?? "GMT";
  const m = name.match(/GMT([+-])(\d{2}):?(\d{2})?/);
  return m ? (m[1] === "-" ? -1 : 1) * (Number(m[2]) * 60 + Number(m[3] ?? 0)) : 0;
}

export type SaleMode = "free" | "paid" | "soon" | "closed";

export const eventStarted = (city: CityId, now = new Date()) => now >= new Date(cities[city].start);

/** The instant a date (YYYY-MM-DD) starts in the event's time zone. */
function startOfDay(day: string): Date {
  const before = new Date(`${day}T00:00:00Z`);
  before.setUTCDate(before.getUTCDate() - 1);
  return endOfDay(before.toISOString().slice(0, 10));
}

/** How the tier is sold at `now`: free registration, paid checkout, not yet on sale, or closed. */
export function saleMode(tier: Tier, now = new Date()): SaleMode {
  if (eventStarted(tier.city, now) || (tier.salesEnd && now >= endOfDay(tier.salesEnd))) return "closed";
  if (tier.salesStart && now < startOfDay(tier.salesStart)) return "soon";
  if (tier.kind === "free") return "free";
  if (tier.freeUntil && now < endOfDay(tier.freeUntil)) return "free";
  return "paid";
}

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const PERSONAL = new RegExp(`@(${data.personalEmailDomains.join("|")})\\.[a-z.]+$`, "i");

export function isEmail(s: string): boolean {
  return EMAIL.test(s) && s.length <= 254;
}

export function isPersonalEmail(s: string): boolean {
  return PERSONAL.test(s);
}

/** Why this email may not register for the tier, or null if it may. */
export function emailProblem(tier: Tier, email: string): string | null {
  if (!isEmail(email)) return "Please enter a valid email address.";
  if (isPersonalEmail(email)) return "Please use your work or university email; personal addresses are not accepted.";
  if (tier.emailDomains?.length) {
    const domain = email.split("@")[1].toLowerCase();
    const ok = tier.emailDomains.some(d => domain === d || domain.endsWith("." + d));
    if (!ok) return `This pass is for staff registering with their official email (${tier.emailDomains.join(", ")}).`;
  }
  return null;
}

export function dayLabels(ids: string[]): string[] {
  return ids.filter((d): d is DayId => d in days).map(d => days[d]);
}

/** A pass as the website shows it. `remaining` is null when the page is built, before the API is asked. */
export interface TierView {
  id: string; name: string; summary: string; city: string; cityName: string; dates: string; kind: "paid" | "free";
  mode: SaleMode; displayPrice: string; priceNote: string; price: { amount: number; currency: string } | null;
  freeUntil: string | null; salesEnd: string | null; emailDomains: string[]; review: boolean; proof: string | null; groupOffer: boolean;
  online: boolean; maxPerOrder: number; days: { id: string; label: string }[]; remaining: number | null;
}

export function tierView(t: Tier, now: Date, price: TierView["price"], remaining: number | null): TierView {
  return {
    id: t.id, name: t.name, summary: t.summary, city: t.city, cityName: cities[t.city].name, dates: cities[t.city].dates,
    kind: t.kind, mode: saleMode(t, now), displayPrice: displayPrice(t, now), priceNote: priceNote(t, now), price,
    freeUntil: t.freeUntil ?? null, salesEnd: t.salesEnd ?? null, emailDomains: t.emailDomains ?? [], review: t.review,
    proof: t.proof ?? null, groupOffer: !!t.groupOffer, online: !!t.online, maxPerOrder: t.maxPerOrder ?? 1,
    days: t.days.map(id => ({ id, label: days[id] })), remaining,
  };
}

/** Adds the both-cities bundle to a list of passes, as one more pass: on sale while both its passes are. */
export function withBundle(views: TierView[]): TierView[] {
  const b = offers.bothCities, parts = b.tiers.map(id => views.find(v => v.id === id)!);
  const currency = parts[0].price?.currency ?? event.currency;
  const full = parts.every(p => p.price) ? parts.reduce((s, p) => s + p.price!.amount, 0) : null;
  const amount = full === null ? null : parts.reduce((s, p) => s + bundlePrice(p.price!.amount), 0);
  const left = parts.map(p => p.remaining).filter(r => r !== null);
  return [...views, {
    ...parts[0], id: b.id, name: b.name, summary: b.summary, city: "both", cityName: "Both cities", dates: parts.map(p => p.dates).join(" and "),
    mode: parts.every(p => p.mode === "paid") ? "paid" : parts.some(p => p.mode === "closed") ? "closed" : "soon",
    displayPrice: amount === null ? "" : `${priceText(amount)} + tax`,
    priceNote: full === null ? "" : `${b.percentOff}% off: ${priceText(full)} if bought separately`,
    price: amount === null ? null : { amount, currency }, freeUntil: null, groupOffer: false, maxPerOrder: b.maxPerOrder, days: [],
    remaining: left.length ? Math.min(...left) : null,
  }];
}
