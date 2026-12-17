// Ticket tiers and the sales rules that depend only on them: which tiers are on sale, free or paid right now,
// and who may register for them. The data is in tiers.json, shared with the website.
import data from "./tiers.json" with { type: "json" };

export type DayId = keyof typeof data.days;
export type CityId = keyof typeof data.cities;

export interface Tier {
  id: string;
  city: CityId;
  kind: "paid" | "free";
  name: string;
  summary: string;
  /** Cents, before tax. What the site shows until it has Stripe's price; `npm run stripe:sync` sets Stripe to match. */
  price: number;
  capacity: number;
  review: boolean;
  days: DayId[];
  lookupKey?: string;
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
  /** Phase 0 Stripe Payment Link, shown when the API is not deployed. */
  paymentLink?: string;
}

export const event = data.event;
export const cities = data.cities as Record<CityId, { code: string; name: string; region: string; venueName?: string; streetAddress?: string; dates: string; start: string; end: string; venue: string }>;
export const days = data.days as Record<DayId, string>;
export const tiers = data.tiers as Tier[];

/** "CA$695", or "CA$695.50" when there are cents. */
export function priceText(cents: number): string {
  return "CA$" + (cents / 100).toLocaleString("en-CA", { minimumFractionDigits: cents % 100 ? 2 : 0, maximumFractionDigits: 2 });
}
export const displayPrice = (tier: Tier) => (tier.kind === "free" ? "Free" : `${priceText(tier.price)} + tax`);

/** The tier whose seats staff-created tickets use. */
export const staffTier = (city: string) => tiers.find(t => t.city === city && t.staffTickets) ?? tiers.find(t => t.city === city);

export function getTier(id: string): Tier | undefined {
  return tiers.find(t => t.id === id);
}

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
